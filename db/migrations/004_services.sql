-- Weekly services (seva): who does what, leave, emergency cover, credits and calendar invites.

alter table members
  add column is_service_manager boolean not null default false,  -- plans services; sees no money pages
  add column service_max int check (service_max between 0 and 21), -- turns a week; null = the default
  add column service_calendar boolean not null default true;       -- send Google Calendar invites

create table services (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  days int[] not null default '{0,1,2,3,4,5,6}',      -- 0 = Sunday
  start_time time,                                    -- null = not decided yet
  minutes int not null default 30 check (minutes between 5 and 600),
  people int not null default 1 check (people between 1 and 20),
  active boolean not null default true,
  sort int not null default 0,
  created_at timestamptz not null default now()
);

-- What differs from "may do every service, no preference".
create table service_rules (
  member_id uuid not null references members(id) on delete cascade,
  service_id uuid not null references services(id) on delete cascade,
  allowed boolean not null default true,
  pref int check (pref between 1 and 3),
  primary key (member_id, service_id)
);
create unique index service_rules_one_per_rank on service_rules (member_id, pref) where pref is not null;

create table service_weeks (
  week_start date primary key check (extract(isodow from week_start) = 1),
  status text not null default 'draft' check (status in ('draft', 'published')),
  published_at timestamptz,
  created_at timestamptz not null default now()
);

-- One row per person needed: a service that needs two people on a day has positions 1 and 2.
create table service_slots (
  id uuid primary key default gen_random_uuid(),
  week_start date not null references service_weeks(week_start) on delete cascade,
  service_id uuid not null references services(id),
  on_date date not null,
  position int not null default 1,
  start_time time,
  starts_at timestamptz not null,          -- without a time: 7:30 AM, so the reminder comes in the morning
  ends_at timestamptz not null,            -- without a time: the end of the day
  member_id uuid references members(id),
  pinned boolean not null default false,   -- chosen by hand: planning again keeps it
  reminded_at timestamptz,
  unique (service_id, on_date, position)
);
create index service_slots_week on service_slots (week_start, starts_at);
create index service_slots_member on service_slots (member_id, starts_at);
create index service_slots_due on service_slots (starts_at) where reminded_at is null;

create table service_leaves (
  id uuid primary key default gen_random_uuid(),
  member_id uuid not null references members(id) on delete cascade,
  from_date date not null,
  to_date date,                            -- null = doesn't know yet when they'll be back
  note text not null default '',
  created_at timestamptz not null default now(),
  check (to_date is null or to_date >= from_date)
);
create index service_leaves_member on service_leaves (member_id, from_date);

-- Someone can't do their turn, and it is offered to everyone else.
create table service_covers (
  id uuid primary key default gen_random_uuid(),
  slot_id uuid not null references service_slots(id) on delete cascade,
  from_member uuid not null references members(id),
  reason text not null default '',
  status text not null default 'open' check (status in ('open', 'pending', 'taken', 'closed')),
  taken_by uuid references members(id),
  credits int not null default 0,
  created_at timestamptz not null default now(),
  taken_at timestamptz
);
create unique index service_covers_one_live on service_covers (slot_id) where status in ('open', 'pending');

create table service_credits (
  id uuid primary key default gen_random_uuid(),
  member_id uuid not null references members(id),
  amount int not null check (amount <> 0),
  reason text not null,
  slot_id uuid,                            -- set when earned by covering a turn
  created_by uuid references members(id),
  created_at timestamptz not null default now()
);
create index service_credits_member on service_credits (member_id, created_at desc);

-- Calendar emails waiting to go out. Holds its own copy of the details, as the turn may be gone by then.
create table service_invites (
  id uuid primary key default gen_random_uuid(),
  slot_id uuid not null,
  member_id uuid not null references members(id) on delete cascade,
  method text not null check (method in ('REQUEST', 'CANCEL')),
  seq int not null,
  title text not null,
  on_date date not null,
  timed boolean not null,
  starts_at timestamptz not null,
  ends_at timestamptz not null,
  attempts int not null default 0,
  claimed_at timestamptz,
  sent_at timestamptz,
  created_at timestamptz not null default now()
);
create index service_invites_waiting on service_invites (created_at) where sent_at is null;
create index service_invites_slot on service_invites (slot_id, member_id);

alter table services enable row level security;
alter table service_rules enable row level security;
alter table service_weeks enable row level security;
alter table service_slots enable row level security;
alter table service_leaves enable row level security;
alter table service_covers enable row level security;
alter table service_credits enable row level security;
alter table service_invites enable row level security;

insert into services (name, days, start_time, sort) values
  ('Deity wake up', '{0,1,2,3,4,5,6}', '04:20', 1),
  ('Morning offering + prasadam', '{0,1,2,3,4,5,6}', '07:45', 2),
  ('Cooking (morning)', '{0}', '06:00', 3),
  ('Evening offering', '{0,1,2,3,4,5,6}', null, 4),
  ('Night milk offering + deity rest', '{0,1,2,3,4,5,6}', '20:00', 5),
  ('Evening prasadam hall cleaning', '{0,1,2,3,4,5,6}', '20:30', 6),
  ('Vessel washing D1', '{0,1,2,3,4,5,6}', null, 7),
  ('Vessel washing D2', '{0,1,2,3,4,5,6}', null, 8),
  ('Vessel washing D3', '{0}', null, 9),
  ('Temple mopping + brooming D1', '{0,1,2,3,4,5,6}', null, 10);
