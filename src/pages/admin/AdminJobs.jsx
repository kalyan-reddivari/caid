import { useCallback, useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { useAuth0 } from '@auth0/auth0-react';
import Modal from '../../components/Modal.jsx';
import Wordmark from '../../components/Wordmark.jsx';
import { JobDetails } from '../../components/careers/JobPosting.jsx';
import Auth0ProviderWithNavigate from '../../context/Auth0ProviderWithNavigate.jsx';
import { adminClient, adminJobs, adminStatus, deleteJob, JobsError, jobsConnected, saveJob } from '../../api/jobs.js';
import SITE from '../../site.config.js';
import { date } from '../../utils/format.js';

// Job admin at /admin. Jobs are stored in Supabase (supabase/README.md). People log in with Auth0; every
// request carries their Auth0 ID token, which Supabase accepts through Third-Party Auth, and row-level
// security only lets emails in the admins table change jobs. Hiding the page here is only a convenience.

const WORK_MODES = ['On-site', 'Hybrid', 'Remote'];
const EMPLOYMENT_TYPES = ['Full time', 'Part time', 'Contract', 'Internship'];
const today = () => new Date().toLocaleDateString('en-CA'); // yyyy-mm-dd in local time
const EMPTY_JOB = {
  id: '', title: '', department: '', location: 'Atlanta, GA', workMode: 'Hybrid', employmentType: 'Full time',
  experience: '', salaryRange: '', description: '', responsibilities: '', requirements: '', niceToHave: '', benefits: '',
  status: 'Open', postedDate: '',
};

// Auth0 SDK errors (e.g. login_required when the Auth0 session ended) carry an `error` code.
const isAuth0Error = (err) => !!err && !(err instanceof JobsError) && typeof err.error === 'string';
const needsNewLogin = (err) => isAuth0Error(err) || (err instanceof JobsError && err.code === 'auth_expired');
const isAccessError = (err) => err instanceof JobsError && (err.code === 'not_admin' || err.code === 'auth_rejected');
const failure = (err) => (err instanceof JobsError ? err.message : 'Something went wrong. Please try again.');

// Supabase project's table editor, e.g. https://supabase.com/dashboard/project/<ref>/editor
const projectRef = (() => { try { return new URL(SITE.supabase.url).hostname.split('.')[0]; } catch { return ''; } })();
const tableUrl = projectRef ? `https://supabase.com/dashboard/project/${projectRef}/editor` : '';

/** Why a logged-in person can't manage jobs, from Supabase's admin_status(), or '' if they can. */
function accessProblem(s) {
  if (s.role !== 'authenticated') {
    return "Supabase received your login without the 'authenticated' role. Add the Auth0 Action in step 3 of "
      + 'supabase/README.md, then log out and log in again.';
  }
  if (!s.emailVerified) return 'Verify your email address first: open the email Auth0 sent you, then log out and log in again.';
  if (!s.isAdmin) return `${s.email || 'This account'} is not on the admin list. Ask the site owner to add it to the admins table in Supabase.`;
  return '';
}

function useAdminMeta() {
  useEffect(() => {
    const prevTitle = document.title;
    document.title = 'Job admin | CAID';
    const robots = document.createElement('meta');
    robots.name = 'robots';
    robots.content = 'noindex, nofollow';
    document.head.appendChild(robots);
    return () => { document.title = prevTitle; robots.remove(); };
  }, []);
}

export default function AdminJobs() {
  useAdminMeta();
  return (
    <Auth0ProviderWithNavigate callbackPath="/admin">
      <AdminApp />
    </Auth0ProviderWithNavigate>
  );
}

function AdminApp() {
  const { isLoading, isAuthenticated, error: authError, user, loginWithRedirect, logout, getAccessTokenSilently, getIdTokenClaims } = useAuth0();
  const [jobs, setJobs] = useState(null);
  const [error, setError] = useState('');
  const [denied, setDenied] = useState('');
  const [expired, setExpired] = useState(false);
  const [notice, setNotice] = useState('');

  // Supabase gets the Auth0 ID token (a signed JWT with the email). getAccessTokenSilently renews the
  // Auth0 session, and with it the ID token, when needed; a token close to expiry is renewed first.
  const getIdToken = useCallback(async () => {
    await getAccessTokenSilently();
    let claims = await getIdTokenClaims();
    if (!claims?.__raw || claims.exp * 1000 < Date.now() + 60_000) {
      await getAccessTokenSilently({ cacheMode: 'off' });
      claims = await getIdTokenClaims();
    }
    if (!claims?.__raw) throw new JobsError('Please log in again.', 'auth_expired');
    return claims.__raw;
  }, [getAccessTokenSilently, getIdTokenClaims]);
  const db = useMemo(() => adminClient(getIdToken), [getIdToken]);

  const handleError = useCallback((err) => {
    if (needsNewLogin(err)) setExpired(true);
    else if (isAccessError(err)) setDenied(err.message);
    else setError(failure(err));
  }, []);

  const load = useCallback(async () => {
    setError('');
    try {
      const problem = accessProblem(await adminStatus(db));
      if (problem) { setDenied(problem); return; }
      setJobs(await adminJobs(db));
    } catch (err) {
      handleError(err);
    }
  }, [db, handleError]);

  useEffect(() => {
    if (isAuthenticated && jobsConnected()) load();
  }, [isAuthenticated, load]);

  const logIn = () => loginWithRedirect({ appState: { returnTo: '/admin' } });
  const logOut = () => logout({ logoutParams: { returnTo: window.location.origin } });

  let body;
  if (isLoading) body = <p className="muted admin-narrow" role="status">Checking your sign-in…</p>;
  else if (!isAuthenticated || expired) {
    body = (
      <SignIn onLogIn={logIn}
        message={authError ? `Login failed: ${authError.message}` : expired ? 'Your sign-in has expired. Please log in again.' : ''} />
    );
  } else if (!jobsConnected()) body = <NotConnected />;
  else if (denied) body = <Denied email={user?.email} message={denied} onLogOut={logOut} />;
  else if (!jobs) {
    body = error ? (
      <div className="panel admin-narrow">
        <div className="alert alert-error" role="alert">{error}</div>
        <button type="button" className="btn btn-ghost" onClick={load}>Try again</button>
      </div>
    ) : <p className="muted admin-narrow" role="status">Loading jobs…</p>;
  } else {
    body = (
      <JobsBoard db={db} onError={handleError} jobs={jobs} error={error} notice={notice}
        setNotice={setNotice} setError={setError} reload={load} />
    );
  }

  return (
    <div className="admin-shell">
      <header className="admin-top">
        <div className="wrap">
          <Wordmark />
          <span className="admin-badge">Job admin</span>
          <nav>
            <Link to="/careers">View Careers page</Link>
            {isAuthenticated && <span className="admin-user small muted" title={user?.email}>{user?.email}</span>}
            {isAuthenticated && <button type="button" className="link-btn" onClick={logOut}>Log out</button>}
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
        You're logged in, but the website has no Supabase project to keep jobs in. Set <code>supabase</code> in{' '}
        <code>src/site.config.js</code> (or <code>VITE_SUPABASE_URL</code> and <code>VITE_SUPABASE_PUBLISHABLE_KEY</code>)
        and follow <code>supabase/README.md</code>.
      </p>
    </div>
  );
}

function SignIn({ onLogIn, message }) {
  return (
    <div className="panel admin-narrow">
      <h1>Log in to manage jobs</h1>
      <p className="muted small">Use your CAID account. You will go to a secure Auth0 page and come straight back.</p>
      {message && <div className="alert alert-error" role="alert">{message}</div>}
      <button type="button" className="btn btn-primary" onClick={onLogIn} style={{ marginTop: '.5rem', justifySelf: 'start' }}>
        Log in
      </button>
    </div>
  );
}

function Denied({ email, message, onLogOut }) {
  return (
    <div className="panel admin-narrow">
      <h1>No admin access</h1>
      <p className="muted">{message}</p>
      <p className="muted small">
        Signed in as <b>{email}</b>. If this is the wrong account, log out and log in with your CAID admin account.
      </p>
      <button type="button" className="btn btn-ghost" onClick={onLogOut} style={{ justifySelf: 'start' }}>Log out</button>
    </div>
  );
}

function JobsBoard({ db, onError, jobs, error, notice, setNotice, setError, reload }) {
  const [show, setShow] = useState('Open');
  const [editing, setEditing] = useState(null); // null = closed; {} = new job; job = edit
  const [busyId, setBusyId] = useState('');

  const counts = useMemo(() => ({
    Open: jobs.filter((j) => j.status === 'Open').length,
    Closed: jobs.filter((j) => j.status === 'Closed').length,
    All: jobs.length,
  }), [jobs]);
  const shown = show === 'All' ? jobs : jobs.filter((j) => j.status === show);
  const departments = useMemo(() => [...new Set(jobs.map((j) => j.department).filter(Boolean))].sort(), [jobs]);

  const act = async (job, fn, done) => {
    setBusyId(job.id);
    setError('');
    setNotice('');
    try {
      await fn();
      await reload();
      setNotice(done);
    } catch (err) {
      onError(err);
    } finally {
      setBusyId('');
    }
  };

  const toggle = (job) => {
    const status = job.status === 'Open' ? 'Closed' : 'Open';
    act(job, () => saveJob(db, { ...job, status }, false),
      status === 'Open' ? `${job.title} is open again and back on the Careers page.` : `${job.title} is closed and no longer on the Careers page.`);
  };

  const remove = (job) => {
    if (!window.confirm(`Delete "${job.title}" (${job.id})?\n\nThis cannot be undone. To take it off the website but keep it, use Close instead.`)) return;
    act(job, () => deleteJob(db, job.id), `${job.title} was deleted.`);
  };

  return (
    <>
      <div className="admin-head">
        <div>
          <h1>Job postings</h1>
          <p className="muted">Open jobs show on the Careers page as soon as you save. Applications are emailed to {SITE.careersEmail}.</p>
        </div>
        <div className="admin-actions">
          {tableUrl && <a className="btn btn-ghost" href={tableUrl} target="_blank" rel="noreferrer">Open in Supabase</a>}
          <button type="button" className="btn btn-primary" onClick={() => { setNotice(''); setEditing({}); }}>Add job</button>
        </div>
      </div>

      {error && <div className="alert alert-error" role="alert">{error}</div>}
      {notice && <div className="alert alert-ok" role="status">{notice}</div>}

      <div className="tabs" role="tablist">
        {['Open', 'Closed', 'All'].map((s) => (
          <button key={s} role="tab" aria-selected={show === s} className={show === s ? 'active' : ''} onClick={() => setShow(s)}>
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
              <tr><th>Role</th><th>Location</th><th>Type</th><th>Status</th><th>Posted</th><th aria-label="Actions" /></tr>
            </thead>
            <tbody>
              {shown.map((j) => (
                <tr key={j.id}>
                  <td><b>{j.title}</b><br /><span className="muted small">{[j.department, j.id].filter(Boolean).join(' · ')}</span></td>
                  <td>{j.location || '—'}{j.workMode && <><br /><span className="muted small">{j.workMode}</span></>}</td>
                  <td>{j.employmentType || '—'}</td>
                  <td><span className={`pill ${j.status === 'Open' ? 'good' : 'warn'}`}>{j.status}</span></td>
                  <td className="small">{date(j.postedDate)}</td>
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
          onAuthError={(err) => { setEditing(null); onError(err); }}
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

function JobEditor({ db, onAuthError, job, departments, onClose, onSaved }) {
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
      if (needsNewLogin(err) || isAccessError(err)) onAuthError(err);
      else setError(failure(err));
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
          <input maxLength={40} value={form.id} onChange={set('id')} readOnly={!isNew} placeholder="CAID-004" pattern="[A-Za-z0-9._\-]+" />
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
