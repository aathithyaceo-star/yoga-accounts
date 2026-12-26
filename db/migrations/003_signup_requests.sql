-- People who signed up themselves. They only become a member (and can see anything) once an admin approves.
create table signup_requests (
  id uuid primary key default gen_random_uuid(),
  email text not null check (email = lower(email)),   -- already proven with an emailed code
  name text not null,
  phone text not null,                                -- '+91' and 10 digits
  status text not null default 'pending' check (status in ('pending', 'approved', 'rejected')),
  member_id uuid references members(id),
  decided_by uuid references members(id),
  decided_at timestamptz,
  created_at timestamptz not null default now()
);
create unique index signup_requests_one_pending_email on signup_requests (email) where status = 'pending';
create unique index signup_requests_one_pending_phone on signup_requests (phone) where status = 'pending';
create index signup_requests_email on signup_requests (email, created_at desc);
alter table signup_requests enable row level security;
