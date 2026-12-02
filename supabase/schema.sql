-- CAID website: job postings, stored in Supabase.
--
-- Run this once in the Supabase dashboard: SQL Editor > New query > paste this file > Run.
-- It is safe to run again; it only creates what is missing and replaces the functions and policies.
--
-- Who can do what (enforced by Postgres row-level security, not by the website):
--   * anyone, logged in or not:  read jobs whose status is 'Open' (the Careers page)
--   * admins:                    read every job, add, edit, close and delete jobs (the /admin page)
-- An admin is someone who logged in with the CAID Auth0 tenant, whose email Auth0 has verified, and whose
-- email is in public.admins. Supabase accepts the Auth0 login through Third-Party Auth (see README.md).

-- ---------------------------------------------------------------- tables

create table if not exists public.jobs (
  id               text primary key check (id ~ '^[A-Za-z0-9._-]{1,40}$'),
  title            text not null check (char_length(btrim(title)) between 1 and 200),
  department       text not null default '' check (char_length(department) <= 200),
  location         text not null default '' check (char_length(location) <= 200),
  work_mode        text not null default '' check (char_length(work_mode) <= 200),
  employment_type  text not null default '' check (char_length(employment_type) <= 200),
  experience       text not null default '' check (char_length(experience) <= 200),
  salary_range     text not null default '' check (char_length(salary_range) <= 200),
  description      text not null default '' check (char_length(description) <= 4000),
  responsibilities text not null default '' check (char_length(responsibilities) <= 4000),
  requirements     text not null default '' check (char_length(requirements) <= 4000),
  nice_to_have     text not null default '' check (char_length(nice_to_have) <= 4000),
  benefits         text not null default '' check (char_length(benefits) <= 4000),
  status           text not null default 'Open' check (status in ('Open', 'Closed')),
  posted_date      date not null default current_date,
  created_at       timestamptz not null default now(),
  created_by       text not null default '',
  updated_at       timestamptz not null default now(),
  updated_by       text not null default ''
);

create index if not exists jobs_status_posted_idx on public.jobs (status, posted_date desc);

-- Email addresses allowed to manage jobs. Stored in lower case.
create table if not exists public.admins (
  email      text primary key check (email = lower(email) and email like '%_@_%'),
  added_at   timestamptz not null default now()
);

-- ---------------------------------------------------------------- who is calling

-- The verified email of the Auth0 user making this request, in lower case, or null.
create or replace function public.request_email()
returns text
language sql stable
set search_path = ''
as $$
  select case
    when coalesce((auth.jwt() ->> 'email_verified')::boolean, false) then lower(auth.jwt() ->> 'email')
  end;
$$;

-- True when the caller is a listed admin. security definer so it can read public.admins, which nobody
-- else can read.
create or replace function public.is_admin()
returns boolean
language sql stable
security definer
set search_path = ''
as $$
  select exists (select 1 from public.admins a where a.email = public.request_email());
$$;

-- What the /admin page shows after login: who Supabase thinks you are, and whether you are an admin.
create or replace function public.admin_status()
returns json
language sql stable
security definer
set search_path = ''
as $$
  select json_build_object(
    'role', coalesce(auth.jwt() ->> 'role', ''),
    'email', coalesce(auth.jwt() ->> 'email', ''),
    'emailVerified', coalesce((auth.jwt() ->> 'email_verified')::boolean, false),
    'isAdmin', public.is_admin()
  );
$$;

-- ---------------------------------------------------------------- job IDs and audit fields

-- Numbers new jobs CAID-001, CAID-002, ... when the admin leaves Job ID empty, and records who changed
-- what. The table lock makes two admins adding a job at the same moment get different numbers.
create or replace function public.jobs_before_write()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if tg_op = 'INSERT' then
    if new.id is null or btrim(new.id) = '' then
      lock table public.jobs in share row exclusive mode;
      select 'CAID-' || lpad((coalesce(max((substring(j.id from '^CAID-(\d+)$'))::int), 0) + 1)::text, 3, '0')
        into new.id
        from public.jobs j;
    end if;
    new.created_at := now();
    new.created_by := coalesce(public.request_email(), '');
  else
    new.id := old.id;                  -- a job keeps its ID
    new.created_at := old.created_at;
    new.created_by := old.created_by;
  end if;
  new.title := btrim(new.title);
  new.updated_at := now();
  new.updated_by := coalesce(public.request_email(), '');
  return new;
end;
$$;

drop trigger if exists jobs_before_write on public.jobs;
create trigger jobs_before_write
  before insert or update on public.jobs
  for each row execute function public.jobs_before_write();

-- ---------------------------------------------------------------- access rules

alter table public.jobs enable row level security;
alter table public.admins enable row level security; -- no policies: only the dashboard and is_admin() read it

revoke all on public.jobs from anon, authenticated;
revoke all on public.admins from anon, authenticated;
grant select on public.jobs to anon, authenticated;
grant insert, update, delete on public.jobs to authenticated;

revoke all on function public.request_email() from public;
revoke all on function public.is_admin() from public;
revoke all on function public.admin_status() from public;
grant execute on function public.request_email() to anon, authenticated;
grant execute on function public.is_admin() to anon, authenticated;
grant execute on function public.admin_status() to anon, authenticated;

drop policy if exists "Open jobs are public; admins see all" on public.jobs;
create policy "Open jobs are public; admins see all" on public.jobs
  for select to anon, authenticated
  using (status = 'Open' or (select public.is_admin()));

drop policy if exists "Admins add jobs" on public.jobs;
create policy "Admins add jobs" on public.jobs
  for insert to authenticated
  with check ((select public.is_admin()));

drop policy if exists "Admins edit jobs" on public.jobs;
create policy "Admins edit jobs" on public.jobs
  for update to authenticated
  using ((select public.is_admin()))
  with check ((select public.is_admin()));

drop policy if exists "Admins delete jobs" on public.jobs;
create policy "Admins delete jobs" on public.jobs
  for delete to authenticated
  using ((select public.is_admin()));

-- ---------------------------------------------------------------- your admins
-- Put the email addresses that may use /admin here (the ones people log in to Auth0 with), then run:
--
--   insert into public.admins (email) values ('you@caid-us.com') on conflict do nothing;
--
-- Remove someone with:  delete from public.admins where email = 'them@caid-us.com';
