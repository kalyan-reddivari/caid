# CAID website form emails (Google Apps Script)

The website has no mail server. This Apps Script sends its emails:

| Website feature | What the script does |
|---|---|
| **Apply** on a job | Emails the application to **careers@caid-us.com** with the resume attached and saves the resume to Google Drive. |
| **Send a project brief**, **Request my call**, contact form | Emails a CAID-styled message to **info@caid-us.com**. |

Job postings are **not** kept here: they are in Supabase (see [`../supabase/README.md`](../supabase/README.md)).

Emails are sent from the Google account that deploys the script, with the visitor as **Reply-To**,
so pressing Reply answers them directly. Use a CAID Google Workspace account if you have one
(1,500 emails a day); a personal Gmail account allows 100 a day.

## One-time setup (about 5 minutes)

1. Go to https://script.google.com and press **New project**. Name it **CAID Website forms**.
   (Optional: create it from a Google Sheet instead, with **Extensions > Apps Script**. The script then
   also logs every application and message on that sheet. No sheet is needed otherwise.)
2. Delete the starter code, paste in the whole of [`Code.gs`](Code.gs) and press **Save**.
3. Open **Project Settings** (gear icon), tick **Show "appsscript.json" manifest file in editor**, then
   go back to the editor, open `appsscript.json` and replace it with [`appsscript.json`](appsscript.json).
   This sets the time zone to Atlanta (US Eastern).
4. In the toolbar, pick the **setup** function and press **Run**. Google asks you to allow sending email
   and Drive access: choose your account and **Allow**. (If you see "Google hasn't verified this app",
   click **Advanced > Go to CAID Website forms (unsafe)**; it is your own script.)
5. Press **Deploy > New deployment**, choose type **Web app**, and set:
   * **Execute as:** Me
   * **Who has access:** Anyone

   Press **Deploy** and copy the **Web app URL** (it ends in `/exec`). Opening it in a browser shows
   `{"ok":true,"service":"CAID website forms"}`.
6. In the website code, open `src/site.config.js` and paste the URL into `formsUrl`
   (or set `VITE_FORMS_URL=<url>` in `.env`). Rebuild and upload the site.

Until `formsUrl` is set, the forms tell visitors to email info@caid-us.com or careers@caid-us.com instead.

## Changing the script later

After editing the code in Apps Script, use **Deploy > Manage deployments > Edit (pencil) >
Version: New version > Deploy**. That keeps the same Web app URL, so the website needs no change.
A **New deployment** would create a different URL.

Email addresses, the sender name and the resume folder are at the top of `Code.gs` in `CONFIG`.
