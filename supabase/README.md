# The CAID database (Supabase)

The website keeps everything in the Supabase project **uvrjktszjbefsypbomcr**:

| Table | What it holds | Who can use it |
|---|---|---|
| `jobs` | Job postings | Everyone reads the open ones (Careers page); admins add, edit, close and delete |
| `applications` (+ `application_resumes`) | Job applications with the resume file | Saved by the website's server; admins read, set a status, delete (Applicants tab) |
| `inquiries` | Call requests, project briefs, contact messages | Saved by the website's server; admins read, mark handled, delete (Notifications tab) |
| `admin_users`, `admin_sessions` | Admin usernames, bcrypt password hashes, login sessions | Only the database's own functions |

**Admin login.** `/admin` asks for a username and password. The database checks them
(`public.admin_login`: bcrypt, and 5 wrong passwords lock the account for 15 minutes) and returns a session
token that lasts 12 hours. The page sends the token with every request, and row-level security only shows
or changes admin data for a valid session. Closing the browser tab logs out.

**Saving before emailing.** When someone applies or sends a request, the website's server function
(`api/mail/*.js`) first saves it here, then emails it. If the email fails, it is still on the admin page; if
saving fails, the email still goes out with a note.

**Keys.** The browser uses the *publishable* key (`src/site.config.js`), which is public by design. The
server functions use the *secret* key (`SUPABASE_SECRET_KEY`), which only lives in Vercel's environment
variables and your local `.env`; the database only lets it save submissions. Never put the secret key in
the website code.

## One-time setup

### 1. Create or upgrade the tables
Supabase dashboard > **SQL Editor** > **New query**: paste the whole of [`schema.sql`](schema.sql) and press
**Run**. It is safe to run again, and it upgrades the earlier Auth0 version (your jobs are kept).

### 2. Add your admins
In the SQL Editor, run one line per admin (username: 3 to 40 lower-case letters, numbers, dots, dashes or
underscores; password: at least 10 characters):

```sql
select public.admin_set_user('kalyan', 'choose-a-long-password', 'Kalyan Reddivari');
```

Run it again with a new password to reset one; that also logs the admin out everywhere. Remove an admin with
`delete from public.admin_users where username = 'kalyan';`. Usernames and passwords can only be set from
the SQL Editor, never from the website.

### 3. Give the website's server the secret key
Supabase > **Project Settings** > **API Keys** > **Secret keys**: create or copy a secret key
(`sb_secret_…`). Then:
* **Vercel** > your project > **Settings** > **Environment Variables**: add `SUPABASE_SECRET_KEY` with that
  value (mark it **Sensitive**) and **redeploy**.
* For `npm run dev`: put `SUPABASE_SECRET_KEY=…` in your local `.env` (never committed).

Without it, applications and requests are still emailed but not saved, so they will not show on `/admin`.

### 4. Try it
Open http://localhost:5173/admin (or https://www.caid-us.com/admin), log in, and add a job. Apply for it on
the Careers page: the application appears under **Applicants** with the resume. Send the contact form: it
appears under **Notifications**.

## Leftovers from the Auth0 version
The site no longer uses Auth0. If you set them up, you can remove the Auth0 provider under
**Authentication > Third-Party Auth** in Supabase, and the Auth0 application and its "Supabase role" Action in
the Auth0 dashboard.

## Day to day

* **Jobs:** add, edit, close, reopen or delete on the Jobs tab. Closed jobs stay but leave the Careers page.
  Deleting a job keeps its applications.
* **Applicants:** filter by role or status, open an applicant to see everything they sent, open or download
  the resume, and set New / Reviewed / Shortlisted / Rejected.
* **Notifications:** call requests, project briefs and messages; mark them handled when done.
* You can also browse the data in **Table Editor**.
* Free Supabase projects pause after a week without any requests. A paused project makes the Careers page
  show "couldn't load open roles" and the admin page fail until you restore it from the dashboard.
