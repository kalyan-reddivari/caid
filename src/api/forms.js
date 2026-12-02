// Sends the website's forms to the email functions in api/mail/ (Vercel functions that mail through the
// CAID Namecheap mailbox). Job postings themselves are in Supabase: see jobs.js.
import SITE from '../site.config.js';

export class FormError extends Error {
  /** `code` is 'not_configured' when the server has no email settings yet. */
  constructor(message, code = '') {
    super(message);
    this.code = code;
  }
}

/** Resume size limit; api/mail/apply.js enforces the same. */
export const MAX_RESUME_MB = 3;

async function post(path, payload) {
  let res;
  try {
    res = await fetch(`${SITE.mailApi}/${path}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    });
  } catch {
    throw new FormError('network');
  }
  let data = null;
  try {
    data = await res.json();
  } catch {
    // e.g. a 404 page when the site runs without the email functions
  }
  if (res.status === 413) throw new FormError(`Your resume is too large. Please keep it under ${MAX_RESUME_MB} MB.`);
  if (!data) throw new FormError('network');
  if (!data.ok) throw new FormError(data.error || 'The request failed.', data.code || '');
  return data;
}

export const sendContact = (form) => post('contact', form);

function toBase64(file) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result).split(',')[1] || '');
    reader.onerror = () => reject(new FormError('Your resume could not be read. Please try another file.'));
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
 * A sentence to show the visitor when a form fails. `fallback` names what to do instead,
 * e.g. "email info@caid-us.com".
 */
export function formErrorMessage(err, fallback) {
  if (err instanceof FormError) {
    if (err.code === 'not_configured') return `This form is not connected yet. Please ${fallback}.`;
    if (err.message !== 'network') return err.message;
  }
  return `We couldn't reach our server just now. Please try again, or ${fallback}.`;
}
