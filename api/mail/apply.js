// POST /api/mail/apply: a job application from the Careers page. First saves it, resume included, to the
// database (the Applicants tab on /admin), then emails it to CAREERS_TO (careers@caid-us.com) with the
// resume attached and the candidate as Reply-To.
//
// Vercel accepts request bodies up to 4.5 MB, and the resume travels as base64 (a third larger), so
// resumes are limited to 3 MB. The Careers page checks the same limit before sending.
import { saveRow, setEmailStatus } from '../_lib/db.js';
import { endpoint, isEmail, mailto, notify, opt, req, settings, SITE_URL, UserError, when } from '../_lib/mail.js';

export const MAX_RESUME_MB = 3;
const TYPES = {
  pdf: 'application/pdf',
  doc: 'application/msword',
  docx: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
};

export default endpoint(async (b) => {
  if (b.website) return {}; // hidden field that only bots fill in
  const fullName = req(b.fullName, 'Enter your full name.', 200);
  const email = req(b.email, 'Enter your email address.', 200);
  if (!isEmail(email)) throw new UserError('Enter a valid email address.');
  const phone = opt(b.phone, 50);
  const profileUrl = opt(b.profileUrl, 500);
  const coverLetter = opt(b.coverLetter, 4000, true);

  // The role, as shown on the Careers page (the postings are in Supabase).
  const j = b.job || {};
  const job = {
    id: opt(j.id, 40), title: opt(j.title, 200), department: opt(j.department, 200),
    location: opt(j.location, 200), workMode: opt(j.workMode, 200), employmentType: opt(j.employmentType, 200),
  };
  if (!job.title) throw new UserError('Pick the role you are applying for.');

  const r = b.resume || {};
  if (!r.data || !r.name) throw new UserError('Please attach your resume (PDF or Word).');
  const ext = String(r.name).split('.').pop().toLowerCase();
  if (!TYPES[ext]) throw new UserError('Your resume must be a PDF or Word file (.pdf, .doc or .docx).');
  const content = Buffer.from(String(r.data), 'base64');
  if (!content.length) throw new UserError('Your resume file is empty. Please attach it again.');
  if (content.length > MAX_RESUME_MB * 1024 * 1024) throw new UserError(`Your resume must be ${MAX_RESUME_MB} MB or smaller.`);
  const fileName = String(r.name).replace(/[\\/:*?"<>|\r\n]/g, '_').slice(0, 150);

  // 1. Save to the database first.
  const savedId = await saveRow('submit_application', {
    p: {
      jobId: job.id, jobTitle: job.title, fullName, email, phone, profileUrl, coverLetter,
      resumeName: fileName, resumeType: TYPES[ext],
    },
    p_resume_base64: content.toString('base64'),
  });

  // 2. Then email it.
  const first = fullName.split(' ')[0];
  const facts = [job.department, job.location, job.workMode, job.employmentType].filter(Boolean).join(' · ');
  const spec = {
    subject: `Job application: ${job.title} - ${fullName}`,
    badge: 'Job application', tone: 'teal',
    title: `${fullName} applied for ${job.title}`,
    intro: `${facts ? `${facts}. ` : ''}The resume is attached to this email.`
      + (savedId ? '' : ' Note: this application could not be saved to the admin page, so keep this email.'),
    rows: [
      ['Candidate', fullName],
      ['Email', email, `mailto:${email}`],
      ['Phone', phone, phone ? `tel:${phone.replace(/[^+0-9]/g, '')}` : ''],
      ['LinkedIn / portfolio', profileUrl, /^https?:\/\//i.test(profileUrl) ? profileUrl : ''],
      ['Role', job.title],
      ['Job ID', job.id],
      ['Resume', `${fileName} (attached)`],
      ['Applied', when()],
      ['Admin page', savedId ? 'See all applicants' : '', `${SITE_URL}/admin?tab=applicants`],
    ],
    messageLabel: 'Why this role', message: coverLetter,
    ctaLabel: `Reply to ${first}`, ctaHref: mailto(email, `Your application for ${job.title} at CAID`),
    footer: 'Replying to this email goes straight to the candidate.',
  };

  const status = await notify({
    savedId,
    email: {
      to: settings().careersTo,
      replyTo: { name: fullName, address: email },
      spec,
      attachments: [{ filename: fileName, content, contentType: TYPES[ext] }],
    },
  });
  await setEmailStatus('application', savedId, status);
  return { message: `Application received for ${job.title}` };
}, { maxBytes: 4_500_000 });
