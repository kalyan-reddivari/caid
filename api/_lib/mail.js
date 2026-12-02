// Shared code for the website's email functions (api/mail/*.js): reading requests, the CAID email
// template, and sending through the Namecheap Private Email mailbox over SMTP.
//
// Settings come from environment variables (Vercel > Project > Settings > Environment Variables, or
// .env for `npm run dev`). Never commit the password.
//   SMTP_USER     mailbox that sends, e.g. info@caid-us.com          (required)
//   SMTP_PASS     that mailbox's password                            (required)
//   SMTP_HOST     default mail.privateemail.com (Namecheap Private Email)
//   SMTP_PORT     default 465 (SSL). 587 uses STARTTLS.
//   CONTACT_TO    where contact, brief and call requests go, default info@caid-us.com
//   CAREERS_TO    where job applications go, default careers@caid-us.com
import nodemailer from 'nodemailer';

export const SITE_URL = 'https://www.caid-us.com';
const TIME_ZONE = 'America/New_York';
const FROM_NAME = 'CAID Website';

/** An error whose message is safe to show on the website. */
export class UserError extends Error {
  constructor(message, status = 400) {
    super(message);
    this.status = status;
  }
}

export const settings = () => ({
  host: process.env.SMTP_HOST || 'mail.privateemail.com',
  port: Number(process.env.SMTP_PORT || 465),
  user: process.env.SMTP_USER || '',
  pass: process.env.SMTP_PASS || '',
  contactTo: process.env.CONTACT_TO || 'info@caid-us.com',
  careersTo: process.env.CAREERS_TO || 'careers@caid-us.com',
});

// ---------------------------------------------------------------- requests

/**
 * Wraps a handler for both Vercel and the local dev server: only POST, JSON in, JSON out, and errors
 * turned into { ok: false, error } with a sentence the website can show.
 */
export function endpoint(fn, { maxBytes = 100_000 } = {}) {
  return async (req, res) => {
    const reply = (status, body) => {
      res.statusCode = status;
      res.setHeader('Content-Type', 'application/json; charset=utf-8');
      res.setHeader('Cache-Control', 'no-store');
      res.end(JSON.stringify(body));
    };
    if (req.method !== 'POST') return reply(405, { ok: false, error: 'Use POST.' });
    try {
      const body = await readJson(req, maxBytes);
      const out = await fn(body);
      return reply(200, { ok: true, ...out });
    } catch (err) {
      if (err instanceof UserError) return reply(err.status, { ok: false, error: err.message, ...(err.status === 503 ? { code: 'not_configured' } : {}) });
      console.error(err);
      return reply(500, { ok: false, error: 'Something went wrong on our side. Please try again in a minute.' });
    }
  };
}

async function readJson(req, maxBytes) {
  // Vercel has usually parsed the JSON body already.
  if (req.body && typeof req.body === 'object' && !Buffer.isBuffer(req.body)) return req.body;
  let raw = typeof req.body === 'string' ? req.body : '';
  if (!raw) {
    const chunks = [];
    let size = 0;
    for await (const chunk of req) {
      size += chunk.length;
      if (size > maxBytes) throw new UserError('That was too large to send.', 413);
      chunks.push(chunk);
    }
    raw = Buffer.concat(chunks).toString('utf8');
  }
  try {
    return JSON.parse(raw || '{}');
  } catch {
    throw new UserError('The request could not be read.');
  }
}

/** Required text: trimmed, cut to `max`, one line unless `multiline`. */
export function req(v, message, max, multiline = false) {
  const s = opt(v, max, multiline);
  if (!s) throw new UserError(message);
  return s;
}

export function opt(v, max, multiline = false) {
  let s = String(v == null ? '' : v).replace(/\r\n?/g, '\n').trim();
  if (!multiline) s = s.replace(/\s+/g, ' ');
  return s.slice(0, max);
}

export const isEmail = (s) => /^[^\s@<>()",;]+@[^\s@<>()",;]+\.[^\s@<>()",;]+$/.test(s);

// ---------------------------------------------------------------- sending

let transport;

export const mailConfigured = () => !!(settings().user && settings().pass);

/**
 * The end of every form request: the submission was saved first (`savedId`, or null if saving failed),
 * now send the email and report. Returns the email status to record: 'sent', 'failed' or 'off'.
 * Throws when the submission was neither saved nor emailed, so the visitor knows it did not arrive.
 */
export async function notify({ savedId, email }) {
  let status = 'off';
  if (mailConfigured()) {
    try {
      await send(email);
      status = 'sent';
    } catch (err) {
      console.error('Email failed:', err.message || err);
      status = 'failed';
    }
  } else {
    console.error('Email is not set up: SMTP_USER and SMTP_PASS are missing.');
  }
  if (!savedId && status !== 'sent') {
    if (status === 'off') throw new UserError('Email is not set up on the server yet.', 503);
    throw new UserError("We couldn't send that just now. Please try again in a minute.", 502);
  }
  return status;
}

/** Sends one CAID-styled email. `spec` describes its content (see emailHtml). */
export async function send({ to, replyTo, spec, attachments = [] }) {
  const s = settings();
  if (!s.user || !s.pass) throw new Error('SMTP_USER and SMTP_PASS are not set.');
  transport ||= nodemailer.createTransport({
    host: s.host,
    port: s.port,
    secure: s.port === 465,
    auth: { user: s.user, pass: s.pass },
  });
  const preheader = `${spec.title}. ${String(spec.message || '').replace(/\s+/g, ' ').slice(0, 120)}`;
  await transport.sendMail({
    from: { name: FROM_NAME, address: s.user },
    to,
    replyTo,
    subject: spec.subject,
    html: emailHtml(spec, preheader),
    text: emailText(spec),
    attachments,
  });
}

// ---------------------------------------------------------------- the CAID email template

export function emailHtml(s, preheader) {
  const badge = { amber: ['#f0a93b', '#14213d'], ink: ['#ffffff', '#14213d'] }[s.tone] || ['#0e7c73', '#ffffff'];
  const host = SITE_URL.replace(/^https?:\/\//, '').replace(/\/.*$/, '');
  const rows = s.rows.filter((r) => r[1]);
  const label = 'font-size:12px;font-weight:700;letter-spacing:.03em;text-transform:uppercase;color:#5f6879;';
  const details = rows.length
    ? '<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="border:1px solid #d5dbd3;border-radius:10px;border-collapse:separate;margin:0 0 22px;">'
      + rows.map((r, i) => {
        const border = i === rows.length - 1 ? '' : 'border-bottom:1px solid #e6eae4;';
        const bg = i % 2 ? '#f8faf7' : '#ffffff';
        const value = r[2] ? `<a href="${esc(r[2])}" style="color:#0a5b55;font-weight:600;text-decoration:none;">${esc(r[1])}</a>` : multiline(r[1]);
        return `<tr><td valign="top" style="${border}background:${bg};padding:10px 14px;width:34%;${label}">${esc(r[0])}</td>`
          + `<td valign="top" style="${border}background:${bg};padding:10px 14px;font-size:15px;line-height:1.45;color:#14213d;">${value}</td></tr>`;
      }).join('') + '</table>'
    : '';
  const message = s.message
    ? `<p style="margin:0 0 8px;${label}">${esc(s.messageLabel || 'Message')}</p>`
      + '<div style="margin:0 0 24px;padding:16px 18px;background:#e1efec;border-left:4px solid #0e7c73;border-radius:0 10px 10px 0;font-size:15px;line-height:1.6;color:#14213d;">'
      + multiline(s.message) + '</div>'
    : '';
  const cta = s.ctaLabel
    ? '<table role="presentation" cellpadding="0" cellspacing="0" border="0" style="margin:0 0 12px;"><tr><td style="background:#0e7c73;border-radius:8px;">'
      + `<a href="${esc(s.ctaHref)}" style="display:inline-block;padding:12px 22px;font-size:15px;font-weight:700;color:#ffffff;text-decoration:none;border-radius:8px;">${esc(s.ctaLabel)}</a></td></tr></table>`
    : '';

  return `<!DOCTYPE html><html lang="en"><head><meta charset="UTF-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>${esc(s.subject)}</title></head>`
    + '<body style="margin:0;padding:0;background:#f2f4f1;">'
    + `<div style="display:none;max-height:0;overflow:hidden;opacity:0;color:#f2f4f1;">${esc(preheader)}</div>`
    + '<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="background:#f2f4f1;"><tr><td align="center" style="padding:32px 12px;">'
    + '<table role="presentation" width="600" cellpadding="0" cellspacing="0" border="0" style="width:100%;max-width:600px;font-family:\'Segoe UI\',Helvetica,Arial,sans-serif;color:#14213d;">'
    + '<tr><td style="background:#14213d;border-radius:14px 14px 0 0;padding:22px 28px;"><table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0"><tr>'
    + '<td style="font-size:24px;font-weight:800;letter-spacing:.04em;color:#ffffff;">CA<span style="color:#f0a93b;">I</span>D'
    + '<div style="font-size:11px;font-weight:600;letter-spacing:.08em;color:#aab4c8;text-transform:uppercase;margin-top:2px;">Custom Application and Integration Development</div></td>'
    + `<td align="right" valign="middle"><span style="display:inline-block;background:${badge[0]};color:${badge[1]};font-size:12px;font-weight:700;letter-spacing:.04em;text-transform:uppercase;padding:6px 12px;border-radius:999px;">${esc(s.badge)}</span></td>`
    + '</tr></table></td></tr>'
    + '<tr><td style="height:4px;background:#0e7c73;line-height:4px;font-size:0;">&nbsp;</td></tr>'
    + '<tr><td style="background:#ffffff;padding:30px 28px 8px;border-left:1px solid #d5dbd3;border-right:1px solid #d5dbd3;">'
    + `<h1 style="margin:0 0 8px;font-size:22px;line-height:1.3;font-weight:800;color:#14213d;">${esc(s.title)}</h1>`
    + `<p style="margin:0 0 22px;font-size:15px;line-height:1.55;color:#4a5670;">${esc(s.intro)}</p>`
    + details + message + cta
    + '</td></tr>'
    + '<tr><td style="background:#ffffff;padding:8px 28px 26px;border:1px solid #d5dbd3;border-top:0;border-radius:0 0 14px 14px;">'
    + `<p style="margin:18px 0 0;padding-top:16px;border-top:1px solid #e6eae4;font-size:12px;line-height:1.6;color:#5f6879;">${esc(s.footer)}`
    + `<br>CAID LLC &middot; Atlanta, Georgia &middot; <a href="${esc(SITE_URL)}" style="color:#0a5b55;text-decoration:none;">${esc(host)}</a></p>`
    + '</td></tr></table></td></tr></table></body></html>';
}

export function emailText(s) {
  const lines = [s.title, '', s.intro, ''];
  s.rows.filter((r) => r[1]).forEach((r) => lines.push(`${r[0]}: ${r[1]}`));
  if (s.message) lines.push('', `${s.messageLabel || 'Message'}:`, s.message);
  lines.push('', '--', s.footer, `CAID LLC, Atlanta, Georgia - ${SITE_URL}`);
  return lines.join('\n');
}

/** e.g. "Tue, Dec 2, 2026 at 3:05 PM EST" in Atlanta time. */
export function when(d = new Date()) {
  const p = Object.fromEntries(new Intl.DateTimeFormat('en-US', {
    timeZone: TIME_ZONE, weekday: 'short', month: 'short', day: 'numeric', year: 'numeric',
    hour: 'numeric', minute: '2-digit', hour12: true, timeZoneName: 'short',
  }).formatToParts(d).map((x) => [x.type, x.value]));
  return `${p.weekday}, ${p.month} ${p.day}, ${p.year} at ${p.hour}:${p.minute} ${p.dayPeriod} ${p.timeZoneName}`;
}

export const mailto = (to, subject) => `mailto:${to}?subject=${encodeURIComponent(subject)}`;

export function esc(s) {
  return String(s == null ? '' : s)
    .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&#39;');
}

const multiline = (s) => esc(s).replace(/\r?\n/g, '<br>');
