import { Link } from 'react-router-dom';
import SITE from '../../site.config.js';
import Reveal from '../../components/Reveal.jsx';
import { IconTile } from '../../components/Icons.jsx';
import DotTerrain from '../../components/fx/DotTerrain.jsx';

// Trust center: what CAID can confirm today about security, privacy and compliance, and what it cannot.
// Every "In place" row must be true of how this site and CAID actually run. Anything not yet true stays
// "Not claimed" or "Not published" until there is evidence to link. Update REVIEWED whenever a row changes.
export const REVIEWED = '5 December 2026';

const STATUS = {
  yes: { label: 'In place', tone: 'good' },
  partial: { label: 'On request', tone: 'info' },
  no: { label: 'Not claimed', tone: 'muted' },
  unpublished: { label: 'Not published', tone: 'muted' },
};

// The confirmation table. Rows marked yes are checked against the site's code, its hosting and its policies.
const CONTROLS = [
  { area: 'Website and forms', item: 'Encrypted connections', status: 'yes',
    detail: 'Every page and form is served over HTTPS. Form data travels encrypted to our server functions.' },
  { area: 'Website and forms', item: 'Database access rules', status: 'yes',
    detail: 'Submissions are stored in a database with row-level security on every table, so the public site can add a request but not read anyone else\'s.' },
  { area: 'Website and forms', item: 'Secrets kept on the server', status: 'yes',
    detail: 'Database and email credentials live only in the hosting provider\'s encrypted environment settings, never in the website code.' },
  { area: 'Website and forms', item: 'Bot protection on forms', status: 'yes',
    detail: 'A hidden field that only automated tools fill in screens out spam before anything is saved.' },
  { area: 'Privacy', item: 'No selling or advertising use', status: 'yes',
    detail: 'We do not sell personal information or use it for advertising, and the site sets no advertising cookies.' },
  { area: 'Privacy', item: 'Access and deletion requests', status: 'yes',
    detail: 'Ask to see, correct or delete what we hold about you and we reply within 30 days.' },
  { area: 'Privacy', item: 'Retention limits', status: 'yes',
    detail: 'Inquiries and briefs are kept up to two years after the last conversation; job applications up to one year.' },
  { area: 'Client work', item: 'Non-disclosure agreement', status: 'partial',
    detail: 'We sign your NDA, or ours, before you share anything sensitive.' },
  { area: 'Client work', item: 'AI tools that don\'t train on your data', status: 'yes',
    detail: 'We use enterprise AI tools with no training on client data, from a reviewed list agreed with each client.' },
  { area: 'Client work', item: 'Work inside your environment', status: 'partial',
    detail: 'Sensitive work can run inside your own cloud tenancy, under your identity and logging.' },
  { area: 'Client work', item: 'Ownership of deliverables', status: 'yes',
    detail: 'Custom code, specifications and documents we write for you are yours once invoices are paid. Third-party components keep their own licences.' },
  { area: 'Certifications and audits', item: 'SOC 2 report', status: 'no',
    detail: 'CAID does not hold a SOC 2 report today. Our products help you produce evidence for your own audits; that is not a CAID certification.' },
  { area: 'Certifications and audits', item: 'ISO 27001 or ISO 42001 certificate', status: 'no',
    detail: 'CAID is not certified to either standard today.' },
  { area: 'Certifications and audits', item: 'HIPAA', status: 'no',
    detail: 'We do not process protected health information through this website. Please do not send health data through our forms.' },
  { area: 'Certifications and audits', item: 'EU AI Act conformity', status: 'no',
    detail: 'We make no conformity claim. Our governance products are built to help you keep the records the Act asks for.' },
  { area: 'Certifications and audits', item: 'Third-party penetration test', status: 'unpublished',
    detail: 'No external test report is published here. Ask us about the security testing of a specific product.' },
];

// Service providers that process data submitted through this website.
const SUBPROCESSORS = [
  { name: 'Vercel', purpose: 'Hosts the website and runs the form functions', data: 'Form submissions in transit, standard request logs' },
  { name: 'Supabase', purpose: 'Database for inquiries, project briefs, job applications and admin sign-in', data: 'What you enter in our forms, resumes' },
  { name: 'Namecheap Private Email', purpose: 'Sends form submissions to our team mailbox', data: 'What you enter in our forms' },
];

// How the products themselves protect what they touch. Each line restates a feature described on the Products page.
const PRODUCT_SECURITY = [
  { icon: 'shield', name: 'Underwrit', text: 'Checks every agent tool call against policy before it runs, holds risky ones for named approvers, and seals each decision in a hash-chained, signed record that can be verified offline.' },
  { icon: 'lock', name: 'Orbitward', text: 'Every agent action is checked for identity, permission, policy and scope, then allowed, held for review or refused, with an evidence record for each decision.' },
  { icon: 'app', name: 'Agentcraft Studio', text: 'Runs on your own machine. Every live HTTP or MCP action waits for approval, with its destination and arguments shown.' },
  { icon: 'flask', name: 'Dryva', text: 'Your adapter code runs in a bounded Docker runner, against synthetic systems, so rehearsals never touch production.' },
];

export default function TrustCenter() {
  const groups = [...new Set(CONTROLS.map((c) => c.area))];
  return (
    <>
      <section className="page-hero">
        <DotTerrain />
        <div className="wrap">
          <span className="eyebrow">Trust center</span>
          <h1>What we can confirm, and what we can't yet</h1>
          <p>
            Security, privacy and compliance at {SITE.legalName}, stated plainly. Every item below is marked as in place,
            available on request, or not claimed, so your security review starts from facts.
          </p>
          <p className="small muted">Last reviewed {REVIEWED}</p>
          <div className="hero-actions">
            <Link className="btn btn-primary" to="/contact?interest=Security%20review#book" data-track="trust:request">Request a security review</Link>
            <a className="btn btn-ghost" href="#report">Report a security issue</a>
          </div>
        </div>
      </section>

      <section className="section">
        <div className="wrap">
          <Reveal className="section-head">
            <div>
              <h2>Confirmation status</h2>
              <p className="muted">
                <span className="pill good">In place</span> confirmed today ·{' '}
                <span className="pill info">On request</span> available for an engagement ·{' '}
                <span className="pill muted">Not claimed</span> we do not hold it today ·{' '}
                <span className="pill muted">Not published</span> no report to share here
              </p>
            </div>
          </Reveal>
          {groups.map((g) => (
            <div key={g} className="trust-group">
              <h3>{g}</h3>
              <div className="table-scroll">
                <table className="trust-table">
                  <thead><tr><th scope="col">Item</th><th scope="col">Status</th><th scope="col">Detail</th></tr></thead>
                  <tbody>
                    {CONTROLS.filter((c) => c.area === g).map((c) => (
                      <tr key={c.item}>
                        <th scope="row">{c.item}</th>
                        <td><span className={`pill ${STATUS[c.status].tone}`}>{STATUS[c.status].label}</span></td>
                        <td>{c.detail}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          ))}
        </div>
      </section>

      <section className="section section-alt">
        <div className="wrap">
          <Reveal className="section-head">
            <div>
              <h2>How our products protect what they touch</h2>
              <p className="muted">Governance is what we sell, so it is built into each product. <Link to="/products">See all products</Link>.</p>
            </div>
          </Reveal>
          <div className="core-services">
            {PRODUCT_SECURITY.map((p, i) => (
              <Reveal as="article" key={p.name} className="core-service" delay={(i % 4) * 90}>
                <IconTile name={p.icon} />
                <h3>{p.name}</h3>
                <p className="muted">{p.text}</p>
              </Reveal>
            ))}
          </div>
          <p className="small muted trust-note">Underwrit and Orbitward also publish their own terms on underwrit.io and orbitward.ai.</p>
        </div>
      </section>

      <section className="section">
        <div className="wrap">
          <Reveal className="section-head">
            <div>
              <h2>Service providers for this website</h2>
              <p className="muted">The companies that process what you submit through caid-us.com. Client engagements use the providers agreed in each contract.</p>
            </div>
          </Reveal>
          <div className="table-scroll">
            <table className="trust-table">
              <thead><tr><th scope="col">Provider</th><th scope="col">What it does for us</th><th scope="col">Data involved</th></tr></thead>
              <tbody>
                {SUBPROCESSORS.map((s) => (
                  <tr key={s.name}><th scope="row">{s.name}</th><td>{s.purpose}</td><td>{s.data}</td></tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      </section>

      <section className="section section-alt" id="report">
        <div className="wrap trust-cols">
          <Reveal>
            <h2>Report a security issue</h2>
            <p>
              Found a vulnerability in this website or one of our products? Email{' '}
              <a href={`mailto:${SITE.email}?subject=${encodeURIComponent('Security report')}`}>{SITE.email}</a> with
              "Security report" in the subject, the steps to reproduce it, and how to reach you. Please don't access
              other people's data or disrupt the service while testing. A person replies within one business day.
            </p>
            <p className="small muted">Machine-readable contact details: <a href="/.well-known/security.txt">/.well-known/security.txt</a></p>
          </Reveal>
          <Reveal delay={120}>
            <h2>Security reviews and questionnaires</h2>
            <p>
              Send us your vendor questionnaire, or ask for a call with the person who will run your engagement.
              We answer from this page and from how we run the work, and we say so when something is not in place.
            </p>
            <Link className="btn btn-primary" to="/contact?interest=Security%20review#book" data-track="trust:review">Request a security review</Link>
            <p className="small muted">Related: <Link to="/privacy">Privacy policy</Link> · <Link to="/terms">Terms of use</Link></p>
          </Reveal>
        </div>
      </section>
    </>
  );
}
