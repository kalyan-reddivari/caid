import { useCallback, useEffect, useMemo, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import Modal from '../../components/Modal.jsx';
import Wordmark from '../../components/Wordmark.jsx';
import { JobDetails } from '../../components/careers/JobPosting.jsx';
import {
  adminApplications, adminClient, adminInquiries, adminJobs, adminLogin, adminLogout, adminMe,
  APPLICANT_STATUSES, deleteApplication, deleteInquiry, deleteJob, fetchResume, JobsError, jobsConnected,
  saveJob, setApplicationStatus, setInquiryStatus,
} from '../../api/jobs.js';
import SITE from '../../site.config.js';
import { bytes, date } from '../../utils/format.js';

// The admin page at /admin. Admins log in with a username and password that the database checks
// (public.admin_login in supabase/schema.sql); the session token it returns goes with every request, and
// row-level security only lets valid sessions see or change jobs, applicants and notifications. Hiding
// things on this page is only a convenience: the database is what enforces access.

const SESSION_KEY = 'caid-admin-session';
const TABS = [['jobs', 'Jobs'], ['applicants', 'Applicants'], ['notifications', 'Notifications']];
const WORK_MODES = ['On-site', 'Hybrid', 'Remote'];
const EMPLOYMENT_TYPES = ['Full time', 'Part time', 'Contract', 'Internship'];
const today = () => new Date().toLocaleDateString('en-CA'); // yyyy-mm-dd in local time
const EMPTY_JOB = {
  id: '', title: '', department: '', location: 'Atlanta, GA', workMode: 'Hybrid', employmentType: 'Full time',
  experience: '', salaryRange: '', description: '', responsibilities: '', requirements: '', niceToHave: '', benefits: '',
  status: 'Open', postedDate: '',
};
const stamp = (ts) => (ts ? new Date(ts).toLocaleString('en-US', { dateStyle: 'medium', timeStyle: 'short' }) : '—');
const message = (err) => (err instanceof JobsError ? err.message : 'Something went wrong. Please try again.');
const EMAIL_NOTE = { sent: 'Emailed', failed: 'Email failed', off: 'Email not set up', pending: 'Email pending' };

// The session lives in this browser tab only (sessionStorage), so closing the tab logs out.
function readSession() {
  try { return JSON.parse(sessionStorage.getItem(SESSION_KEY) || 'null'); } catch { return null; }
}
function writeSession(s) {
  try { if (s) sessionStorage.setItem(SESSION_KEY, JSON.stringify(s)); else sessionStorage.removeItem(SESSION_KEY); } catch { /* private mode */ }
}

function useAdminMeta() {
  useEffect(() => {
    const prevTitle = document.title;
    document.title = 'Admin | CAID';
    const robots = document.createElement('meta');
    robots.name = 'robots';
    robots.content = 'noindex, nofollow';
    document.head.appendChild(robots);
    return () => { document.title = prevTitle; robots.remove(); };
  }, []);
}

export default function AdminPage() {
  useAdminMeta();
  const [session, setSession] = useState(readSession);
  const [checked, setChecked] = useState(false);
  const [notice, setNotice] = useState('');
  const db = useMemo(() => (session ? adminClient(session.token) : null), [session]);

  const end = useCallback((note = '') => {
    writeSession(null);
    setSession(null);
    setNotice(note);
  }, []);

  // A saved session may have expired since the page was last open.
  useEffect(() => {
    if (!db) { setChecked(true); return; }
    let live = true;
    adminMe(db)
      .then((me) => { if (live && !me) end('Your session has ended. Please log in again.'); })
      .catch(() => {})
      .finally(() => live && setChecked(true));
    return () => { live = false; };
  }, [db, end]);

  /** After a failed request: if the session has ended, go back to the login form. Returns true if so. */
  const sessionEnded = useCallback(async (err) => {
    if (!(err instanceof JobsError) || !['not_admin', 'maybe_expired'].includes(err.code) || !db) return false;
    const me = await adminMe(db).catch(() => null);
    if (me) return false;
    end('Your session has ended. Please log in again.');
    return true;
  }, [db, end]);

  const logIn = (s) => { writeSession(s); setNotice(''); setChecked(true); setSession(s); };
  const logOut = async () => {
    if (db) await adminLogout(db).catch(() => {});
    end('You have logged out.');
  };

  let body;
  if (!jobsConnected()) body = <NotConnected />;
  else if (!checked) body = <p className="muted admin-narrow" role="status">Checking your session…</p>;
  else if (!session) body = <LoginForm notice={notice} onLoggedIn={logIn} />;
  else body = <Dashboard db={db} sessionEnded={sessionEnded} />;

  return (
    <div className="admin-shell">
      <header className="admin-top">
        <div className="wrap">
          <Wordmark />
          <span className="admin-badge">Admin</span>
          <nav>
            <Link to="/careers">View Careers page</Link>
            {session && checked && (
              <>
                <span className="admin-user small muted" title={session.username}>{session.displayName || session.username}</span>
                <button type="button" className="link-btn" onClick={logOut}>Log out</button>
              </>
            )}
          </nav>
        </div>
      </header>
      <main className="wrap admin-main">{body}</main>
    </div>
  );
}

function NotConnected() {
  return (
    <div className="panel admin-narrow">
      <h1>Connect Supabase first</h1>
      <p className="muted">
        The website has no database to keep jobs in. Set <code>supabase</code> in <code>src/site.config.js</code>{' '}
        (or <code>VITE_SUPABASE_URL</code> and <code>VITE_SUPABASE_PUBLISHABLE_KEY</code>) and follow{' '}
        <code>supabase/README.md</code>.
      </p>
    </div>
  );
}

function LoginForm({ notice, onLoggedIn }) {
  const [form, setForm] = useState({ username: '', password: '' });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const set = (k) => (e) => setForm({ ...form, [k]: e.target.value });

  const submit = async (e) => {
    e.preventDefault();
    if (!form.username.trim() || !form.password) { setError('Enter your username and password.'); return; }
    setBusy(true);
    setError('');
    try {
      const s = await adminLogin(form.username, form.password);
      onLoggedIn({ token: s.token, username: s.username, displayName: s.displayName || '' });
    } catch (err) {
      setError(message(err));
      setBusy(false);
    }
  };

  return (
    <form className="panel admin-narrow admin-login" onSubmit={submit} noValidate>
      <h1>Log in</h1>
      <p className="muted small">Manage jobs, applicants and requests from the website.</p>
      {notice && !error && <div className="alert alert-ok" role="status">{notice}</div>}
      {error && <div className="alert alert-error" role="alert">{error}</div>}
      <label className="field"><span>Username</span>
        <input autoComplete="username" autoCapitalize="none" spellCheck={false} value={form.username} onChange={set('username')} autoFocus />
      </label>
      <label className="field"><span>Password</span>
        <input type="password" autoComplete="current-password" value={form.password} onChange={set('password')} />
      </label>
      <button type="submit" className="btn btn-primary" disabled={busy} style={{ marginTop: '.5rem', justifySelf: 'start' }}>
        {busy ? 'Logging in…' : 'Log in'}
      </button>
    </form>
  );
}

// ================================================================ dashboard

function Dashboard({ db, sessionEnded }) {
  const [params, setParams] = useSearchParams();
  const tab = TABS.some(([k]) => k === params.get('tab')) ? params.get('tab') : 'jobs';
  const roleFilter = params.get('role') || '';
  const [data, setData] = useState(null); // { jobs, applications, inquiries }
  const [error, setError] = useState('');

  const load = useCallback(async () => {
    setError('');
    try {
      const [jobs, applications, inquiries] = await Promise.all([adminJobs(db), adminApplications(db), adminInquiries(db)]);
      setData({ jobs, applications, inquiries });
    } catch (err) {
      if (!(await sessionEnded(err))) setError(message(err));
    }
  }, [db, sessionEnded]);

  useEffect(() => { load(); }, [load]);

  /**
   * Runs an admin action; reports a failure (or an ended session) on the page, or through `showError`
   * when the action came from a dialog. Returns true on success.
   */
  const run = useCallback(async (fn, showError = setError) => {
    try {
      showError('');
      await fn();
      return true;
    } catch (err) {
      if (!(await sessionEnded(err))) showError(message(err));
      return false;
    }
  }, [sessionEnded]);

  const go = (next, role = '') => {
    const p = { tab: next };
    if (role) p.role = role;
    setParams(p, { replace: true });
    setError('');
  };

  if (!data) {
    return error ? (
      <div className="panel admin-narrow">
        <div className="alert alert-error" role="alert">{error}</div>
        <button type="button" className="btn btn-ghost" onClick={load}>Try again</button>
      </div>
    ) : <p className="muted admin-narrow" role="status">Loading…</p>;
  }

  const newApplicants = data.applications.filter((a) => a.status === 'New').length;
  const newRequests = data.inquiries.filter((i) => i.status === 'New').length;
  const counts = { applicants: newApplicants, notifications: newRequests };

  return (
    <>
      <div className="tabs admin-tabs" role="tablist">
        {TABS.map(([key, name]) => (
          <button key={key} type="button" role="tab" aria-selected={tab === key} className={tab === key ? 'active' : ''} onClick={() => go(key)}>
            {name}
            {counts[key] > 0 && <span className="count-badge" aria-label={`${counts[key]} new`}>{counts[key]}</span>}
          </button>
        ))}
      </div>
      {error && <div className="alert alert-error" role="alert">{error}</div>}

      {tab === 'jobs' && (
        <JobsBoard db={db} jobs={data.jobs} applications={data.applications} run={run} reload={load}
          onApplicants={(jobId) => go('applicants', jobId)} sessionEnded={sessionEnded} />
      )}
      {tab === 'applicants' && (
        <ApplicantsTab db={db} jobs={data.jobs} applications={data.applications} role={roleFilter}
          onRole={(r) => go('applicants', r)} run={run} reload={load} />
      )}
      {tab === 'notifications' && <NotificationsTab db={db} inquiries={data.inquiries} run={run} reload={load} />}
    </>
  );
}

// ================================================================ jobs

function JobsBoard({ db, jobs, applications, run, reload, onApplicants, sessionEnded }) {
  const [show, setShow] = useState('Open');
  const [editing, setEditing] = useState(null); // null = closed; {} = new job; job = edit
  const [busyId, setBusyId] = useState('');
  const [notice, setNotice] = useState('');

  const counts = useMemo(() => ({
    Open: jobs.filter((j) => j.status === 'Open').length,
    Closed: jobs.filter((j) => j.status === 'Closed').length,
    All: jobs.length,
  }), [jobs]);
  const applicantCount = useMemo(() => {
    const c = {};
    applications.forEach((a) => { if (a.jobId) c[a.jobId] = (c[a.jobId] || 0) + 1; });
    return c;
  }, [applications]);
  const shown = show === 'All' ? jobs : jobs.filter((j) => j.status === show);
  const departments = useMemo(() => [...new Set(jobs.map((j) => j.department).filter(Boolean))].sort(), [jobs]);

  const act = async (job, fn, done) => {
    setBusyId(job.id);
    setNotice('');
    if (await run(fn)) { await reload(); setNotice(done); }
    setBusyId('');
  };

  const toggle = (job) => {
    const status = job.status === 'Open' ? 'Closed' : 'Open';
    act(job, () => saveJob(db, { ...job, status }, false),
      status === 'Open' ? `${job.title} is open again and back on the Careers page.` : `${job.title} is closed and no longer on the Careers page.`);
  };

  const remove = (job) => {
    const n = applicantCount[job.id] || 0;
    const keep = n ? `\n\nIts ${n} application${n === 1 ? '' : 's'} will be kept under Applicants.` : '';
    if (!window.confirm(`Delete "${job.title}" (${job.id})?\n\nThis cannot be undone. To take it off the website but keep it, use Close instead.${keep}`)) return;
    act(job, () => deleteJob(db, job.id), `${job.title} was deleted.`);
  };

  return (
    <>
      <div className="admin-head">
        <div>
          <h1>Job postings</h1>
          <p className="muted">Open jobs show on the Careers page as soon as you save. Applications appear under Applicants and are emailed to {SITE.careersEmail}.</p>
        </div>
        <div className="admin-actions">
          <button type="button" className="btn btn-primary" onClick={() => { setNotice(''); setEditing({}); }}>Add job</button>
        </div>
      </div>

      {notice && <div className="alert alert-ok" role="status">{notice}</div>}

      <div className="segmented" role="group" aria-label="Show jobs">
        {['Open', 'Closed', 'All'].map((s) => (
          <button key={s} type="button" aria-pressed={show === s} className={show === s ? 'active' : ''} onClick={() => setShow(s)}>
            {s} <span className="muted small">({counts[s]})</span>
          </button>
        ))}
      </div>

      {shown.length === 0 ? (
        <div className="empty-roles">
          <p>{show === 'Open' ? 'No open jobs. Press “Add job” to post one.' : `No ${show.toLowerCase()} jobs.`}</p>
        </div>
      ) : (
        <div className="table-wrap">
          <table className="data">
            <thead>
              <tr><th>Role</th><th>Location</th><th>Status</th><th>Posted</th><th>Applicants</th><th aria-label="Actions" /></tr>
            </thead>
            <tbody>
              {shown.map((j) => (
                <tr key={j.id}>
                  <td><b>{j.title}</b><br /><span className="muted small">{[j.department, j.id, j.employmentType].filter(Boolean).join(' · ')}</span></td>
                  <td>{j.location || '—'}{j.workMode && <><br /><span className="muted small">{j.workMode}</span></>}</td>
                  <td><span className={`pill ${j.status === 'Open' ? 'good' : 'warn'}`}>{j.status}</span></td>
                  <td className="small nowrap">{date(j.postedDate)}</td>
                  <td>
                    {applicantCount[j.id]
                      ? <button type="button" className="link-btn" onClick={() => onApplicants(j.id)}>{applicantCount[j.id]} applicant{applicantCount[j.id] === 1 ? '' : 's'}</button>
                      : <span className="muted small">None yet</span>}
                  </td>
                  <td>
                    <div className="admin-row-actions">
                      <button type="button" className="btn btn-ghost btn-sm" disabled={!!busyId} onClick={() => { setNotice(''); setEditing(j); }}>Edit</button>
                      <button type="button" className="btn btn-ghost btn-sm" disabled={!!busyId} onClick={() => toggle(j)}>
                        {busyId === j.id ? 'Saving…' : j.status === 'Open' ? 'Close' : 'Reopen'}
                      </button>
                      <button type="button" className="btn btn-danger btn-sm" disabled={!!busyId} onClick={() => remove(j)}>Delete</button>
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {editing && (
        <JobEditor
          db={db}
          sessionEnded={sessionEnded}
          job={editing}
          departments={departments}
          onClose={() => setEditing(null)}
          onSaved={async (saved, isNew) => {
            setEditing(null);
            await reload();
            setShow(saved.status);
            setNotice(isNew ? `${saved.title} was added as ${saved.id}.` : `${saved.title} was saved.`);
          }}
        />
      )}
    </>
  );
}

function JobEditor({ db, sessionEnded, job, departments, onClose, onSaved }) {
  const isNew = !job.id;
  const [form, setForm] = useState(() => ({ ...EMPTY_JOB, postedDate: today(), ...job }));
  const [view, setView] = useState('edit');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const set = (k) => (e) => setForm({ ...form, [k]: e.target.value });

  const submit = async (e) => {
    e.preventDefault();
    if (!form.title.trim()) { setView('edit'); setError('Give the job a title.'); return; }
    setSaving(true);
    setError('');
    try {
      const saved = await saveJob(db, form, isNew);
      onSaved(saved, isNew);
    } catch (err) {
      setSaving(false);
      if (!(await sessionEnded(err))) setError(message(err));
    }
  };

  const close = () => { if (!saving) onClose(); };

  return (
    <Modal
      title={isNew ? 'Add a job' : `Edit ${job.title}`}
      onClose={close}
      width="min(860px, 100%)"
      footer={(
        <>
          <button type="button" className="btn btn-ghost" onClick={close} disabled={saving}>Cancel</button>
          <button type="submit" form="job-editor" className="btn btn-primary" disabled={saving}>
            {saving ? 'Saving…' : isNew ? 'Add job' : 'Save changes'}
          </button>
        </>
      )}
    >
      <div className="tabs" role="tablist">
        <button type="button" role="tab" aria-selected={view === 'edit'} className={view === 'edit' ? 'active' : ''} onClick={() => setView('edit')}>Details</button>
        <button type="button" role="tab" aria-selected={view === 'preview'} className={view === 'preview' ? 'active' : ''} onClick={() => setView('preview')}>Preview</button>
      </div>
      {error && <div className="alert alert-error" role="alert">{error}</div>}

      {/* Kept mounted on the Preview tab so the footer's submit button still works. */}
      <form id="job-editor" className="form-grid" onSubmit={submit} style={view === 'edit' ? undefined : { display: 'none' }} noValidate>
        <label className="field full"><span>Job title *</span>
          <input required maxLength={200} value={form.title} onChange={set('title')} placeholder="e.g. Senior Integration Engineer" />
        </label>
        <label className="field"><span>Department</span>
          <input maxLength={200} list="admin-departments" value={form.department} onChange={set('department')} placeholder="e.g. Engineering" />
          <datalist id="admin-departments">{departments.map((d) => <option key={d} value={d} />)}</datalist>
        </label>
        <label className="field"><span>Job ID {isNew && <span className="hint">leave empty to number it automatically</span>}</span>
          <input maxLength={40} value={form.id} onChange={set('id')} readOnly={!isNew} placeholder={isNew ? 'Automatic (CAID-001, CAID-002…)' : ''} pattern="[A-Za-z0-9._\-]+" />
        </label>
        <label className="field"><span>Location</span>
          <input maxLength={200} value={form.location} onChange={set('location')} placeholder="e.g. Atlanta, GA" />
        </label>
        <label className="field"><span>Work mode</span>
          <select value={form.workMode} onChange={set('workMode')}>
            <option value="">Not set</option>
            {WORK_MODES.map((o) => <option key={o}>{o}</option>)}
          </select>
        </label>
        <label className="field"><span>Employment type</span>
          <select value={form.employmentType} onChange={set('employmentType')}>
            {EMPLOYMENT_TYPES.map((o) => <option key={o}>{o}</option>)}
          </select>
        </label>
        <label className="field"><span>Experience</span>
          <input maxLength={200} value={form.experience} onChange={set('experience')} placeholder="e.g. 5+ years" />
        </label>
        <label className="field"><span>Salary range <span className="hint">optional, hidden when empty</span></span>
          <input maxLength={200} value={form.salaryRange} onChange={set('salaryRange')} placeholder="e.g. $130k-$160k + bonus" />
        </label>
        <label className="field"><span>Status</span>
          <select value={form.status} onChange={set('status')}>
            <option value="Open">Open (shown on the Careers page)</option>
            <option value="Closed">Closed (hidden)</option>
          </select>
        </label>
        <label className="field"><span>Posted date</span>
          <input type="date" value={form.postedDate} onChange={set('postedDate')} />
        </label>
        <label className="field full"><span>About the role</span>
          <textarea maxLength={4000} rows={4} value={form.description} onChange={set('description')}
            placeholder="Two or three sentences on what the role is and why it matters." />
        </label>
        <label className="field full"><span>What you will do <span className="hint">one per line</span></span>
          <textarea maxLength={4000} rows={4} value={form.responsibilities} onChange={set('responsibilities')} />
        </label>
        <label className="field full"><span>What you bring <span className="hint">one per line</span></span>
          <textarea maxLength={4000} rows={4} value={form.requirements} onChange={set('requirements')} />
        </label>
        <label className="field full"><span>Nice to have <span className="hint">one per line</span></span>
          <textarea maxLength={4000} rows={3} value={form.niceToHave} onChange={set('niceToHave')} />
        </label>
        <label className="field full"><span>What we offer <span className="hint">one per line</span></span>
          <textarea maxLength={4000} rows={3} value={form.benefits} onChange={set('benefits')} />
        </label>
      </form>

      {view === 'preview' && (
        <div className="admin-preview">
          <h2>{form.title || 'Job title'}</h2>
          <JobDetails job={{ ...form, id: form.id || 'assigned on save' }} />
        </div>
      )}
    </Modal>
  );
}

// ================================================================ applicants

const statusTone = (s) => ({ New: 'info', Reviewed: '', Shortlisted: 'good', Rejected: 'bad' }[s] || '');

function ApplicantsTab({ db, jobs, applications, role, onRole, run, reload }) {
  const [status, setStatus] = useState('All');
  const [q, setQ] = useState('');
  const [viewing, setViewing] = useState(null);

  // Roles to filter by: every job that has applications, plus applications whose job was deleted.
  const roles = useMemo(() => {
    const byId = new Map();
    applications.forEach((a) => {
      const key = a.jobId || `deleted:${a.jobTitle}`;
      const job = jobs.find((j) => j.id === a.jobId);
      const name = job ? `${job.title} (${job.id})` : `${a.jobTitle} (job deleted)`;
      const cur = byId.get(key) || { key, name, count: 0 };
      cur.count += 1;
      byId.set(key, cur);
    });
    return [...byId.values()].sort((a, b) => a.name.localeCompare(b.name));
  }, [applications, jobs]);

  const needle = q.trim().toLowerCase();
  const shown = applications.filter((a) =>
    (!role || (a.jobId || `deleted:${a.jobTitle}`) === role)
    && (status === 'All' || a.status === status)
    && (!needle || [a.fullName, a.email, a.phone, a.jobTitle].join(' ').toLowerCase().includes(needle)));
  const statusCounts = Object.fromEntries(['All', ...APPLICANT_STATUSES].map((s) => [s,
    applications.filter((a) => (!role || (a.jobId || `deleted:${a.jobTitle}`) === role) && (s === 'All' || a.status === s)).length]));

  return (
    <>
      <div className="admin-head">
        <div>
          <h1>Applicants</h1>
          <p className="muted">Everyone who applied on the Careers page, with their resume. Each application is also emailed to {SITE.careersEmail}.</p>
        </div>
      </div>

      <div className="admin-filters">
        <select aria-label="Role" value={role} onChange={(e) => onRole(e.target.value)}>
          <option value="">All roles ({applications.length})</option>
          {roles.map((r) => <option key={r.key} value={r.key}>{r.name} ({r.count})</option>)}
        </select>
        <input type="search" placeholder="Search name or email" aria-label="Search applicants" value={q} onChange={(e) => setQ(e.target.value)} />
      </div>
      <div className="segmented" role="group" aria-label="Status">
        {['All', ...APPLICANT_STATUSES].map((s) => (
          <button key={s} type="button" aria-pressed={status === s} className={status === s ? 'active' : ''} onClick={() => setStatus(s)}>
            {s} <span className="muted small">({statusCounts[s]})</span>
          </button>
        ))}
      </div>

      {shown.length === 0 ? (
        <div className="empty-roles"><p>{applications.length ? 'No applicants match these filters.' : 'No applications yet. They appear here as soon as someone applies on the Careers page.'}</p></div>
      ) : (
        <div className="table-wrap">
          <table className="data">
            <thead><tr><th>Candidate</th><th>Role</th><th>Applied</th><th>Status</th><th aria-label="Actions" /></tr></thead>
            <tbody>
              {shown.map((a) => (
                <tr key={a.id} className={a.status === 'New' ? 'is-new' : ''}>
                  <td><b>{a.fullName}</b><br /><a className="small" href={`mailto:${a.email}`}>{a.email}</a>{a.phone && <span className="muted small"> · {a.phone}</span>}</td>
                  <td>{a.jobTitle}<br /><span className="muted small">{a.jobId || 'job deleted'}</span></td>
                  <td className="small nowrap">{stamp(a.createdAt)}</td>
                  <td><span className={`pill ${statusTone(a.status)}`}>{a.status}</span></td>
                  <td className="actions"><button type="button" className="btn btn-ghost btn-sm" onClick={() => setViewing(a)}>View</button></td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {viewing && (
        <ApplicantDetail db={db} applicant={viewing} run={run}
          onClose={() => setViewing(null)}
          onChanged={async (next) => { await reload(); setViewing(next); }} />
      )}
    </>
  );
}

function ApplicantDetail({ db, applicant: a, run, onClose, onChanged }) {
  const [resume, setResume] = useState({ url: '', error: '' });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  // Load the resume when the applicant opens, so View and Download are plain links.
  useEffect(() => {
    let url = '';
    let live = true;
    fetchResume(db, a.id)
      .then((file) => { url = URL.createObjectURL(file); if (live) setResume({ url, error: '' }); else URL.revokeObjectURL(url); })
      .catch((err) => live && setResume({ url: '', error: message(err) }));
    return () => { live = false; if (url) URL.revokeObjectURL(url); };
  }, [db, a.id]);

  const changeStatus = async (status) => {
    setBusy(true);
    if (await run(() => setApplicationStatus(db, a.id, status), setError)) await onChanged({ ...a, status });
    setBusy(false);
  };
  const remove = async () => {
    if (!window.confirm(`Delete ${a.fullName}'s application and resume?\n\nThis cannot be undone.`)) return;
    setBusy(true);
    if (await run(() => deleteApplication(db, a.id), setError)) await onChanged(null);
    setBusy(false);
  };
  const isPdf = /pdf/i.test(a.resumeType) || /\.pdf$/i.test(a.resumeName);

  return (
    <Modal
      title={a.fullName}
      onClose={() => !busy && onClose()}
      width="min(720px, 100%)"
      footer={(
        <>
          <button type="button" className="btn btn-danger" onClick={remove} disabled={busy}>Delete</button>
          <a className="btn btn-ghost" href={`mailto:${a.email}?subject=${encodeURIComponent(`Your application for ${a.jobTitle} at CAID`)}`}>Reply by email</a>
          <button type="button" className="btn btn-primary" onClick={onClose} disabled={busy}>Done</button>
        </>
      )}
    >
      {error && <div className="alert alert-error" role="alert">{error}</div>}
      <div className="admin-status-row">
        <label className="field"><span>Status</span>
          <select value={a.status} onChange={(e) => changeStatus(e.target.value)} disabled={busy}>
            {APPLICANT_STATUSES.map((s) => <option key={s}>{s}</option>)}
          </select>
        </label>
        <p className="muted small">{EMAIL_NOTE[a.emailStatus] || ''}{a.updatedBy ? ` · last changed by ${a.updatedBy}` : ''}</p>
      </div>

      <dl className="admin-details">
        <dt>Role</dt><dd>{a.jobTitle} <span className="muted small">({a.jobId || 'job deleted'})</span></dd>
        <dt>Email</dt><dd><a href={`mailto:${a.email}`}>{a.email}</a></dd>
        <dt>Phone</dt><dd>{a.phone ? <a href={`tel:${a.phone.replace(/[^+0-9]/g, '')}`}>{a.phone}</a> : '—'}</dd>
        <dt>LinkedIn / portfolio</dt><dd>{/^https?:\/\//i.test(a.profileUrl) ? <a href={a.profileUrl} target="_blank" rel="noreferrer noopener">{a.profileUrl}</a> : (a.profileUrl || '—')}</dd>
        <dt>Applied</dt><dd>{stamp(a.createdAt)}</dd>
        <dt>Resume</dt>
        <dd>
          {a.resumeName} <span className="muted small">({bytes(a.resumeSize)})</span>
          <div className="admin-actions" style={{ marginTop: '.4rem' }}>
            {resume.url ? (
              <>
                {isPdf && <a className="btn btn-ghost btn-sm" href={resume.url} target="_blank" rel="noreferrer">Open</a>}
                <a className="btn btn-ghost btn-sm" href={resume.url} download={a.resumeName}>Download</a>
              </>
            ) : resume.error ? <span className="small" role="alert">{resume.error}</span> : <span className="muted small">Loading resume…</span>}
          </div>
        </dd>
      </dl>
      <h3 className="admin-subhead">Why this role</h3>
      <p className="admin-message">{a.coverLetter || <span className="muted">Not filled in.</span>}</p>
    </Modal>
  );
}

// ================================================================ notifications

const KINDS = ['Call request', 'Project brief', 'Message'];
const kindTone = (k) => ({ 'Call request': 'warn', 'Project brief': 'good', Message: 'info' }[k] || '');

function NotificationsTab({ db, inquiries, run, reload }) {
  const [kind, setKind] = useState('All');
  const [status, setStatus] = useState('New');
  const [viewing, setViewing] = useState(null);

  const shown = inquiries.filter((i) => (kind === 'All' || i.kind === kind) && (status === 'All' || i.status === status));
  const n = (s) => inquiries.filter((i) => (kind === 'All' || i.kind === kind) && (s === 'All' || i.status === s)).length;

  return (
    <>
      <div className="admin-head">
        <div>
          <h1>Notifications</h1>
          <p className="muted">Call requests, project briefs and contact messages from the website. Each is also emailed to {SITE.email}.</p>
        </div>
      </div>

      <div className="admin-filters">
        <select aria-label="Type" value={kind} onChange={(e) => setKind(e.target.value)}>
          <option value="All">All types ({inquiries.length})</option>
          {KINDS.map((k) => <option key={k} value={k}>{k} ({inquiries.filter((i) => i.kind === k).length})</option>)}
        </select>
      </div>
      <div className="segmented" role="group" aria-label="Status">
        {['New', 'Handled', 'All'].map((s) => (
          <button key={s} type="button" aria-pressed={status === s} className={status === s ? 'active' : ''} onClick={() => setStatus(s)}>
            {s} <span className="muted small">({n(s)})</span>
          </button>
        ))}
      </div>

      {shown.length === 0 ? (
        <div className="empty-roles"><p>{status === 'New' ? 'Nothing new. Requests from the website appear here as they arrive.' : 'Nothing here.'}</p></div>
      ) : (
        <div className="table-wrap">
          <table className="data">
            <thead><tr><th>Type</th><th>From</th><th>Message</th><th>Received</th><th aria-label="Actions" /></tr></thead>
            <tbody>
              {shown.map((i) => (
                <tr key={i.id} className={i.status === 'New' ? 'is-new' : ''}>
                  <td><span className={`pill ${kindTone(i.kind)}`}>{i.kind}</span></td>
                  <td><b>{i.name}</b>{i.company && <span className="muted small"> · {i.company}</span>}<br /><a className="small" href={`mailto:${i.email}`}>{i.email}</a></td>
                  <td className="small admin-snippet">{i.message || i.details.map((d) => d.join(': ')).join(' · ')}</td>
                  <td className="small nowrap">{stamp(i.createdAt)}</td>
                  <td className="actions"><button type="button" className="btn btn-ghost btn-sm" onClick={() => setViewing(i)}>View</button></td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {viewing && (
        <InquiryDetail db={db} inquiry={viewing} run={run}
          onClose={() => setViewing(null)}
          onChanged={async (next) => { await reload(); setViewing(next); }} />
      )}
    </>
  );
}

function InquiryDetail({ db, inquiry: i, run, onClose, onChanged }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const setStatus = async (status) => {
    setBusy(true);
    if (await run(() => setInquiryStatus(db, i.id, status), setError)) await onChanged({ ...i, status });
    setBusy(false);
  };
  const remove = async () => {
    if (!window.confirm(`Delete this ${i.kind.toLowerCase()} from ${i.name}?\n\nThis cannot be undone.`)) return;
    setBusy(true);
    if (await run(() => deleteInquiry(db, i.id), setError)) await onChanged(null);
    setBusy(false);
  };
  const subject = i.kind === 'Call request' ? 'Your call with CAID' : i.kind === 'Project brief' ? 'Your project brief' : 'Your message to CAID';

  return (
    <Modal
      title={`${i.kind} from ${i.name}`}
      onClose={() => !busy && onClose()}
      width="min(720px, 100%)"
      footer={(
        <>
          <button type="button" className="btn btn-danger" onClick={remove} disabled={busy}>Delete</button>
          <a className="btn btn-ghost" href={`mailto:${i.email}?subject=${encodeURIComponent(subject)}`}>Reply by email</a>
          {i.status === 'New'
            ? <button type="button" className="btn btn-primary" onClick={() => setStatus('Handled')} disabled={busy}>Mark handled</button>
            : <button type="button" className="btn btn-ghost" onClick={() => setStatus('New')} disabled={busy}>Mark as new</button>}
        </>
      )}
    >
      {error && <div className="alert alert-error" role="alert">{error}</div>}
      <div className="admin-status-row">
        <span className={`pill ${i.status === 'New' ? 'info' : 'good'}`}>{i.status}</span>
        <p className="muted small">{EMAIL_NOTE[i.emailStatus] || ''}{i.updatedBy ? ` · last changed by ${i.updatedBy}` : ''}</p>
      </div>
      <dl className="admin-details">
        <dt>Name</dt><dd>{i.name}</dd>
        <dt>Email</dt><dd><a href={`mailto:${i.email}`}>{i.email}</a></dd>
        {i.company && <><dt>Company</dt><dd>{i.company}</dd></>}
        {i.interest && <><dt>Interested in</dt><dd>{i.interest}</dd></>}
        {i.details.map(([k, v]) => <FragmentRow key={k} k={k} v={v} />)}
        <dt>Received</dt><dd>{stamp(i.createdAt)}</dd>
      </dl>
      {i.message && (
        <>
          <h3 className="admin-subhead">{i.kind === 'Project brief' ? 'Goals' : i.kind === 'Call request' ? 'What they want to talk about' : 'Message'}</h3>
          <p className="admin-message">{i.message}</p>
        </>
      )}
    </Modal>
  );
}

function FragmentRow({ k, v }) {
  return <><dt>{k}</dt><dd>{v}</dd></>;
}
