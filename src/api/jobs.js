// Job postings, stored in Supabase (supabase/README.md). Anyone can read the open jobs. The /admin page
// sends the admin's Auth0 ID token, which Supabase accepts through Third-Party Auth; row-level security
// in supabase/schema.sql decides who may change jobs. The Supabase library is loaded only when a page
// asks for jobs, so it stays out of the bundle the rest of the site loads.
import SITE from '../site.config.js';

export class JobsError extends Error {
  /** `code` is set for errors the page reacts to: 'not_connected', 'auth_expired', 'auth_rejected', 'not_admin'. */
  constructor(message, code = '') {
    super(message);
    this.code = code;
  }
}

export const jobsConnected = () => !!(SITE.supabase.url && SITE.supabase.key);

// Field names on the page and their columns in the jobs table.
const COLUMNS = {
  id: 'id', title: 'title', department: 'department', location: 'location', workMode: 'work_mode',
  employmentType: 'employment_type', experience: 'experience', salaryRange: 'salary_range',
  description: 'description', responsibilities: 'responsibilities', requirements: 'requirements',
  niceToHave: 'nice_to_have', benefits: 'benefits', status: 'status', postedDate: 'posted_date',
};
const SELECT = Object.values(COLUMNS).join(',');

const fromRow = (row) => Object.fromEntries(
  Object.entries(COLUMNS).map(([key, col]) => [key, row[col] == null ? '' : String(row[col])]),
);

function toRow(job) {
  const row = {};
  for (const [key, col] of Object.entries(COLUMNS)) {
    if (key === 'id') continue;
    row[col] = String(job[key] ?? '').replace(/\r\n/g, '\n').trim();
  }
  row.status = row.status === 'Closed' ? 'Closed' : 'Open';
  if (!/^\d{4}-\d{2}-\d{2}$/.test(row.posted_date)) delete row.posted_date; // the table defaults to today
  return row;
}

let library;
async function makeClient(accessToken) {
  if (!jobsConnected()) throw new JobsError('Jobs are not connected yet.', 'not_connected');
  library ||= import('@supabase/supabase-js');
  const { createClient } = await library;
  return createClient(SITE.supabase.url, SITE.supabase.key, {
    auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
    ...(accessToken ? { accessToken } : {}),
  });
}

let publicClient;
const visitor = () => (publicClient ||= makeClient());

/** Turns a Supabase reply into data, or a JobsError with a sentence the page can show. */
function check({ data, error, status }) {
  if (!error) return data;
  const text = `${error.message || ''} ${error.details || ''}`;
  if (/expired/i.test(text) && /jwt|token/i.test(text)) {
    throw new JobsError('Your sign-in has expired. Please log in again.', 'auth_expired');
  }
  if (status === 401) {
    throw new JobsError(`The jobs database did not accept your login (${error.message}). Check steps 2 and 3 in supabase/README.md.`, 'auth_rejected');
  }
  if (error.code === '42501' || status === 403) {
    throw new JobsError("Your account isn't allowed to change jobs. Ask the site owner to add your email to the admins table in Supabase.", 'not_admin');
  }
  if (error.code === '23505') throw new JobsError('A job with that Job ID already exists. Pick another ID or leave it empty.');
  if (error.code === '23514') throw new JobsError('Some details are invalid: check the title, and that the Job ID uses only letters, numbers, dots and dashes.');
  if (!status || /fetch|network/i.test(text)) throw new JobsError("We couldn't reach the jobs database. Check your connection and try again.");
  throw new JobsError(error.message || 'The request failed.');
}

/** Open jobs for the Careers page, newest first. */
export async function fetchOpenJobs() {
  const db = await visitor();
  const rows = check(await db.from('jobs').select(SELECT).eq('status', 'Open')
    .order('posted_date', { ascending: false }).order('id', { ascending: false }));
  return rows.map(fromRow);
}

// ---- admin ----

/**
 * Supabase client for the /admin page. `getToken` returns the admin's Auth0 ID token; it is asked for on
 * every request, so a renewed token is picked up.
 */
export function adminClient(getToken) {
  let client;
  return () => (client ||= makeClient(getToken));
}

/** Who Supabase thinks the caller is: { role, email, emailVerified, isAdmin }. */
export async function adminStatus(db) {
  return check(await (await db()).rpc('admin_status'));
}

/** Every job, open and closed. */
export async function adminJobs(db) {
  const rows = check(await (await db()).from('jobs').select(SELECT)
    .order('posted_date', { ascending: false }).order('id', { ascending: false }));
  return rows.map(fromRow);
}

/** Adds a job (`isNew`) or saves changes to one; returns the saved job. An empty ID is numbered by the table. */
export async function saveJob(db, job, isNew) {
  const client = await db();
  const row = toRow(job);
  let rows;
  if (isNew) {
    const id = String(job.id || '').trim();
    rows = check(await client.from('jobs').insert(id ? { ...row, id } : row).select(SELECT));
  } else {
    rows = check(await client.from('jobs').update(row).eq('id', job.id).select(SELECT));
    if (!rows.length) throw new JobsError(`Job ${job.id} no longer exists. Reload the page.`);
  }
  return fromRow(rows[0]);
}

export async function deleteJob(db, id) {
  const rows = check(await (await db()).from('jobs').delete().eq('id', id).select('id'));
  if (!rows.length) throw new JobsError('That job was already deleted. Reload the page.');
}
