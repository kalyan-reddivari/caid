// Talks to the CAID Website Apps Script (google-apps-script/Code.gs), which emails job applications and
// the contact forms. (Job postings themselves are in Supabase: see jobs.js.) Requests use text/plain so
// the browser sends them without a CORS preflight, which Apps Script web apps do not answer.
import SITE from '../site.config.js';

export class SheetError extends Error {}

const NOT_CONNECTED = 'not-connected';

export const sheetConnected = () => !!SITE.formsUrl;

async function parse(res) {
  let data;
  try {
    data = await res.json();
  } catch {
    throw new SheetError('The server sent an unexpected reply.');
  }
  if (!data.ok) throw new SheetError(data.error || 'The request failed.');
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

export const sendContact = (form) => post('contact', form);

function toBase64(file) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result).split(',')[1] || '');
    reader.onerror = () => reject(new SheetError('Your resume could not be read. Please try another file.'));
    reader.readAsDataURL(file);
  });
}

/** `job` is the posting being applied for; its details go into the email to the careers inbox. */
export async function sendApplication(job, form, resumeFile) {
  const data = await toBase64(resumeFile);
  const { id, title, department, location, workMode, employmentType } = job;
  return post('apply', {
    job: { id, title, department, location, workMode, employmentType },
    ...form,
    resume: { name: resumeFile.name, type: resumeFile.type, data },
  });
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
