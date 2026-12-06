import { useEffect, useMemo, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { fetchOpenJobs, jobsConnected } from '../../api/jobs.js';
import Modal from '../../components/Modal.jsx';
import { CareersArt } from '../../components/Graphics.jsx';
import { LearnMiniArt } from '../../components/AIGraphics.jsx';
import { ApplyForm, JobCard, JobDetails } from '../../components/careers/JobPosting.jsx';
import SITE from '../../site.config.js';
import SurfaceField from '../../components/fx/SurfaceField.jsx';

const ALL = '';
const uniq = (values) => [...new Set(values.filter(Boolean))].sort();

export default function Careers() {
  const [params, setParams] = useSearchParams();
  const [jobs, setJobs] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [viewing, setViewing] = useState(null);
  const [applying, setApplying] = useState(false);
  const [sending, setSending] = useState(false);
  const [doneName, setDoneName] = useState('');
  const [filter, setFilter] = useState({ q: '', department: ALL, workMode: ALL });

  // Read from Supabase on every visit, so a job saved at /admin shows on the next page load.
  useEffect(() => {
    if (!jobsConnected()) { setLoading(false); return; }
    fetchOpenJobs()
      .then(setJobs)
      .catch(() => setError('unavailable'))
      .finally(() => setLoading(false));
  }, []);

  // A shared link like /careers?role=CAID-004 opens that role.
  useEffect(() => {
    const id = params.get('role');
    if (!id || !jobs.length) return;
    const job = jobs.find((j) => String(j.id) === id);
    if (job) setViewing(job);
  }, [jobs, params]);

  const departments = useMemo(() => uniq(jobs.map((j) => j.department)), [jobs]);
  const workModes = useMemo(() => uniq(jobs.map((j) => j.workMode)), [jobs]);
  const shown = useMemo(() => {
    const q = filter.q.trim().toLowerCase();
    return jobs.filter((j) =>
      (!filter.department || j.department === filter.department)
      && (!filter.workMode || j.workMode === filter.workMode)
      && (!q || [j.title, j.department, j.location, j.description].join(' ').toLowerCase().includes(q)));
  }, [jobs, filter]);

  const open = (job, apply = false) => {
    setViewing(job);
    setApplying(apply);
    setDoneName('');
    setParams({ role: String(job.id) }, { replace: true });
  };

  const close = () => {
    if (sending) return;
    setViewing(null);
    setApplying(false);
    setDoneName('');
    setParams({}, { replace: true });
  };

  const setF = (k) => (e) => setFilter({ ...filter, [k]: e.target.value });
  const filtering = filter.q || filter.department || filter.workMode;

  return (
    <>
      <section className="page-hero has-art">
        <SurfaceField />
        <div className="wrap">
          <div>
            <h1>Careers at CAID</h1>
            <p>Work on real client systems, learn from senior engineers, and help teams adopt AI responsibly.</p>
            <a className="btn btn-primary" href="#roles">See open roles</a>
          </div>
          <CareersArt />
        </div>
      </section>

      <section className="section section-alt">
        <div className="wrap">
          <div className="academy-band">
            <LearnMiniArt />
            <div>
              <h2>You will be trained to work with AI, whatever your role</h2>
              <p>Every hire joins the CAID AI Academy: a four-level path with labs, mentors and paid certification time.</p>
            </div>
            <Link className="btn btn-ink" to="/ai-academy/team">See the Academy</Link>
          </div>
        </div>
      </section>

      <section className="section" id="roles">
        <div className="wrap">
          <div className="roles-head">
            <div>
              <h2>Open roles</h2>
              {!loading && jobs.length > 0 && (
                <p className="muted">{jobs.length} open {jobs.length === 1 ? 'role' : 'roles'}. Apply in two minutes with your resume.</p>
              )}
            </div>
            {jobs.length > 2 && (
              <div className="roles-filter" role="search">
                <input type="search" placeholder="Search roles" aria-label="Search roles" value={filter.q} onChange={setF('q')} />
                {departments.length > 1 && (
                  <select aria-label="Department" value={filter.department} onChange={setF('department')}>
                    <option value={ALL}>All departments</option>
                    {departments.map((d) => <option key={d}>{d}</option>)}
                  </select>
                )}
                {workModes.length > 1 && (
                  <select aria-label="Work mode" value={filter.workMode} onChange={setF('workMode')}>
                    <option value={ALL}>Any work mode</option>
                    {workModes.map((d) => <option key={d}>{d}</option>)}
                  </select>
                )}
              </div>
            )}
          </div>

          {loading && <p className="muted">Loading roles…</p>}
          {!loading && (error || jobs.length === 0) && (
            <div className="empty-roles">
              <p>
                {error ? "We couldn't load open roles right now." : 'No roles are open right now.'}{' '}
                Send your profile to <a href={`mailto:${SITE.careersEmail}`}>{SITE.careersEmail}</a> and
                we will get back to you, or keep it on file for the next opening.
              </p>
            </div>
          )}
          {!loading && jobs.length > 0 && shown.length === 0 && (
            <div className="empty-roles">
              <p>No roles match {filtering ? 'those filters' : 'yet'}. <button type="button" className="link-btn" onClick={() => setFilter({ q: '', department: ALL, workMode: ALL })}>Clear filters</button></p>
            </div>
          )}
          <div className="job-list">
            {shown.map((j) => (
              <JobCard key={j.id} job={j} onView={() => open(j)} onApply={() => open(j, true)} />
            ))}
          </div>
        </div>
      </section>

      {viewing && (
        <Modal
          title={applying && !doneName ? `Apply: ${viewing.title}` : viewing.title}
          onClose={close}
          footer={
            doneName ? <button className="btn btn-primary" onClick={close}>Done</button>
              : applying ? (
                <>
                  <button className="btn btn-ghost" onClick={() => setApplying(false)} disabled={sending}>Back to role</button>
                  <button className="btn btn-primary" type="submit" form="apply-form" disabled={sending}>
                    {sending ? 'Sending…' : 'Send application'}
                  </button>
                </>
              ) : <button className="btn btn-primary" onClick={() => setApplying(true)}>Apply for this role</button>
          }
        >
          {doneName ? (
            <div className="alert alert-ok" role="status">
              Thank you, {doneName.split(' ')[0]}. Your application for {viewing.title} is with our team.
              We read every application and reply within five working days.
            </div>
          ) : applying ? (
            <ApplyForm job={viewing} formId="apply-form" onSending={setSending} onDone={setDoneName} />
          ) : (
            <JobDetails job={viewing} />
          )}
        </Modal>
      )}
    </>
  );
}
