import { useState } from 'react';
import { Link } from 'react-router-dom';
import { sendApplication, sheetErrorMessage } from '../../api/sheet.js';
import SITE from '../../site.config.js';
import { track } from '../../utils/track.js';
import { date, label } from '../../utils/format.js';

// The standard job-posting layout used on the Careers page and the admin preview. Postings live on the
// Jobs tab of the CAID Website Google Sheet and are added from /admin.

// One item per line; bullets typed by hand ("- ", "* ", "• ") are dropped.
const lines = (text) => (text || '').split('\n').map((l) => l.replace(/^\s*(?:[-*•·–]\s+|•)/, '').trim()).filter(Boolean);

/** Short facts about a role, shown on the card and at the top of the posting. */
export function JobFacts({ job }) {
  const facts = [
    job.location,
    job.workMode,
    job.employmentType && label(job.employmentType),
    job.experience,
  ].filter(Boolean);
  return (
    <ul className="job-facts">
      {facts.map((f) => <li key={f}>{f}</li>)}
      {job.salaryRange && <li className="job-salary">{job.salaryRange}</li>}
    </ul>
  );
}

export function JobCard({ job, onView, onApply }) {
  return (
    <article className="job-card">
      <div className="job-card-main">
        {job.department && <span className="job-dept">{job.department}</span>}
        <h3><button type="button" className="link-btn" onClick={onView}>{job.title}</button></h3>
        <JobFacts job={job} />
        {job.description && <p className="job-teaser">{job.description}</p>}
      </div>
      <div className="job-card-side">
        <span className="small muted">Posted {date(job.postedDate)}</span>
        <div className="job-card-actions">
          <button type="button" className="btn btn-ghost" onClick={onView}>View role</button>
          <button type="button" className="btn btn-primary" onClick={onApply}>Apply</button>
        </div>
      </div>
    </article>
  );
}

const SECTIONS = [
  ['responsibilities', 'What you will do'],
  ['requirements', 'What you bring'],
  ['niceToHave', 'Nice to have'],
  ['benefits', 'What we offer'],
];

/** The full posting: about the role, responsibilities, requirements, nice to have and benefits. */
export function JobDetails({ job }) {
  return (
    <div className="job-details">
      {job.department && <span className="job-dept">{job.department}</span>}
      <JobFacts job={job} />
      {job.description && (
        <section>
          <h3>About the role</h3>
          {lines(job.description).map((p) => <p key={p}>{p}</p>)}
        </section>
      )}
      {SECTIONS.map(([key, title]) => lines(job[key]).length > 0 && (
        <section key={key}>
          <h3>{title}</h3>
          <ul>{lines(job[key]).map((item) => <li key={item}>{item}</li>)}</ul>
        </section>
      ))}
      <section className="job-how">
        <h3>How to apply</h3>
        <p>
          Send your resume with the form. Our team reads every application and replies within five working days.
          Questions? Email <a href={`mailto:${SITE.careersEmail}`}>{SITE.careersEmail}</a>.
        </p>
        <p className="small muted">
          CAID is an equal opportunity employer. We welcome applicants of every background.
          {` Job ID: ${job.id}.`} Posted {date(job.postedDate)}.
        </p>
      </section>
    </div>
  );
}

const RESUME_TYPES = ['.pdf', '.doc', '.docx'];
const MAX_MB = 10;
const EMPTY = { fullName: '', email: '', phone: '', profileUrl: '', coverLetter: '' };

/**
 * Application form. Sends the details and the resume to the CAID Website sheet script, which emails
 * everything, resume attached, to the careers inbox.
 */
export function ApplyForm({ job, formId, onSending, onDone }) {
  const [form, setForm] = useState(EMPTY);
  const [resume, setResume] = useState(null);
  const [error, setError] = useState('');
  const set = (k) => (e) => setForm({ ...form, [k]: e.target.value });

  const pickResume = (e) => {
    const file = e.target.files?.[0] || null;
    setError('');
    if (file) {
      const ext = file.name.slice(file.name.lastIndexOf('.')).toLowerCase();
      if (!RESUME_TYPES.includes(ext)) {
        setError('Your resume must be a PDF or Word file (.pdf, .doc or .docx).');
        e.target.value = '';
        setResume(null);
        return;
      }
      if (file.size > MAX_MB * 1024 * 1024) {
        setError(`Your resume must be ${MAX_MB} MB or smaller.`);
        e.target.value = '';
        setResume(null);
        return;
      }
    }
    setResume(file);
  };

  const submit = async (e) => {
    e.preventDefault();
    if (!resume) {
      setError('Please attach your resume (PDF or Word).');
      return;
    }
    setError('');
    onSending(true);
    const fields = Object.fromEntries(Object.entries(form).map(([k, v]) => [k, v.trim()]));
    try {
      await sendApplication(job.id, fields, resume);
      track('form_submit', { form: 'job-application', job: job.title });
      onDone(form.fullName);
    } catch (err) {
      setError(sheetErrorMessage(err, `email your resume to ${SITE.careersEmail}`));
    } finally {
      onSending(false);
    }
  };

  return (
    <form id={formId} className="form-grid" onSubmit={submit} noValidate={false}>
      {error && <div className="alert alert-error full" role="alert">{error}</div>}
      <label className="field"><span>Full name *</span><input required maxLength={200} autoComplete="name" value={form.fullName} onChange={set('fullName')} /></label>
      <label className="field"><span>Email *</span><input type="email" required maxLength={200} autoComplete="email" value={form.email} onChange={set('email')} /></label>
      <label className="field"><span>Phone</span><input type="tel" maxLength={50} autoComplete="tel" value={form.phone} onChange={set('phone')} /></label>
      <label className="field"><span>LinkedIn or portfolio</span><input type="url" maxLength={500} autoComplete="url" placeholder="https://" value={form.profileUrl} onChange={set('profileUrl')} /></label>
      <label className="field full resume-field">
        <span>Resume * <span className="hint">PDF or Word, up to {MAX_MB} MB</span></span>
        <input type="file" required accept={RESUME_TYPES.join(',')} onChange={pickResume} />
        {resume && <span className="small muted">Attached: {resume.name}</span>}
      </label>
      <label className="field full"><span>Why this role?</span>
        <textarea maxLength={4000} value={form.coverLetter} onChange={set('coverLetter')}
          placeholder="A few lines on what draws you to this role and what you would bring." />
      </label>
      <p className="full small muted">We use your details only to consider you for roles at CAID. <Link to="/privacy">Privacy policy</Link></p>
    </form>
  );
}
