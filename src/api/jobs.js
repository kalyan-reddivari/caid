// Talks to the Supabase database (supabase/README.md). Anyone can read the open jobs. The /admin page logs
// in with a username and password that the database checks (admin_login) and gets a session token,
// which it sends in the x-admin-token header; row-level security in supabase/schema.sql only lets valid
// sessions see or change admin data. The Supabase library is loaded only when a page needs it, so it
// stays out of the bundle the rest of the site loads.
import SITE from '../site.config.js';

export class JobsError extends Error {
  /** `code` is set for errors the page reacts to: 'not_connected', 'not_admin'. */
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
async function makeClient(adminToken) {
  if (!jobsConnected()) throw new JobsError('The database is not connected yet.', 'not_connected');
  library ||= import('@supabase/supabase-js');
  const { createClient } = await library;
  return createClient(SITE.supabase.url, SITE.supabase.key, {
    auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
    ...(adminToken ? { global: { headers: { 'x-admin-token': adminToken } } } : {}),
  });
}

let publicClient;
const visitor = () => (publicClient ||= makeClient());

/** Turns a Supabase reply into data, or a JobsError with a sentence the page can show. */
function check({ data, error, status }) {
  if (!error) return data;
  const text = `${error.message || ''} ${error.details || ''}`;
  if (error.code === '42501' || status === 401 || status === 403) {
    throw new JobsError('Your session has ended. Please log in again.', 'not_admin');
  }
  if (error.code === '23505') throw new JobsError('A job with that Job ID already exists. Pick another ID or leave it empty.');
  if (error.code === '23514') throw new JobsError('Some details are invalid: check the title, and that the Job ID uses only letters, numbers, dots and dashes.');
  if (!status || /fetch|network/i.test(text)) throw new JobsError("We couldn't reach the database. Check your connection and try again.");
  throw new JobsError(error.message || 'The request failed.');
}

/** Open jobs for the Careers page, newest first. */
export async function fetchOpenJobs() {
  const db = await visitor();
  const rows = check(await db.from('jobs').select(SELECT).eq('status', 'Open')
    .order('posted_date', { ascending: false }).order('id', { ascending: false }));
  return rows.map(fromRow);
}

// ================================================================ admin: session

/** Checks a username and password in the database. Returns { token, username, displayName }. */
export async function adminLogin(username, password) {
  const res = check(await (await visitor()).rpc('admin_login', { p_username: username, p_password: password }));
  if (!res?.ok) throw new JobsError(res?.error || 'Wrong username or password.');
  return res;
}

/** A Supabase client that sends the admin's session token with every request. */
export function adminClient(token) {
  let client;
  return () => (client ||= makeClient(token));
}

/** The logged-in admin ({ username, displayName, expiresAt }), or null when the session has ended. */
export async function adminMe(db) {
  return check(await (await db()).rpc('admin_me'));
}

export async function adminLogout(db) {
  check(await (await db()).rpc('admin_logout'));
}

// ================================================================ admin: jobs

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
    if (!rows.length) throw new JobsError(`Job ${job.id} could not be saved. It may have been deleted, or your session ended.`, 'maybe_expired');
  }
  return fromRow(rows[0]);
}

export async function deleteJob(db, id) {
  const rows = check(await (await db()).from('jobs').delete().eq('id', id).select('id'));
  if (!rows.length) throw new JobsError('That job could not be deleted. It may already be gone, or your session ended.', 'maybe_expired');
}

// ================================================================ admin: applicants

const APPLICATION_FIELDS = 'id,job_id,job_title,full_name,email,phone,profile_url,cover_letter,resume_name,resume_type,resume_size,status,email_status,created_at,updated_at,updated_by';
export const APPLICANT_STATUSES = ['New', 'Reviewed', 'Shortlisted', 'Rejected'];

const applicantFromRow = (r) => ({
  id: r.id, jobId: r.job_id || '', jobTitle: r.job_title, fullName: r.full_name, email: r.email,
  phone: r.phone, profileUrl: r.profile_url, coverLetter: r.cover_letter, resumeName: r.resume_name,
  resumeType: r.resume_type, resumeSize: r.resume_size, status: r.status, emailStatus: r.email_status,
  createdAt: r.created_at, updatedAt: r.updated_at, updatedBy: r.updated_by,
});

/** Every application, newest first. */
export async function adminApplications(db) {
  const rows = check(await (await db()).from('applications').select(APPLICATION_FIELDS).order('created_at', { ascending: false }));
  return rows.map(applicantFromRow);
}

export async function setApplicationStatus(db, id, status) {
  const rows = check(await (await db()).from('applications').update({ status }).eq('id', id).select('id'));
  if (!rows.length) throw new JobsError('That application could not be updated. Reload the page.', 'maybe_expired');
}

export async function deleteApplication(db, id) {
  const rows = check(await (await db()).from('applications').delete().eq('id', id).select('id'));
  if (!rows.length) throw new JobsError('That application could not be deleted. Reload the page.', 'maybe_expired');
}

/** The applicant's resume as a File, ready to open or download. */
export async function fetchResume(db, id) {
  const res = check(await (await db()).rpc('admin_resume', { p_application_id: id }));
  if (!res) throw new JobsError('That resume could not be found. Reload the page.', 'maybe_expired');
  const bytes = Uint8Array.from(atob(res.data), (c) => c.charCodeAt(0));
  return new File([bytes], res.name, { type: res.type || 'application/octet-stream' });
}

// ================================================================ admin: notifications

const INQUIRY_FIELDS = 'id,kind,name,email,company,interest,message,details,status,email_status,created_at,updated_at,updated_by';

const inquiryFromRow = (r) => ({
  id: r.id, kind: r.kind, name: r.name, email: r.email, company: r.company, interest: r.interest,
  message: r.message, details: Array.isArray(r.details) ? r.details : [], status: r.status,
  emailStatus: r.email_status, createdAt: r.created_at, updatedAt: r.updated_at, updatedBy: r.updated_by,
});

/** Call requests, project briefs and contact messages, newest first. */
export async function adminInquiries(db) {
  const rows = check(await (await db()).from('inquiries').select(INQUIRY_FIELDS).order('created_at', { ascending: false }));
  return rows.map(inquiryFromRow);
}

export async function setInquiryStatus(db, id, status) {
  const rows = check(await (await db()).from('inquiries').update({ status }).eq('id', id).select('id'));
  if (!rows.length) throw new JobsError('That notification could not be updated. Reload the page.', 'maybe_expired');
}

export async function deleteInquiry(db, id) {
  const rows = check(await (await db()).from('inquiries').delete().eq('id', id).select('id'));
  if (!rows.length) throw new JobsError('That notification could not be deleted. Reload the page.', 'maybe_expired');
}
