# CAID Website Google Sheet

The public website has no server of its own for jobs and forms. A Google Sheet and the Apps Script in
this folder handle that:

| Website feature | What the script does |
|---|---|
| **Admin page** (`/admin`) | Adds, edits, closes and deletes jobs on the sheet's **Jobs** tab. Admins log in with **Auth0**; the script confirms each request with Auth0 and only accepts verified email addresses on its **ADMIN_EMAILS** list. |
| **Careers page** | Lists every job on the Jobs tab whose Status is `Open`. |
| **Apply** on a job | Emails the application to **careers@caid-us.com** with the resume attached, saves the resume to Google Drive and logs it on the **Applications** tab. |
| **Send a project brief**, **Request my call**, contact form | Emails a CAID-styled message to **info@caid-us.com** and logs it on the **Inquiries** tab. |

Emails are sent from the Google account that deploys the script, with the visitor as **Reply-To**,
so pressing Reply answers them directly. Use a CAID Google Workspace account if you have one
(1,500 emails a day); a personal Gmail account allows 100 a day.

## One-time setup (about 10 minutes)

1. In Google Drive, create a new Google Sheet named **CAID Website**.
2. In the sheet, open **Extensions > Apps Script**.
3. Delete the starter code, paste in the whole of [`Code.gs`](Code.gs) and press **Save**.
4. Open **Project Settings** (gear icon), tick **Show "appsscript.json" manifest file in editor**, then
   go back to the editor, open `appsscript.json` and replace it with [`appsscript.json`](appsscript.json).
   This sets the time zone to Atlanta (US Eastern).
5. In the toolbar, pick the **setup** function and press **Run**. Google asks you to allow access to the
   sheet, Gmail sending, Drive and "connect to an external service" (that is the Auth0 check): choose your
   account and **Allow**. (If you see "Google hasn't verified this app", click
   **Advanced > Go to CAID Website (unsafe)**; it is your own script.)
6. **Choose who can manage jobs.** Setup puts your Google email on the admin list. Open
   **Project Settings > Script properties**, edit **ADMIN_EMAILS** and list the email addresses that may
   use `/admin`, separated by commas (e.g. `kalyan@caid-us.com, sangeetha@caid-us.com`). These must be the
   addresses people log in to Auth0 with, and the address must be verified in Auth0.
7. Press **Deploy > New deployment**, choose type **Web app**, and set:
   * **Execute as:** Me
   * **Who has access:** Anyone
   
   Press **Deploy** and copy the **Web app URL** (it ends in `/exec`).
8. In the website code, open `src/site.config.js` and paste the URL into `formsUrl`
   (or build with `VITE_FORMS_URL=<url>`). Rebuild and upload the site.
9. **In the Auth0 dashboard** (Applications > your application > Settings), add the admin page's address:
   * **Allowed Callback URLs:** `https://caid-us.com/admin` (and `http://localhost:5173/admin` to test locally)
   * **Allowed Logout URLs:** `https://caid-us.com` (and `http://localhost:5173`)
   * **Allowed Web Origins:** `https://caid-us.com` (and `http://localhost:5173`)

   Then **Save Changes**. The tenant is set in `CONFIG.AUTH0_DOMAIN` at the top of `Code.gs` and in
   `auth0` in `src/site.config.js`; keep the two the same.

## Day to day

* **Add a job:** go to `https://caid-us.com/admin`, log in and press **Add job**.
  You can also type straight into the Jobs tab of the sheet; the website shows changes within a minute.
* **Close a job:** set its Status to **Closed** (admin page or sheet). Closed jobs stay in the sheet.
* **Lists** (Responsibilities, Requirements, Nice to Have, Benefits): one item per line
  (Alt+Enter, or Ctrl+Enter on Windows, starts a new line inside a sheet cell).

## Changing the script later

After editing the code in Apps Script, use **Deploy > Manage deployments > Edit (pencil) >
Version: New version > Deploy**. That keeps the same Web app URL, so the website needs no change.
A **New deployment** would create a different URL.

Email addresses, the sender name, the resume folder and the Auth0 tenant are at the top of `Code.gs` in
`CONFIG`. Adding or removing an admin needs no redeploy: just edit **ADMIN_EMAILS** in Script properties
(a removed admin may keep access for up to 5 minutes).

> **If you already set up the sheet with the earlier version** (admin key): paste in the new `Code.gs`,
> run **setup** once (it adds ADMIN_EMAILS and asks for the new permission), edit ADMIN_EMAILS, then
> redeploy with **Manage deployments > New version**. You can delete the old ADMIN_KEY property.
