// Talks to the "CAID Website" Google Sheet script (google-apps-script/Code.gs), which stores the job
// openings and emails the website's forms. Requests use text/plain so the browser sends them without a
// CORS preflight, which Apps Script web apps do not answer.
import SITE from '../site.config.js';

export class SheetError extends Error {
  /** `code` is set for errors the page reacts to, e.g. 'auth_expired' or 'not_admin'. */
  constructor(message, code = '') {
    super(message);
    this.code = code;
  }
}

const NOT_CONNECTED = 'not-connected';

export const sheetConnected = () => !!SITE.formsUrl;

async function parse(res) {
  let data;
  try {
    data = await res.json();
  } catch {
    throw new SheetError('The server sent an unexpected reply.');
  }
  if (!data.ok) throw new SheetError(data.error || 'The request failed.', data.code || '');
  return data;
}

function url() {
  if (!SITE.formsUrl) throw new SheetError(NOT_CONNECTED);
  return SITE.formsUrl;
}

async function post(action, payload = {}) {
  const res = await fetch(url(), {
    method: 'POST',
    headers: { 'Content-Type': 'text/plain;charset=utf-8' },
    body: JSON.stringify({ action, ...payload }),
    redirect: 'follow',
  });
  return parse(res);
}

/** Open jobs for the Careers page. */
export async function fetchOpenJobs() {
  const res = await fetch(`${url()}?action=jobs`, { redirect: 'follow' });
  return (await parse(res)).jobs;
}

// ---- admin: `token` is the signed-in admin's Auth0 access token, which the script checks with Auth0 ----

export const adminJobs = (token) => post('adminJobs', { token });
export const saveJob = (token, job) => post('saveJob', { token, job });
export const deleteJob = (token, id) => post('deleteJob', { token, id });

// ---- forms ----

export const sendContact = (form) => post('contact', form);

function toBase64(file) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result).split(',')[1] || '');
    reader.onerror = () => reject(new SheetError('Your resume could not be read. Please try another file.'));
    reader.readAsDataURL(file);
  });
}

export async function sendApplication(jobId, form, resumeFile) {
  const data = await toBase64(resumeFile);
  return post('apply', { jobId, ...form, resume: { name: resumeFile.name, type: resumeFile.type, data } });
}

/**
 * A sentence to show the visitor when a request fails. `fallback` names what to do instead,
 * e.g. "email info@caid-us.com".
 */
export function sheetErrorMessage(err, fallback) {
  if (err instanceof SheetError) {
    if (err.message === NOT_CONNECTED) return `This form is not connected yet. Please ${fallback}.`;
    return err.message;
  }
  return `We couldn't reach our server just now. Please try again, or ${fallback}.`;
}
