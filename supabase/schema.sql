-- CAID website database: job postings, admin logins, job applications and contact requests.
--
-- Run this in the Supabase dashboard: SQL Editor > New query > paste this whole file > Run.
-- It is safe to run again, and it upgrades the earlier Auth0 version of this file (it removes the old
-- public.admins table and its functions).
--
-- Who can do what (enforced here by Postgres, not by the website):
--   * anyone:                      read jobs whose status is 'Open' (the Careers page)
--   * the website's server code:   save applications and contact requests (api/mail/*.js, using the
--                                  secret key, which never reaches browsers)
--   * a logged-in admin:           everything on /admin: jobs, applicants and resumes, notifications
-- Admins log in with a username and password checked by public.admin_login() below. It returns a session
-- token; the admin page sends it in the x-admin-token header and public.is_admin() checks it.

create extension if not exists pgcrypto with schema extensions;

-- ================================================================ admin users and sessions

create table if not exists public.admin_users (
  id              uuid primary key default gen_random_uuid(),
  username        text not null unique check (username ~ '^[a-z0-9._-]{3,40}$'),
  password_hash   text not null,
  display_name    text not null default '' check (char_length(display_name) <= 100),
  failed_attempts int not null default 0,
  locked_until    timestamptz,
  last_login_at   timestamptz,
  created_at      timestamptz not null default now()
);

create table if not exists public.admin_sessions (
  token_hash  bytea primary key,          -- sha256 of the token; the token itself is never stored
  user_id     uuid not null references public.admin_users (id) on delete cascade,
  created_at  timestamptz not null default now(),
  expires_at  timestamptz not null
);
create index if not exists admin_sessions_user_idx on public.admin_sessions (user_id);

-- The admin user of this request (from the x-admin-token header), or null.
create or replace function public.current_admin_id()
returns uuid
language sql stable
security definer
set search_path = ''
as $$
  select s.user_id
  from public.admin_sessions s
  where s.token_hash = sha256(convert_to(
          coalesce(nullif(current_setting('request.headers', true), '')::json ->> 'x-admin-token', ''), 'UTF8'))
    and s.expires_at > now();
$$;

create or replace function public.is_admin()
returns boolean
language sql stable
security definer
set search_path = ''
as $$
  select public.current_admin_id() is not null;
$$;

create or replace function public.admin_username()
returns text
language sql stable
security definer
set search_path = ''
as $$
  select u.username from public.admin_users u where u.id = public.current_admin_id();
$$;

-- Log in. Returns {ok: true, token, username, displayName, expiresAt} or {ok: false, error}.
-- Five wrong passwords in a row lock the account for 15 minutes.
create or replace function public.admin_login(p_username text, p_password text)
returns json
language plpgsql volatile
security definer
set search_path = ''
as $$
declare
  u public.admin_users;
  tok text;
  expires timestamptz := now() + interval '12 hours';
begin
  select * into u from public.admin_users where username = lower(btrim(coalesce(p_username, '')));
  if u.id is null then
    perform extensions.crypt(coalesce(p_password, ''), extensions.gen_salt('bf', 10)); -- same time as a real check
    return json_build_object('ok', false, 'error', 'Wrong username or password.');
  end if;
  if u.locked_until is not null and u.locked_until > now() then
    return json_build_object('ok', false, 'error', format('Too many wrong passwords. Try again in %s minutes.',
      ceil(extract(epoch from u.locked_until - now()) / 60)));
  end if;
  if u.password_hash <> extensions.crypt(coalesce(p_password, ''), u.password_hash) then
    update public.admin_users
      set failed_attempts = case when locked_until is not null then 1 else failed_attempts + 1 end,
          locked_until = case when (case when locked_until is not null then 1 else failed_attempts + 1 end) >= 5
                              then now() + interval '15 minutes' end
      where id = u.id;
    return json_build_object('ok', false, 'error', 'Wrong username or password.');
  end if;

  update public.admin_users set failed_attempts = 0, locked_until = null, last_login_at = now() where id = u.id;
  delete from public.admin_sessions where expires_at < now();
  tok := encode(extensions.gen_random_bytes(32), 'hex');
  insert into public.admin_sessions (token_hash, user_id, expires_at)
    values (sha256(convert_to(tok, 'UTF8')), u.id, expires);
  return json_build_object('ok', true, 'token', tok, 'username', u.username,
    'displayName', u.display_name, 'expiresAt', expires);
end;
$$;

-- Who is logged in: {username, displayName, expiresAt}, or null when the session is missing or expired.
create or replace function public.admin_me()
returns json
language sql stable
security definer
set search_path = ''
as $$
  select json_build_object('username', u.username, 'displayName', u.display_name, 'expiresAt', s.expires_at)
  from public.admin_sessions s
  join public.admin_users u on u.id = s.user_id
  where s.token_hash = sha256(convert_to(
          coalesce(nullif(current_setting('request.headers', true), '')::json ->> 'x-admin-token', ''), 'UTF8'))
    and s.expires_at > now();
$$;

create or replace function public.admin_logout()
returns void
language sql volatile
security definer
set search_path = ''
as $$
  delete from public.admin_sessions
  where token_hash = sha256(convert_to(
          coalesce(nullif(current_setting('request.headers', true), '')::json ->> 'x-admin-token', ''), 'UTF8'));
$$;

-- Adds an admin, or sets a new password for an existing one. Only from the SQL Editor (not the website):
--   select public.admin_set_user('kalyan', 'a long password', 'Kalyan Reddivari');
-- Changing the password logs that admin out everywhere.
create or replace function public.admin_set_user(p_username text, p_password text, p_display_name text default null)
returns text
language plpgsql volatile
security definer
set search_path = ''
as $$
declare
  uname text := lower(btrim(coalesce(p_username, '')));
  uid uuid;
begin
  if uname !~ '^[a-z0-9._-]{3,40}$' then
    raise exception 'Username must be 3 to 40 lower-case letters, numbers, dots, dashes or underscores.';
  end if;
  if char_length(coalesce(p_password, '')) < 10 then
    raise exception 'Use a password of at least 10 characters.';
  end if;
  insert into public.admin_users (username, password_hash, display_name)
    values (uname, extensions.crypt(p_password, extensions.gen_salt('bf', 10)), coalesce(p_display_name, ''))
  on conflict (username) do update
    set password_hash = excluded.password_hash,
        display_name = coalesce(p_display_name, public.admin_users.display_name),
        failed_attempts = 0, locked_until = null
  returning id into uid;
  delete from public.admin_sessions where user_id = uid;
  return 'Saved admin ' || uname;
end;
$$;

-- ================================================================ jobs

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

-- Numbers new jobs CAID-001, CAID-002, ... when the Job ID is left empty, and records who changed what.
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
    new.created_by := coalesce(public.admin_username(), '');
  else
    new.id := old.id;                  -- a job keeps its ID
    new.created_at := old.created_at;
    new.created_by := old.created_by;
  end if;
  new.title := btrim(new.title);
  new.updated_at := now();
  new.updated_by := coalesce(public.admin_username(), '');
  return new;
end;
$$;

drop trigger if exists jobs_before_write on public.jobs;
create trigger jobs_before_write
  before insert or update on public.jobs
  for each row execute function public.jobs_before_write();

-- ================================================================ applications and contact requests

create table if not exists public.applications (
  id            uuid primary key default gen_random_uuid(),
  job_id        text references public.jobs (id) on delete set null,
  job_title     text not null check (char_length(job_title) between 1 and 200),
  full_name     text not null check (char_length(full_name) between 1 and 200),
  email         text not null check (char_length(email) <= 200 and email like '%_@_%'),
  phone         text not null default '' check (char_length(phone) <= 50),
  profile_url   text not null default '' check (char_length(profile_url) <= 500),
  cover_letter  text not null default '' check (char_length(cover_letter) <= 4000),
  resume_name   text not null check (char_length(resume_name) between 1 and 150),
  resume_type   text not null,
  resume_size   int not null,
  status        text not null default 'New' check (status in ('New', 'Reviewed', 'Shortlisted', 'Rejected')),
  email_status  text not null default 'pending' check (email_status in ('pending', 'sent', 'failed', 'off')),
  created_at    timestamptz not null default now(),
  updated_at    timestamptz not null default now(),
  updated_by    text not null default ''
);
create index if not exists applications_job_idx on public.applications (job_id, created_at desc);
create index if not exists applications_created_idx on public.applications (created_at desc);

-- Resumes are kept apart so the applicants list stays light. Read with public.admin_resume().
create table if not exists public.application_resumes (
  application_id uuid primary key references public.applications (id) on delete cascade,
  data           bytea not null check (octet_length(data) between 1 and 3 * 1024 * 1024)
);

-- "Request my call", "Send a project brief" and the contact form: the Notifications tab on /admin.
create table if not exists public.inquiries (
  id            uuid primary key default gen_random_uuid(),
  kind          text not null check (kind in ('Call request', 'Project brief', 'Message')),
  name          text not null check (char_length(name) between 1 and 200),
  email         text not null check (char_length(email) <= 200 and email like '%_@_%'),
  company       text not null default '' check (char_length(company) <= 200),
  interest      text not null default '' check (char_length(interest) <= 100),
  message       text not null default '' check (char_length(message) <= 4000),
  details       jsonb not null default '[]'::jsonb,   -- project brief answers: [[label, value], ...]
  status        text not null default 'New' check (status in ('New', 'Handled')),
  email_status  text not null default 'pending' check (email_status in ('pending', 'sent', 'failed', 'off')),
  created_at    timestamptz not null default now(),
  updated_at    timestamptz not null default now(),
  updated_by    text not null default ''
);
create index if not exists inquiries_created_idx on public.inquiries (created_at desc);

create or replace function public.touch_row()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  new.updated_at := now();
  new.updated_by := coalesce(public.admin_username(), new.updated_by);
  return new;
end;
$$;

drop trigger if exists applications_touch on public.applications;
create trigger applications_touch before update on public.applications
  for each row execute function public.touch_row();
drop trigger if exists inquiries_touch on public.inquiries;
create trigger inquiries_touch before update on public.inquiries
  for each row execute function public.touch_row();

-- Saves a job application with its resume (base64). Called by api/mail/apply.js with the secret key.
create or replace function public.submit_application(p jsonb, p_resume_base64 text)
returns uuid
language plpgsql volatile
security definer
set search_path = ''
as $$
declare
  new_id uuid;
  bytes bytea := decode(coalesce(p_resume_base64, ''), 'base64');
  jid text := nullif(btrim(coalesce(p ->> 'jobId', '')), '');
begin
  if jid is not null and not exists (select 1 from public.jobs where id = jid) then jid := null; end if;
  insert into public.applications (job_id, job_title, full_name, email, phone, profile_url, cover_letter,
                                   resume_name, resume_type, resume_size)
  values (jid, p ->> 'jobTitle', p ->> 'fullName', p ->> 'email', coalesce(p ->> 'phone', ''),
          coalesce(p ->> 'profileUrl', ''), coalesce(p ->> 'coverLetter', ''),
          p ->> 'resumeName', coalesce(p ->> 'resumeType', ''), octet_length(bytes))
  returning id into new_id;
  insert into public.application_resumes (application_id, data) values (new_id, bytes);
  return new_id;
end;
$$;

-- Saves a contact request. Called by api/mail/contact.js with the secret key.
create or replace function public.submit_inquiry(p jsonb)
returns uuid
language sql volatile
security definer
set search_path = ''
as $$
  insert into public.inquiries (kind, name, email, company, interest, message, details)
  values (p ->> 'kind', p ->> 'name', p ->> 'email', coalesce(p ->> 'company', ''), coalesce(p ->> 'interest', ''),
          coalesce(p ->> 'message', ''), coalesce(p -> 'details', '[]'::jsonb))
  returning id;
$$;

-- Records whether the notification email went out. Called by api/mail/*.js with the secret key.
create or replace function public.set_email_status(p_kind text, p_id uuid, p_status text)
returns void
language plpgsql volatile
security definer
set search_path = ''
as $$
begin
  if p_kind = 'application' then
    update public.applications set email_status = p_status where id = p_id;
  elsif p_kind = 'inquiry' then
    update public.inquiries set email_status = p_status where id = p_id;
  end if;
end;
$$;

-- A resume for the admin page: {name, type, data (base64)}, or null if not an admin.
create or replace function public.admin_resume(p_application_id uuid)
returns json
language sql stable
security definer
set search_path = ''
as $$
  select json_build_object('name', a.resume_name, 'type', a.resume_type, 'data', encode(r.data, 'base64'))
  from public.applications a
  join public.application_resumes r on r.application_id = a.id
  where a.id = p_application_id and public.is_admin();
$$;

-- ================================================================ upgrade from the Auth0 version

drop function if exists public.admin_status();
drop function if exists public.request_email();
drop table if exists public.admins;

-- ================================================================ access rules
-- Supabase gives anon and authenticated access to new tables and functions by default, so everything is
-- revoked first and only what the website needs is granted back.

alter table public.jobs enable row level security;
alter table public.applications enable row level security;
alter table public.application_resumes enable row level security;
alter table public.inquiries enable row level security;
alter table public.admin_users enable row level security;
alter table public.admin_sessions enable row level security;

revoke all on public.jobs, public.applications, public.application_resumes, public.inquiries,
              public.admin_users, public.admin_sessions
  from public, anon, authenticated;

-- Browsers use the publishable key (the anon role); an admin is an anon request with a valid session.
grant select, insert, update, delete on public.jobs to anon, authenticated;
grant select, delete on public.applications, public.inquiries to anon, authenticated;
grant update (status) on public.applications, public.inquiries to anon, authenticated;

drop policy if exists "Open jobs are public; admins see all" on public.jobs;
create policy "Open jobs are public; admins see all" on public.jobs
  for select to anon, authenticated using (status = 'Open' or (select public.is_admin()));
drop policy if exists "Admins add jobs" on public.jobs;
create policy "Admins add jobs" on public.jobs
  for insert to anon, authenticated with check ((select public.is_admin()));
drop policy if exists "Admins edit jobs" on public.jobs;
create policy "Admins edit jobs" on public.jobs
  for update to anon, authenticated using ((select public.is_admin())) with check ((select public.is_admin()));
drop policy if exists "Admins delete jobs" on public.jobs;
create policy "Admins delete jobs" on public.jobs
  for delete to anon, authenticated using ((select public.is_admin()));

drop policy if exists "Admins read applications" on public.applications;
create policy "Admins read applications" on public.applications
  for select to anon, authenticated using ((select public.is_admin()));
drop policy if exists "Admins update applications" on public.applications;
create policy "Admins update applications" on public.applications
  for update to anon, authenticated using ((select public.is_admin())) with check ((select public.is_admin()));
drop policy if exists "Admins delete applications" on public.applications;
create policy "Admins delete applications" on public.applications
  for delete to anon, authenticated using ((select public.is_admin()));

drop policy if exists "Admins read inquiries" on public.inquiries;
create policy "Admins read inquiries" on public.inquiries
  for select to anon, authenticated using ((select public.is_admin()));
drop policy if exists "Admins update inquiries" on public.inquiries;
create policy "Admins update inquiries" on public.inquiries
  for update to anon, authenticated using ((select public.is_admin())) with check ((select public.is_admin()));
drop policy if exists "Admins delete inquiries" on public.inquiries;
create policy "Admins delete inquiries" on public.inquiries
  for delete to anon, authenticated using ((select public.is_admin()));

-- Functions the browser may call.
revoke all on function public.current_admin_id(), public.is_admin(), public.admin_username(),
  public.admin_login(text, text), public.admin_me(), public.admin_logout(), public.admin_resume(uuid),
  public.admin_set_user(text, text, text), public.submit_application(jsonb, text), public.submit_inquiry(jsonb),
  public.set_email_status(text, uuid, text)
  from public, anon, authenticated;
grant execute on function public.current_admin_id(), public.is_admin(), public.admin_username(),
  public.admin_login(text, text), public.admin_me(), public.admin_logout(), public.admin_resume(uuid)
  to anon, authenticated;
-- Functions only the website's server code may call (the secret key is the service_role).
grant execute on function public.submit_application(jsonb, text), public.submit_inquiry(jsonb),
  public.set_email_status(text, uuid, text)
  to service_role;
-- public.admin_set_user is for the SQL Editor only: no grants.

-- ================================================================ your admins
-- Add each admin (or reset a password) here in the SQL Editor:
--
--   select public.admin_set_user('kalyan', 'choose-a-long-password', 'Kalyan Reddivari');
--
-- Remove an admin:  delete from public.admin_users where username = 'kalyan';
