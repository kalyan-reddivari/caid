// POST /api/mail/contact: the contact form, "Send a project brief" and "Request my call". First saves the
// request to the database (the Notifications tab on /admin), then emails a CAID-styled message to
// CONTACT_TO (info@caid-us.com) with the visitor as Reply-To.
import { saveRow, setEmailStatus } from '../_lib/db.js';
import { endpoint, isEmail, mailto, notify, opt, req, settings, SITE_URL, UserError, when } from '../_lib/mail.js';

export default endpoint(async (b) => {
  if (b.website) return {}; // hidden field that only bots fill in
  const name = req(b.name, 'Enter your name.', 200);
  const email = req(b.email, 'Enter your email address.', 200);
  if (!isEmail(email)) throw new UserError('Enter a valid email address.');
  const company = opt(b.company, 200);
  const interest = opt(b.interest, 100);
  const message = req(b.message, 'Tell us a little about what you need.', 4000, true);
  const at = company ? ` (${company})` : '';
  const first = name.split(' ')[0];

  const rows = [['Name', name], ['Email', email, `mailto:${email}`], ['Company', company]];
  let spec;
  let kind;
  let details = [];
  let body = message;
  if (/^discovery call$/i.test(interest)) {
    kind = 'Call request';
    spec = {
      subject: `Call request from ${name}${at}`, badge: 'Call request', tone: 'amber',
      title: `${name} would like a call`,
      intro: 'Requested through "Request my call" on the website. Reply with a few times that suit you. We promised an answer within one business day.',
      rows, messageLabel: 'What they want to talk about', message,
    };
  } else if (/^new project brief$/i.test(interest)) {
    kind = 'Project brief';
    const brief = parseBrief(message);
    details = brief.fields;
    body = brief.body;
    spec = {
      subject: `New project brief from ${name}${at}`, badge: 'Project brief', tone: 'teal',
      title: `New project brief from ${name}`,
      intro: 'Sent through the project brief form on the website. Budget, timeline and systems are below.',
      rows: rows.concat(brief.fields), messageLabel: brief.label || 'Goals', message: brief.body,
    };
  } else {
    kind = 'Message';
    spec = {
      subject: `Website inquiry${interest ? `: ${interest}` : ''} from ${name}${at}`, badge: 'Website inquiry', tone: 'ink',
      title: `New message from ${name}`, intro: 'Sent through the contact form on the website.',
      rows: rows.concat([['Interested in', interest]]), messageLabel: 'Message', message,
    };
  }
  // 1. Save to the database first.
  const savedId = await saveRow('submit_inquiry', {
    p: { kind, name, email, company, interest, message: body, details },
  });

  // 2. Then email it.
  spec.rows.push(['Received', when()]);
  spec.rows.push(['Admin page', savedId ? 'See all notifications' : '', `${SITE_URL}/admin?tab=notifications`]);
  if (!savedId) spec.intro += ' Note: this could not be saved to the admin page, so keep this email.';
  spec.ctaLabel = `Reply to ${first}`;
  spec.ctaHref = mailto(email, `Re: ${spec.subject}`);
  spec.footer = `Replying to this email goes straight to ${name}.`;

  const status = await notify({ savedId, email: { to: settings().contactTo, replyTo: { name, address: email }, spec } });
  await setEmailStatus('inquiry', savedId, status);
  return { message: 'Message received' };
});

/** Splits the brief's "Label: value" header lines from the free-text goals below them. */
function parseBrief(message) {
  const lines = message.split('\n');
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
  return { fields, label, body: lines.slice(i).join('\n').trim() };
}
