/**
 * CAID website: form emails, running as a Google Apps Script web app.
 *
 *   - emails job applications, resume attached, to careers@caid-us.com (the job postings themselves are
 *     in Supabase: see supabase/README.md in the website code);
 *   - emails the contact form, "Send a project brief" and "Request my call" to info@caid-us.com.
 *
 * It needs no Google Sheet. If you do create it from a sheet (Extensions > Apps Script), it also logs
 * each application and message on that sheet's "Applications" and "Inquiries" tabs.
 *
 * Setup steps are in README.md next to this file.
 */

const CONFIG = {
  INFO_TO: 'info@caid-us.com',
  CAREERS_TO: 'careers@caid-us.com',
  FROM_NAME: 'CAID Website',
  SITE_URL: 'https://caid-us.com',
  TIME_ZONE: 'America/New_York',
  APPLICATIONS_SHEET: 'Applications',
  INQUIRIES_SHEET: 'Inquiries',
  // Resumes are also saved in this Google Drive folder, linked from the email.
  SAVE_RESUMES_TO_DRIVE: true,
  RESUME_FOLDER: 'CAID Website - Resumes',
  MAX_RESUME_MB: 10,
};

// ---------------------------------------------------------------- web app entry points

/** Opening the Web app URL in a browser shows this, which confirms the deployment works. */
function doGet() {
  return handle_(() => ({ service: 'CAID website forms' }));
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
  }
  return ContentService.createTextOutput(JSON.stringify(out)).setMimeType(ContentService.MimeType.JSON);
}

/** An error whose message is safe to show on the website. */
function UserError_(message) { this.message = message; }

// ---------------------------------------------------------------- one-time setup

/**
 * Run once from the editor. It asks Google for permission to send email and use Drive, and, when the
 * script belongs to a sheet, adds the Applications and Inquiries tabs.
 */
function setup() {
  const ss = SpreadsheetApp.getActive();
  if (ss) {
    ensureSheet_(ss, CONFIG.APPLICATIONS_SHEET, ['Applied', 'Job ID', 'Role', 'Name', 'Email', 'Phone', 'LinkedIn / portfolio', 'Why this role', 'Resume']);
    ensureSheet_(ss, CONFIG.INQUIRIES_SHEET, ['Received', 'Type', 'Name', 'Email', 'Company', 'Interest', 'Message']);
  }
  if (CONFIG.SAVE_RESUMES_TO_DRIVE) resumeFolder_();
  console.log('Setup done. Emails go to ' + CONFIG.CAREERS_TO + ' and ' + CONFIG.INFO_TO
    + '. Remaining today: ' + MailApp.getRemainingDailyQuota() + ' emails.'
    + (ss ? ' Applications and messages are also logged on this sheet.' : ''));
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

/** Adds a row to a tab of the sheet this script belongs to. Does nothing for a script without a sheet. */
function logRow_(name, row) {
  try {
    const ss = SpreadsheetApp.getActive();
    const sheet = ss && ss.getSheetByName(name);
    if (sheet) sheet.appendRow(row);
  } catch (err) {
    console.error('Could not log to ' + name + ': ' + err);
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

  // The role, as shown on the Careers page (the postings are in Supabase).
  const j = b.job || {};
  const job = {
    id: opt_(j.id, 40), title: opt_(j.title, 200), department: opt_(j.department, 200),
    location: opt_(j.location, 200), workMode: opt_(j.workMode, 200), employmentType: opt_(j.employmentType, 200),
  };
  if (!job.title) throw new UserError_('Pick the role you are applying for.');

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
      const file = resumeFolder_().createFile(resume.copyBlob().setName((job.id || job.title) + ' - ' + fullName + ' - ' + fileName));
      resumeLink = file.getUrl();
    } catch (err) {
      console.error('Could not save resume to Drive: ' + err);
    }
  }

  const now = new Date();
  logRow_(CONFIG.APPLICATIONS_SHEET, [now, safeCell_(job.id), safeCell_(job.title), safeCell_(fullName), email, safeCell_(phone), safeCell_(profileUrl), safeCell_(coverLetter), resumeLink || fileName]);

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
    footer: 'Replying to this email goes straight to the candidate.',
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
  spec.footer = 'Replying to this email goes straight to ' + name + '.';

  logRow_(CONFIG.INQUIRIES_SHEET, [now, type, safeCell_(name), email, safeCell_(company), safeCell_(interest), safeCell_(message)]);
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
