-- YOGA Accounts: initial schema.
-- The app talks to the database only from the server (with the service connection),
-- so row level security is switched on with no policies: the public API keys can read nothing.

create extension if not exists pgcrypto;

create table upi_accounts (
  id uuid primary key default gen_random_uuid(),
  label text not null unique,
  upi_id text not null,
  payee_name text not null default '',
  bank text not null default '',
  is_default boolean not null default false,
  active boolean not null default true,
  created_at timestamptz not null default now()
);
create unique index upi_accounts_one_default on upi_accounts (is_default) where is_default;

create table members (
  id uuid primary key default gen_random_uuid(),
  email text not null unique check (email = lower(email)),
  name text not null,
  phone text not null default '',
  is_resident boolean not null default true,
  is_admin boolean not null default false,
  rent numeric(10,2),                       -- null means "use the default rent"
  upi_account_id uuid references upi_accounts(id),
  payer_vpas text[] not null default '{}',  -- UPI IDs this person pays from, learned for auto-matching
  email_notifications boolean not null default true,
  active boolean not null default true,
  joined_on date,
  left_on date,
  created_at timestamptz not null default now()
);

create table settings (
  key text primary key,
  value jsonb not null,
  updated_at timestamptz not null default now()
);

create table categories (
  code text primary key,
  name text not null,
  active boolean not null default true,
  sort int not null default 0
);

create table login_codes (
  id uuid primary key default gen_random_uuid(),
  email text not null,
  code_hash text not null,
  expires_at timestamptz not null,
  attempts int not null default 0,
  used_at timestamptz,
  created_at timestamptz not null default now()
);
create index login_codes_email on login_codes (email, created_at desc);

create table sessions (
  id uuid primary key default gen_random_uuid(),
  member_id uuid not null references members(id) on delete cascade,
  expires_at timestamptz not null,
  user_agent text not null default '',
  created_at timestamptz not null default now()
);

create table rent_charges (
  id uuid primary key default gen_random_uuid(),
  member_id uuid not null references members(id),
  cycle text not null check (cycle ~ '^\d{4}-\d{2}$'),
  amount numeric(10,2) not null check (amount >= 0),
  note text not null default '',
  created_at timestamptz not null default now(),
  unique (member_id, cycle)
);

create table payments (
  id uuid primary key default gen_random_uuid(),
  member_id uuid not null references members(id),
  amount numeric(10,2) not null check (amount > 0),
  paid_on date not null,
  method text not null check (method in ('upi', 'cash', 'bank')),
  upi_account_id uuid references upi_accounts(id),
  utr text,
  note text not null default '',
  status text not null default 'pending' check (status in ('pending', 'confirmed', 'rejected')),
  source text not null check (source in ('member', 'admin')),
  proof_path text,                 -- screenshot of the UPI payment, in storage
  admin_note text not null default '',
  reported_by uuid references members(id),
  confirmed_by uuid references members(id),
  confirmed_at timestamptz,
  created_at timestamptz not null default now()
);
create unique index payments_utr_unique on payments (utr) where utr is not null and status <> 'rejected';

create table adjustments (
  id uuid primary key default gen_random_uuid(),
  member_id uuid not null references members(id),
  amount numeric(10,2) not null check (amount <> 0),  -- positive adds to what they owe
  reason text not null,
  created_by uuid references members(id),
  created_at timestamptz not null default now()
);

create table reimbursements (
  id uuid primary key default gen_random_uuid(),
  member_id uuid not null references members(id),
  category text not null references categories(code),
  event text not null default '',
  description text not null,
  amount numeric(10,2) not null check (amount > 0),
  spent_on date not null,
  bill_path text,
  status text not null default 'pending' check (status in ('pending', 'approved', 'rejected', 'withdrawn')),
  settlement text check (settlement in ('rent', 'payout')),
  paid_out_at timestamptz,
  admin_note text not null default '',
  decided_by uuid references members(id),
  decided_at timestamptz,
  created_at timestamptz not null default now()
);

create table splits (
  id uuid primary key default gen_random_uuid(),
  payer_id uuid not null references members(id),
  description text not null,
  total numeric(10,2) not null check (total > 0),
  spent_on date not null,
  mode text not null check (mode in ('equal', 'exact', 'shares')),
  created_by uuid not null references members(id),
  cancelled_at timestamptz,
  created_at timestamptz not null default now()
);

create table split_shares (
  id uuid primary key default gen_random_uuid(),
  split_id uuid not null references splits(id) on delete cascade,
  member_id uuid not null references members(id),
  amount numeric(10,2) not null check (amount >= 0),
  status text not null check (status in ('self', 'open', 'marked_paid', 'settled', 'via_rent')),
  updated_by uuid references members(id),
  updated_at timestamptz not null default now(),
  unique (split_id, member_id)
);

create table commitments (
  id uuid primary key default gen_random_uuid(),
  member_id uuid not null references members(id),
  promise_date date not null,
  amount numeric(10,2),
  note text not null default '',
  status text not null default 'active' check (status in ('active', 'done', 'replaced', 'cancelled')),
  created_by uuid references members(id),
  created_at timestamptz not null default now()
);
create unique index commitments_one_active on commitments (member_id) where status = 'active';

create table notifications (
  id uuid primary key default gen_random_uuid(),
  member_id uuid not null references members(id) on delete cascade,
  kind text not null,
  title text not null,
  body text not null default '',
  url text not null default '/',
  read_at timestamptz,
  created_at timestamptz not null default now()
);
create index notifications_member on notifications (member_id, created_at desc);

create table push_subscriptions (
  id uuid primary key default gen_random_uuid(),
  member_id uuid not null references members(id) on delete cascade,
  endpoint text not null unique,
  p256dh text not null,
  auth text not null,
  user_agent text not null default '',
  created_at timestamptz not null default now()
);

create table reminder_log (
  id uuid primary key default gen_random_uuid(),
  member_id uuid not null references members(id),
  kind text not null,             -- rent, followup, promise, split
  sent_on date not null,
  channels text[] not null default '{}',
  detail text not null default '',
  created_at timestamptz not null default now()
);
create index reminder_log_member on reminder_log (member_id, sent_on desc);

-- Screenshots and bills. Used only when Supabase Storage isn't configured (local development).
create table files (
  path text primary key,
  content_type text not null,
  data bytea not null,
  created_at timestamptz not null default now()
);

create table job_runs (
  id uuid primary key default gen_random_uuid(),
  job text not null,
  run_on date not null,
  result jsonb not null default '{}',
  created_at timestamptz not null default now()
);

create table audit_log (
  id uuid primary key default gen_random_uuid(),
  actor_id uuid references members(id),
  action text not null,
  entity text not null,
  entity_id uuid,
  details jsonb not null default '{}',
  created_at timestamptz not null default now()
);

-- Rent account per person. Positive balance = owes the community, negative = community owes them.
create view member_balances as
with parts as (
  select member_id, amount as charges, 0::numeric as payments, 0::numeric as pending, 0::numeric as adjustments,
         0::numeric as reimb_credit, 0::numeric as split_debit, 0::numeric as split_credit
    from rent_charges
  union all
  select member_id, 0, case when status = 'confirmed' then amount else 0 end,
         case when status = 'pending' then amount else 0 end, 0, 0, 0, 0
    from payments
  union all
  select member_id, 0, 0, 0, amount, 0, 0, 0 from adjustments
  union all
  select member_id, 0, 0, 0, 0, amount, 0, 0 from reimbursements where status = 'approved' and settlement = 'rent'
  union all
  select sh.member_id, 0, 0, 0, 0, 0, sh.amount, 0
    from split_shares sh join splits s on s.id = sh.split_id
   where sh.status = 'via_rent' and s.cancelled_at is null
  union all
  select s.payer_id, 0, 0, 0, 0, 0, 0, sh.amount
    from split_shares sh join splits s on s.id = sh.split_id
   where sh.status = 'via_rent' and s.cancelled_at is null
)
select m.id as member_id,
       coalesce(sum(p.charges), 0) as charges,
       coalesce(sum(p.payments), 0) as payments,
       coalesce(sum(p.pending), 0) as pending,
       coalesce(sum(p.adjustments), 0) as adjustments,
       coalesce(sum(p.reimb_credit), 0) as reimb_credit,
       coalesce(sum(p.split_debit), 0) as split_debit,
       coalesce(sum(p.split_credit), 0) as split_credit,
       coalesce(sum(p.charges + p.adjustments + p.split_debit - p.payments - p.reimb_credit - p.split_credit), 0) as balance
  from members m left join parts p on p.member_id = m.id
 group by m.id;

-- Lock the tables away from Supabase's public API keys.
do $$
declare t text;
begin
  for t in select tablename from pg_tables where schemaname = 'public' loop
    execute format('alter table public.%I enable row level security', t);
  end loop;
end $$;

-- Defaults
insert into settings (key, value) values
  ('community_name', '"YOGA"'),
  ('default_rent', '11500'),
  ('rent_day', '25'),
  ('due_day', '2'),
  ('followup_every_days', '2'),
  ('rent_cycle', '"next"'),
  ('reimbursement_default_settlement', '"payout"'),
  ('reimbursement_auto_approve_below', '0'),
  ('split_default_settlement', '"direct"'),
  ('split_reminder_every_days', '3'),
  ('email_reminders', 'true'),
  ('rent_message', '"Hi {name}, your {community} rent balance for {cycle} is ₹{balance}. Please pay by the {due_day}."'),
  ('promise_message', '"Hi {name}, as you mentioned, your rent balance of ₹{balance} is due today."');

insert into categories (code, name, sort) values
  ('R', 'Rent', 1), ('G', 'Groceries', 2), ('V', 'Vegetables & Fruits', 3), ('DY', 'Dairy', 4),
  ('YM', 'Yoga Maintenance', 5), ('C', 'Cook Devotee', 6), ('DD', 'Deity Department', 7),
  ('M', 'Miscellaneous', 8), ('YP', 'Yoga Preaching Purchases', 9), ('B', 'Brahmachari Expenses', 10),
  ('PP', 'Preaching Prasad', 11), ('CE', 'Camp Reimbursements', 12);
