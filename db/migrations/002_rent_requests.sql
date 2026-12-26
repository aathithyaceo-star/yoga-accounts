-- A resident who was away for part of the month before asks for a lower rent. Nothing changes until an admin approves.
create table rent_requests (
  id uuid primary key default gen_random_uuid(),
  charge_id uuid not null references rent_charges(id) on delete cascade,
  member_id uuid not null references members(id),
  stay_month text not null check (stay_month ~ '^\d{4}-\d{2}$'),
  days_stayed int not null check (days_stayed between 0 and 31),
  old_amount numeric(10,2) not null,                         -- the rent when they asked
  new_amount numeric(10,2) not null check (new_amount >= 0), -- the rent if approved
  note text not null default '',
  status text not null default 'pending' check (status in ('pending', 'approved', 'rejected', 'withdrawn')),
  admin_note text not null default '',
  decided_by uuid references members(id),
  decided_at timestamptz,
  created_at timestamptz not null default now()
);
create unique index rent_requests_one_pending on rent_requests (charge_id) where status = 'pending';
create index rent_requests_member on rent_requests (member_id, created_at desc);

alter table rent_requests enable row level security;
