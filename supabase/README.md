# Jobs in Supabase

Job postings are stored in the Supabase project **uvrjktszjbefsypbomcr**:

* The **Careers page** reads the open jobs straight from Supabase, so a job you add or reopen shows
  there as soon as the page is loaded.
* The **admin page** (`/admin`) logs people in with **Auth0**. Supabase trusts that login (Third-Party
  Auth) and only lets the email addresses in the `admins` table add, edit, close and delete jobs.
  Everyone else, logged in or not, can only read open jobs. Postgres enforces this, not the website.

The website only holds the project URL and the *publishable* key (`src/site.config.js`, or
`VITE_SUPABASE_URL` / `VITE_SUPABASE_PUBLISHABLE_KEY` in `.env`). Both are public by design. Never put the
*secret* key (`sb_secret_…`) in the website.

## One-time setup (about 10 minutes)

### 1. Create the tables
Supabase dashboard > **SQL Editor** > **New query**: paste the whole of [`schema.sql`](schema.sql) and
press **Run**. Then add yourself, and anyone else who should manage jobs, as an admin:

```sql
insert into public.admins (email) values
  ('you@caid-us.com'),
  ('colleague@caid-us.com')
on conflict do nothing;
```

Use the email addresses people log in to Auth0 with, in lower case.

### 2. Let Supabase accept Auth0 logins
Supabase dashboard > **Authentication** > **Sign In / Providers** > **Third-Party Auth** > **Add provider** >
**Auth0**:
* **Tenant ID:** `dev-w0mqgqtou6c6q46z`
* **Region:** `us`

### 3. Give Auth0 logins the `authenticated` role
Supabase needs a `role` claim in the Auth0 token. In the Auth0 dashboard:
1. **Actions > Library > Create Action > Build from scratch**. Name it `Supabase role`, trigger
   **Login / Post Login**, and replace the code with:
   ```js
   exports.onExecutePostLogin = async (event, api) => {
     api.idToken.setCustomClaim('role', 'authenticated');
     api.accessToken.setCustomClaim('role', 'authenticated');
   };
   ```
   Press **Deploy**.
2. **Actions > Triggers > post-login**: drag **Supabase role** into the flow and press **Apply**.

### 4. Allow the admin page's address in Auth0
**Applications** > your application > **Settings**:
* **Allowed Callback URLs:** `https://www.caid-us.com/admin, https://caid-us.com/admin, http://localhost:5173/admin`
* **Allowed Logout URLs:** `https://www.caid-us.com, https://caid-us.com, http://localhost:5173`
* **Allowed Web Origins:** `https://www.caid-us.com, https://caid-us.com, http://localhost:5173`

Press **Save Changes**. The live site redirects `caid-us.com` to `www.caid-us.com`, so the `www` addresses
are the ones used in production; the address must match exactly, including `https` and `www`.

### 5. Try it
Run `npm run dev`, open http://localhost:5173/admin, log in and add a job. Open
http://localhost:5173/careers: the job is listed.

If the admin page says it can't manage jobs, it tells you why (for example, a missing `role` claim means
step 3 isn't active yet, and "not on the admin list" means step 1's insert is missing your email).
Admins also need a **verified** email in Auth0: Auth0 sends a verification email at sign-up.

## Day to day

* **Add, edit, close or delete a job:** https://caid-us.com/admin. Closed jobs stay in the table but
  leave the Careers page.
* **Add or remove an admin:** SQL Editor, `insert into public.admins (email) values ('them@caid-us.com');`
  or `delete from public.admins where email = 'them@caid-us.com';`. Takes effect immediately.
* You can also see and edit jobs in **Table Editor > jobs**.
* Free Supabase projects pause after a week without any requests. A paused project makes the Careers page
  show its "couldn't load open roles" message until you restore it from the dashboard.
