/**
 * CAID website: job openings and form emails, running as a Google Apps Script web app.
 *
 * Lives inside the "CAID Website" Google Sheet (Extensions > Apps Script). It:
 *   - keeps the job openings on the "Jobs" tab, which the website's Careers page reads;
 *   - lets the website's admin page (/admin) add, edit, close and delete jobs. Admins log in there with
 *     Auth0; each request carries their Auth0 access token, which this script checks with Auth0 and
 *     against the ADMIN_EMAILS script property;
 *   - emails job applications, resume attached, to careers@caid-us.com and logs them on "Applications";
 *   - emails the contact form, "Send a project brief" and "Request my call" to info@caid-us.com
 *     and logs them on "Inquiries".
 *
 * Setup steps are in README.md next to this file.
 */

const CONFIG = {
  INFO_TO: 'info@caid-us.com',
  CAREERS_TO: 'careers@caid-us.com',
  FROM_NAME: 'CAID Website',
  SITE_URL: 'https://caid-us.com',
  TIME_ZONE: 'America/New_York',
  JOBS_SHEET: 'Jobs',
  APPLICATIONS_SHEET: 'Applications',
  INQUIRIES_SHEET: 'Inquiries',
  // Resumes are also saved in this Google Drive folder, linked from the Applications tab.
  SAVE_RESUMES_TO_DRIVE: true,
  RESUME_FOLDER: 'CAID Website - Resumes',
  MAX_RESUME_MB: 10,
  // The Auth0 tenant the website's /admin page logs in with (same as auth0.domain in src/site.config.js).
  AUTH0_DOMAIN: 'dev-w0mqgqtou6c6q46z.us.auth0.com',
};

// Job fields and their column headings on the Jobs tab. Columns may be reordered in the sheet.
const JOB_COLUMNS = [
  ['id', 'Job ID'],
  ['title', 'Title'],
  ['department', 'Department'],
  ['location', 'Location'],
  ['workMode', 'Work Mode'],
  ['employmentType', 'Employment Type'],
  ['experience', 'Experience'],
  ['salaryRange', 'Salary Range'],
  ['description', 'About the Role'],
  ['responsibilities', 'Responsibilities'],
  ['requirements', 'Requirements'],
  ['niceToHave', 'Nice to Have'],
  ['benefits', 'Benefits'],
  ['status', 'Status'],
  ['postedDate', 'Posted Date'],
];
const TEXT_LIMITS = { description: 4000, responsibilities: 4000, requirements: 4000, niceToHave: 4000, benefits: 4000 };
const WORK_MODES = ['On-site', 'Hybrid', 'Remote'];
const EMPLOYMENT_TYPES = ['Full time', 'Part time', 'Contract', 'Internship'];

// ---------------------------------------------------------------- web app entry points

function doGet(e) {
  return handle_(() => {
    const action = (e && e.parameter && e.parameter.action) || 'jobs';
    if (action === 'jobs') return { jobs: readJobs_().filter((j) => j.status === 'Open') };
    throw new UserError_('Unknown request.');
  });
}

function doPost(e) {
  return handle_(() => {
    let body;
    try {
      body = JSON.parse(e.postData.contents);
    } catch (err) {
      throw new UserError_('The request could not be read.');
    }
    switch (body.action) {
      case 'adminJobs': requireAdmin_(body.token); return { jobs: readJobs_(), sheetUrl: SpreadsheetApp.getActive().getUrl() };
      case 'saveJob': {
        const admin = requireAdmin_(body.token);
        const job = saveJob_(body.job || {});
        console.log(admin + ' saved job ' + job.id + ' (' + job.status + ')');
        return { job: job };
      }
      case 'deleteJob': {
        const admin = requireAdmin_(body.token);
        deleteJob_(body.id);
        console.log(admin + ' deleted job ' + body.id);
        return {};
      }
      case 'apply': return apply_(body);
      case 'contact': return contact_(body);
      default: throw new UserError_('Unknown request.');
    }
  });
}

function handle_(fn) {
  let out;
  try {
    out = Object.assign({ ok: true }, fn());
  } catch (err) {
    const user = err instanceof UserError_;
    if (!user) console.error(err && err.stack ? err.stack : err);
    out = { ok: false, error: user ? err.message : 'Something went wrong on our side. Please try again in a minute.' };
    if (user && err.code) out.code = err.code;
  }
  return ContentService.createTextOutput(JSON.stringify(out)).setMimeType(ContentService.MimeType.JSON);
}

/** An error whose message is safe to show on the website. `code` lets the page react (e.g. 'not_admin'). */
function UserError_(message, code) { this.message = message; this.code = code || ''; }

/**
 * Checks the Auth0 access token sent by the /admin page and returns the admin's email.
 * Auth0's /userinfo endpoint accepts only valid, unexpired tokens issued by this tenant, so asking it is
 * the check. The answer is cached for 5 minutes, because Auth0 limits /userinfo calls per user.
 */
function requireAdmin_(token) {
  if (!token || typeof token !== 'string' || token.length > 4000) {
    throw new UserError_('Please log in again.', 'auth_expired');
  }
  const cache = CacheService.getScriptCache();
  const cacheKey = 'auth0_' + Utilities.base64EncodeWebSafe(Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256, token));
  let email = cache.get(cacheKey);
  if (!email) {
    const res = UrlFetchApp.fetch('https://' + CONFIG.AUTH0_DOMAIN + '/userinfo', {
      headers: { Authorization: 'Bearer ' + token },
      muteHttpExceptions: true,
    });
    const status = res.getResponseCode();
    if (status === 401 || status === 403) throw new UserError_('Your sign-in has expired. Please log in again.', 'auth_expired');
    if (status === 429) throw new UserError_('Too many sign-in checks just now. Wait a minute and try again.');
    if (status !== 200) throw new Error('Auth0 /userinfo answered HTTP ' + status + ': ' + res.getContentText().slice(0, 200));
    const info = JSON.parse(res.getContentText());
    if (!info.email) throw new UserError_('Your Auth0 account has no email address, so it cannot be an admin.', 'not_admin');
    if (info.email_verified !== true) {
      throw new UserError_('Verify your email address first: open the email Auth0 sent you, then log out and in again.', 'not_admin');
    }
    email = String(info.email).toLowerCase();
    cache.put(cacheKey, email, 300);
  }
  if (adminEmails_().indexOf(email) < 0) {
    throw new UserError_(email + ' is not on the admin list. Ask the site owner to add it to ADMIN_EMAILS in the sheet\'s Apps Script settings.', 'not_admin');
  }
  return email;
}

/** ADMIN_EMAILS script property: comma-separated email addresses allowed to manage jobs. */
function adminEmails_() {
  const raw = PropertiesService.getScriptProperties().getProperty('ADMIN_EMAILS') || '';
  return raw.split(/[,;\s]+/).map((s) => s.trim().toLowerCase()).filter(Boolean);
}

// ---------------------------------------------------------------- one-time setup

/** Run once from the editor: creates the tabs and starts the admin list with your own email address. */
function setup() {
  const ss = SpreadsheetApp.getActive();
  const jobs = ensureSheet_(ss, CONFIG.JOBS_SHEET, JOB_COLUMNS.map((c) => c[1]));
  jobs.getRange('A:Z').setWrap(true).setVerticalAlignment('top');
  jobs.getRange(2, colIndex_(jobs, 'status'), 500, 1)
    .setDataValidation(SpreadsheetApp.newDataValidation().requireValueInList(['Open', 'Closed'], true).build());
  jobs.getRange(2, colIndex_(jobs, 'workMode'), 500, 1)
    .setDataValidation(SpreadsheetApp.newDataValidation().requireValueInList(WORK_MODES, true).setAllowInvalid(true).build());
  jobs.getRange(2, colIndex_(jobs, 'employmentType'), 500, 1)
    .setDataValidation(SpreadsheetApp.newDataValidation().requireValueInList(EMPLOYMENT_TYPES, true).setAllowInvalid(true).build());
  jobs.getRange(2, colIndex_(jobs, 'postedDate'), 500, 1).setNumberFormat('yyyy-mm-dd');

  ensureSheet_(ss, CONFIG.APPLICATIONS_SHEET, ['Applied', 'Job ID', 'Role', 'Name', 'Email', 'Phone', 'LinkedIn / portfolio', 'Why this role', 'Resume']);
  ensureSheet_(ss, CONFIG.INQUIRIES_SHEET, ['Received', 'Type', 'Name', 'Email', 'Company', 'Interest', 'Message']);

  const props = PropertiesService.getScriptProperties();
  if (!props.getProperty('ADMIN_EMAILS')) props.setProperty('ADMIN_EMAILS', Session.getEffectiveUser().getEmail() || '');
  console.log('Setup done. Admins who can manage jobs at /admin: ' + (props.getProperty('ADMIN_EMAILS') || '(none yet)'));
  console.log('They log in there with Auth0 using these email addresses (verified). To change the list: '
    + 'Project Settings > Script properties > ADMIN_EMAILS (comma-separated).');
}

function ensureSheet_(ss, name, headers) {
  let sheet = ss.getSheetByName(name);
  if (!sheet) sheet = ss.insertSheet(name);
  if (sheet.getLastRow() === 0) {
    sheet.getRange(1, 1, 1, headers.length).setValues([headers])
      .setFontWeight('bold').setBackground('#0e7c73').setFontColor('#ffffff');
    sheet.setFrozenRows(1);
  }
  return sheet;
}

// ---------------------------------------------------------------- jobs

function jobsSheet_() {
  const sheet = SpreadsheetApp.getActive().getSheetByName(CONFIG.JOBS_SHEET);
  if (!sheet) throw new UserError_('The Jobs tab is missing. Run setup() in the Apps Script editor.');
  return sheet;
}

/** Maps each job field to its column number (1-based), by matching the header row. */
function headerMap_(sheet) {
  const norm = (s) => String(s).toLowerCase().replace(/[^a-z0-9]/g, '');
  const byHeading = {};
  JOB_COLUMNS.forEach(([key, heading]) => { byHeading[norm(heading)] = key; byHeading[norm(key)] = key; });
  const headers = sheet.getRange(1, 1, 1, Math.max(sheet.getLastColumn(), 1)).getValues()[0];
  const map = {};
  headers.forEach((h, i) => { const key = byHeading[norm(h)]; if (key && !map[key]) map[key] = i + 1; });
  if (!map.title || !map.id) throw new UserError_('The Jobs tab needs "Job ID" and "Title" columns.');
  return map;
}

function colIndex_(sheet, key) {
  return headerMap_(sheet)[key];
}

function readJobs_() {
  const sheet = jobsSheet_();
  const map = headerMap_(sheet);
  const last = sheet.getLastRow();
  if (last < 2) return [];
  const rows = sheet.getRange(2, 1, last - 1, sheet.getLastColumn()).getValues();
  const jobs = [];
  rows.forEach((row) => {
    const job = {};
    JOB_COLUMNS.forEach(([key]) => {
      const v = map[key] ? row[map[key] - 1] : '';
      job[key] = v instanceof Date ? Utilities.formatDate(v, Session.getScriptTimeZone(), 'yyyy-MM-dd') : String(v).trim();
    });
    if (!job.title) return;
    job.status = /^(closed|no|filled|draft|inactive|on ?hold)$/i.test(job.status) ? 'Closed' : 'Open';
    jobs.push(job);
  });
  // Newest first
  return jobs.sort((a, b) => String(b.postedDate).localeCompare(String(a.postedDate)));
}

function saveJob_(input) {
  const lock = LockService.getScriptLock();
  lock.waitLock(20000);
  try {
    const sheet = jobsSheet_();
    const map = headerMap_(sheet);
    const job = cleanJob_(input);
    const ids = sheet.getLastRow() < 2 ? [] : sheet.getRange(2, map.id, sheet.getLastRow() - 1, 1).getValues().map((r) => String(r[0]).trim());

    let rowNumber;
    if (job.id) {
      const i = ids.indexOf(job.id);
      if (i >= 0) rowNumber = i + 2;
      else if (input.isNew === false) throw new UserError_('Job ' + job.id + ' no longer exists. Reload the page.');
      else if (!/^[A-Za-z0-9._-]{1,40}$/.test(job.id)) throw new UserError_('A Job ID may only use letters, numbers, dots, dashes and underscores.');
    } else {
      job.id = nextJobId_(ids);
    }
    if (!rowNumber) rowNumber = sheet.getLastRow() + 1;

    const width = sheet.getLastColumn();
    const row = rowNumber <= sheet.getLastRow() ? sheet.getRange(rowNumber, 1, 1, width).getValues()[0] : new Array(width).fill('');
    JOB_COLUMNS.forEach(([key]) => {
      if (!map[key]) return;
      row[map[key] - 1] = key === 'postedDate' ? toDate_(job.postedDate) : safeCell_(job[key]);
    });
    sheet.getRange(rowNumber, 1, 1, width).setValues([row]);
    if (map.postedDate) sheet.getRange(rowNumber, map.postedDate).setNumberFormat('yyyy-mm-dd');
    return job;
  } finally {
    lock.releaseLock();
  }
}

function cleanJob_(input) {
  const job = {};
  JOB_COLUMNS.forEach(([key]) => {
    const limit = TEXT_LIMITS[key] || 200;
    job[key] = String(input[key] == null ? '' : input[key]).replace(/\r\n/g, '\n').trim().slice(0, limit);
  });
  if (!job.title) throw new UserError_('Give the job a title.');
  job.status = job.status === 'Closed' ? 'Closed' : 'Open';
  if (!/^\d{4}-\d{2}-\d{2}$/.test(job.postedDate)) job.postedDate = Utilities.formatDate(new Date(), Session.getScriptTimeZone(), 'yyyy-MM-dd');
  return job;
}

function nextJobId_(ids) {
  let max = 0;
  ids.forEach((id) => { const m = /^CAID-(\d+)$/i.exec(id); if (m) max = Math.max(max, Number(m[1])); });
  return 'CAID-' + String(max + 1).padStart(3, '0');
}

function toDate_(iso) {
  const [y, m, d] = iso.split('-').map(Number);
  return new Date(y, m - 1, d);
}

function deleteJob_(id) {
  const lock = LockService.getScriptLock();
  lock.waitLock(20000);
  try {
    const sheet = jobsSheet_();
    const map = headerMap_(sheet);
    if (sheet.getLastRow() < 2) return;
    const ids = sheet.getRange(2, map.id, sheet.getLastRow() - 1, 1).getValues().map((r) => String(r[0]).trim());
    const i = ids.indexOf(String(id || '').trim());
    if (i < 0) throw new UserError_('That job was not found. Reload the page.');
    sheet.deleteRow(i + 2);
  } finally {
    lock.releaseLock();
  }
}

// ---------------------------------------------------------------- applications

function apply_(b) {
  if (b.website) return {}; // hidden field that only bots fill in
  const fullName = req_(b.fullName, 'Enter your full name.', 200);
  const email = req_(b.email, 'Enter your email address.', 200);
  if (!isEmail_(email)) throw new UserError_('Enter a valid email address.');
  const phone = opt_(b.phone, 50);
  const profileUrl = opt_(b.profileUrl, 500);
  const coverLetter = opt_(b.coverLetter, 4000);

  const job = readJobs_().find((j) => j.id === String(b.jobId || '') && j.status === 'Open');
  if (!job) throw new UserError_('This role is no longer open.');

  const r = b.resume || {};
  if (!r.data || !r.name) throw new UserError_('Please attach your resume (PDF or Word).');
  const ext = String(r.name).split('.').pop().toLowerCase();
  if (['pdf', 'doc', 'docx'].indexOf(ext) < 0) throw new UserError_('Your resume must be a PDF or Word file (.pdf, .doc or .docx).');
  const bytes = Utilities.base64Decode(r.data);
  if (bytes.length > CONFIG.MAX_RESUME_MB * 1024 * 1024) throw new UserError_('Your resume must be ' + CONFIG.MAX_RESUME_MB + ' MB or smaller.');
  const fileName = String(r.name).replace(/[\\/:*?"<>|]/g, '_').slice(0, 150);
  const type = { pdf: 'application/pdf', doc: 'application/msword', docx: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document' }[ext];
  const resume = Utilities.newBlob(bytes, type, fileName);

  let resumeLink = '';
  if (CONFIG.SAVE_RESUMES_TO_DRIVE) {
    try {
      const file = resumeFolder_().createFile(resume.copyBlob().setName(job.id + ' - ' + fullName + ' - ' + fileName));
      resumeLink = file.getUrl();
    } catch (err) {
      console.error('Could not save resume to Drive: ' + err);
    }
  }

  const now = new Date();
  const log = SpreadsheetApp.getActive().getSheetByName(CONFIG.APPLICATIONS_SHEET);
  if (log) log.appendRow([now, job.id, job.title, safeCell_(fullName), email, safeCell_(phone), safeCell_(profileUrl), safeCell_(coverLetter), resumeLink || fileName]);

  const first = fullName.split(/\s+/)[0];
  const facts = [job.department, job.location, job.workMode, job.employmentType].filter(Boolean).join(' · ');
  const spec = {
    subject: 'Job application: ' + job.title + ' - ' + fullName,
    badge: 'Job application', tone: 'teal',
    title: fullName + ' applied for ' + job.title,
    intro: (facts ? facts + '. ' : '') + 'The resume is attached to this email.',
    rows: [
      ['Candidate', fullName],
      ['Email', email, 'mailto:' + email],
      ['Phone', phone, phone ? 'tel:' + phone.replace(/[^+0-9]/g, '') : ''],
      ['LinkedIn / portfolio', profileUrl, /^https?:\/\//i.test(profileUrl) ? profileUrl : ''],
      ['Role', job.title],
      ['Job ID', job.id],
      ['Resume', fileName + ' (attached)', resumeLink],
      ['Applied', when_(now)],
    ],
    messageLabel: 'Why this role', message: coverLetter,
    ctaLabel: 'Reply to ' + first, ctaHref: mailto_(email, 'Your application for ' + job.title + ' at CAID'),
    footer: 'Replying to this email goes straight to the candidate. The application is also on the Applications tab of the CAID Website sheet.',
  };
  send_(CONFIG.CAREERS_TO, email, fullName, spec, [resume]);
  return { message: 'Application received for ' + job.title };
}

function resumeFolder_() {
  const props = PropertiesService.getScriptProperties();
  const id = props.getProperty('RESUME_FOLDER_ID');
  if (id) {
    try { return DriveApp.getFolderById(id); } catch (err) { /* deleted: make a new one */ }
  }
  const folder = DriveApp.createFolder(CONFIG.RESUME_FOLDER);
  props.setProperty('RESUME_FOLDER_ID', folder.getId());
  return folder;
}

// ---------------------------------------------------------------- contact, project brief, call request

function contact_(b) {
  if (b.website) return {};
  const name = req_(b.name, 'Enter your name.', 200);
  const email = req_(b.email, 'Enter your email address.', 200);
  if (!isEmail_(email)) throw new UserError_('Enter a valid email address.');
  const company = opt_(b.company, 200);
  const interest = opt_(b.interest, 100);
  const message = req_(b.message, 'Tell us a little about what you need.', 4000);
  const at = company ? ' (' + company + ')' : '';
  const first = name.split(/\s+/)[0];
  const now = new Date();

  let spec;
  let type;
  const rows = [['Name', name], ['Email', email, 'mailto:' + email], ['Company', company]];
  if (/^discovery call$/i.test(interest)) {
    type = 'Call request';
    spec = {
      subject: 'Call request from ' + name + at, badge: 'Call request', tone: 'amber',
      title: name + ' would like a call',
      intro: 'Requested through "Request my call" on the website. Reply with a few times that suit you. We promised an answer within one business day.',
      rows: rows, messageLabel: 'What they want to talk about', message: message,
    };
  } else if (/^new project brief$/i.test(interest)) {
    type = 'Project brief';
    const brief = parseBrief_(message);
    spec = {
      subject: 'New project brief from ' + name + at, badge: 'Project brief', tone: 'teal',
      title: 'New project brief from ' + name,
      intro: 'Sent through the project brief form on the website. Budget, timeline and systems are below.',
      rows: rows.concat(brief.fields), messageLabel: brief.label || 'Goals', message: brief.body,
    };
  } else {
    type = 'Message';
    spec = {
      subject: 'Website inquiry' + (interest ? ': ' + interest : '') + ' from ' + name + at, badge: 'Website inquiry', tone: 'ink',
      title: 'New message from ' + name, intro: 'Sent through the contact form on the website.',
      rows: rows.concat([['Interested in', interest]]), messageLabel: 'Message', message: message,
    };
  }
  spec.rows.push(['Received', when_(now)]);
  spec.ctaLabel = 'Reply to ' + first;
  spec.ctaHref = mailto_(email, 'Re: ' + spec.subject);
  spec.footer = 'Replying to this email goes straight to ' + name + '. It is also on the Inquiries tab of the CAID Website sheet.';

  const log = SpreadsheetApp.getActive().getSheetByName(CONFIG.INQUIRIES_SHEET);
  if (log) log.appendRow([now, type, safeCell_(name), email, safeCell_(company), safeCell_(interest), safeCell_(message)]);
  send_(CONFIG.INFO_TO, email, name, spec, []);
  return { message: 'Message received' };
}

/** Splits the brief's "Label: value" header lines from the free-text goals below them. */
function parseBrief_(message) {
  const lines = message.replace(/\r\n/g, '\n').split('\n');
  const fields = [];
  let i = 0;
  for (; i < lines.length; i++) {
    const m = /^([A-Z][A-Za-z /&-]{1,40}):\s+(.+)$/.exec(lines[i].trim());
    if (!m) break;
    fields.push([m[1], m[2]]);
  }
  while (i < lines.length && !lines[i].trim()) i++;
  let label = '';
  const h = i < lines.length ? /^([A-Z][A-Za-z /&-]{1,40}):\s*$/.exec(lines[i].trim()) : null;
  if (h) { label = h[1]; i++; }
  return { fields: fields, label: label, body: lines.slice(i).join('\n').trim() };
}

// ---------------------------------------------------------------- email

function send_(to, replyTo, replyName, spec, attachments) {
  const preheader = spec.title + '. ' + String(spec.message || '').replace(/\s+/g, ' ').slice(0, 120);
  MailApp.sendEmail({
    to: to,
    replyTo: replyTo,
    name: CONFIG.FROM_NAME,
    subject: spec.subject,
    htmlBody: emailHtml_(spec, preheader),
    body: emailText_(spec),
    attachments: attachments,
  });
}

function emailHtml_(s, preheader) {
  const badge = { amber: ['#f0a93b', '#14213d'], ink: ['#ffffff', '#14213d'] }[s.tone] || ['#0e7c73', '#ffffff'];
  const host = CONFIG.SITE_URL.replace(/^https?:\/\//, '').replace(/\/.*$/, '');
  const rows = s.rows.filter((r) => r[1]);
  const label = 'font-size:12px;font-weight:700;letter-spacing:.03em;text-transform:uppercase;color:#5f6879;';
  const details = rows.length ? '<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="border:1px solid #d5dbd3;border-radius:10px;border-collapse:separate;margin:0 0 22px;">'
    + rows.map((r, i) => {
      const border = i === rows.length - 1 ? '' : 'border-bottom:1px solid #e6eae4;';
      const bg = i % 2 ? '#f8faf7' : '#ffffff';
      const value = r[2] ? '<a href="' + esc_(r[2]) + '" style="color:#0a5b55;font-weight:600;text-decoration:none;">' + esc_(r[1]) + '</a>' : multiline_(r[1]);
      return '<tr><td valign="top" style="' + border + 'background:' + bg + ';padding:10px 14px;width:34%;' + label + '">' + esc_(r[0]) + '</td>'
        + '<td valign="top" style="' + border + 'background:' + bg + ';padding:10px 14px;font-size:15px;line-height:1.45;color:#14213d;">' + value + '</td></tr>';
    }).join('') + '</table>' : '';
  const message = s.message ? '<p style="margin:0 0 8px;' + label + '">' + esc_(s.messageLabel || 'Message') + '</p>'
    + '<div style="margin:0 0 24px;padding:16px 18px;background:#e1efec;border-left:4px solid #0e7c73;border-radius:0 10px 10px 0;font-size:15px;line-height:1.6;color:#14213d;">'
    + multiline_(s.message) + '</div>' : '';
  const cta = s.ctaLabel ? '<table role="presentation" cellpadding="0" cellspacing="0" border="0" style="margin:0 0 12px;"><tr><td style="background:#0e7c73;border-radius:8px;">'
    + '<a href="' + esc_(s.ctaHref) + '" style="display:inline-block;padding:12px 22px;font-size:15px;font-weight:700;color:#ffffff;text-decoration:none;border-radius:8px;">' + esc_(s.ctaLabel) + '</a></td></tr></table>' : '';

  return '<!DOCTYPE html><html lang="en"><head><meta charset="UTF-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>' + esc_(s.subject) + '</title></head>'
    + '<body style="margin:0;padding:0;background:#f2f4f1;">'
    + '<div style="display:none;max-height:0;overflow:hidden;opacity:0;color:#f2f4f1;">' + esc_(preheader) + '</div>'
    + '<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="background:#f2f4f1;"><tr><td align="center" style="padding:32px 12px;">'
    + '<table role="presentation" width="600" cellpadding="0" cellspacing="0" border="0" style="width:100%;max-width:600px;font-family:\'Segoe UI\',Helvetica,Arial,sans-serif;color:#14213d;">'
    + '<tr><td style="background:#14213d;border-radius:14px 14px 0 0;padding:22px 28px;"><table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0"><tr>'
    + '<td style="font-size:24px;font-weight:800;letter-spacing:.04em;color:#ffffff;">CA<span style="color:#f0a93b;">I</span>D'
    + '<div style="font-size:11px;font-weight:600;letter-spacing:.08em;color:#aab4c8;text-transform:uppercase;margin-top:2px;">Custom Application and Integration Development</div></td>'
    + '<td align="right" valign="middle"><span style="display:inline-block;background:' + badge[0] + ';color:' + badge[1] + ';font-size:12px;font-weight:700;letter-spacing:.04em;text-transform:uppercase;padding:6px 12px;border-radius:999px;">' + esc_(s.badge) + '</span></td>'
    + '</tr></table></td></tr>'
    + '<tr><td style="height:4px;background:#0e7c73;line-height:4px;font-size:0;">&nbsp;</td></tr>'
    + '<tr><td style="background:#ffffff;padding:30px 28px 8px;border-left:1px solid #d5dbd3;border-right:1px solid #d5dbd3;">'
    + '<h1 style="margin:0 0 8px;font-size:22px;line-height:1.3;font-weight:800;color:#14213d;">' + esc_(s.title) + '</h1>'
    + '<p style="margin:0 0 22px;font-size:15px;line-height:1.55;color:#4a5670;">' + esc_(s.intro) + '</p>'
    + details + message + cta
    + '</td></tr>'
    + '<tr><td style="background:#ffffff;padding:8px 28px 26px;border:1px solid #d5dbd3;border-top:0;border-radius:0 0 14px 14px;">'
    + '<p style="margin:18px 0 0;padding-top:16px;border-top:1px solid #e6eae4;font-size:12px;line-height:1.6;color:#5f6879;">' + esc_(s.footer)
    + '<br>CAID LLC &middot; Atlanta, Georgia &middot; <a href="' + esc_(CONFIG.SITE_URL) + '" style="color:#0a5b55;text-decoration:none;">' + esc_(host) + '</a></p>'
    + '</td></tr></table></td></tr></table></body></html>';
}

function emailText_(s) {
  const lines = [s.title, '', s.intro, ''];
  s.rows.filter((r) => r[1]).forEach((r) => lines.push(r[0] + ': ' + r[1]));
  if (s.message) lines.push('', (s.messageLabel || 'Message') + ':', s.message);
  lines.push('', '--', s.footer, 'CAID LLC, Atlanta, Georgia - ' + CONFIG.SITE_URL);
  return lines.join('\n');
}

// ---------------------------------------------------------------- helpers

function req_(v, message, max) {
  const s = String(v == null ? '' : v).trim();
  if (!s) throw new UserError_(message);
  return s.slice(0, max);
}

function opt_(v, max) {
  return String(v == null ? '' : v).trim().slice(0, max);
}

function isEmail_(s) {
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(s);
}

/** Stops visitor text that starts with = + - @ from running as a formula in the sheet. */
function safeCell_(s) {
  return /^[=+\-@]/.test(s) ? "'" + s : s;
}

function when_(d) {
  return Utilities.formatDate(d, CONFIG.TIME_ZONE, "EEE, MMM d, yyyy 'at' h:mm a z");
}

function mailto_(to, subject) {
  return 'mailto:' + to + '?subject=' + encodeURIComponent(subject);
}

function esc_(s) {
  return String(s == null ? '' : s)
    .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&#39;');
}

function multiline_(s) {
  return esc_(s).replace(/\r?\n/g, '<br>');
}
