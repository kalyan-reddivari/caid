import { Fragment } from 'react';
import { Link } from 'react-router-dom';
import { IconTile } from '../../components/Icons.jsx';
import { AgentcraftArt, DryvaArt, OrbitwardArt, ProductsHeroArt, UnderwritArt } from '../../components/ProductGraphics.jsx';
import Reveal from '../../components/Reveal.jsx';
import UnderwritDemo from '../../components/UnderwritDemo.jsx';
import MediaClip from '../../components/MediaClip.jsx';
import MEDIA, { demoFor, hasMedia } from '../../media.js';
import { NodeFieldBackdrop } from '../../components/fx/ThreeScenes.jsx';
import { PIPELINE, PRODUCTS, countWord } from '../../content/products.js';

const ART = { underwrit: UnderwritArt, orbitward: OrbitwardArt, agentcraft: AgentcraftArt, dryva: DryvaArt };

// A product's demo video, under its drawing. Plays only when the visitor presses play, with sound.
function ProductDemo({ product, demo }) {
  return (
    <div className="wrap">
      <Reveal className="product-demo">
        <div className="product-demo-head">
          <span className="eyebrow">Watch the demo{demo.length ? ` · ${demo.length}` : ''}</span>
          <h3>{product.name} in action</h3>
        </div>
        <figure>
          <video controls playsInline preload="metadata" poster={demo.poster || undefined}
            style={{ aspectRatio: demo.ratio || '16 / 9' }} data-track={`product-demo:${product.id}`}>
            {demo.webm && <source src={demo.webm} type="video/webm" />}
            <source src={demo.src} type="video/mp4" />
            <a href={demo.src}>Download the {product.name} demo video</a>
          </video>
          {demo.caption && <figcaption className="small muted">{demo.caption}</figcaption>}
        </figure>
      </Reveal>
    </div>
  );
}

export default function Products() {
  return (
    <>
      <section className="page-hero has-art">
        <NodeFieldBackdrop />
        <div className="wrap">
          <div>
            <span className="eyebrow">Products</span>
            <h1>Software we build and run ourselves</h1>
            <p>
              Four products you can start with now: Underwrit approves and proves agent actions, Orbitward gives platform
              teams agents within guardrails, Agentcraft Studio designs agent workflows for free, and Dryva rehearses
              them against failures. {countWord(PIPELINE.length).replace(/^./, (c) => c.toUpperCase())} more, built on one shared platform, are in development.
            </p>
            <div className="hero-actions">
              {PRODUCTS.map((p, i) => (
                <a key={p.id} className={`btn ${i ? 'btn-ghost' : 'btn-primary'}`} href={`#${p.id}`}>{p.name}</a>
              ))}
              <a className="btn btn-ghost" href="#next">In development</a>
              <Link className="btn btn-ghost" to="/platform">How the stack works</Link>
            </div>
          </div>
          <div className="hero-art art-dark"><ProductsHeroArt /></div>
        </div>
      </section>

      <section className="section section-tight" aria-labelledby="chooser-h">
        <div className="wrap">
          <h2 id="chooser-h">Pick by the job</h2>
          <div className="table-scroll">
            <table className="product-chooser">
              <thead><tr><th scope="col">The job</th><th scope="col">Product</th><th scope="col">Status</th></tr></thead>
              <tbody>
                {PRODUCTS.map((p) => (
                  <tr key={p.id}>
                    <td>{p.job}</td>
                    <th scope="row"><a href={`#${p.id}`}>{p.name}</a></th>
                    <td><span className="pill info">{p.status}</span></td>
                  </tr>
                ))}
                <tr>
                  <td>Connect agents to SAP, Salesforce and Workday; retrieval; release tests; incidents; predictions; partner agents</td>
                  <th scope="row"><a href="#next">Six more products</a></th>
                  <td><span className="pill">In development</span></td>
                </tr>
              </tbody>
            </table>
          </div>
        </div>
      </section>

      {PRODUCTS.map((p, i) => (
        <Fragment key={p.id}>
        <section id={p.id} className={`section${i % 2 ? ' section-alt' : ''}`}>
          <div className={`wrap showcase${i % 2 ? ' flip' : ''}`}>
            <div className="showcase-copy">
              <Reveal>
                <div className="showcase-meta">
                  <span className="pill info">{p.category}</span>
                  <span className="status" data-state={p.state}>{p.status}</span>
                </div>
                <h2 className="showcase-name">{p.name}</h2>
                <p className="showcase-tagline">{p.tagline}</p>
                <p className="muted">{p.text}</p>
                <h3 className="showcase-label">Built for</h3>
                <div className="chips">{p.audience.map((a) => <span className="chip" key={a}>{a}</span>)}</div>
              </Reveal>

              <div className="showcase-features">
                {p.features.map((f, k) => (
                  <Reveal key={f.title} className="point" delay={(k % 2) * 90}>
                    <IconTile name={f.icon} tone={k % 2 ? 'amber' : 'teal'} />
                    <div>
                      <h3>{f.title}</h3>
                      <p>{f.text}</p>
                    </div>
                  </Reveal>
                ))}
              </div>

              {p.integrations && (
                <Reveal>
                  <h3 className="showcase-label">Works with</h3>
                  <div className="chips">{p.integrations.map((t) => <span className="chip mono" key={t}>{t}</span>)}</div>
                </Reveal>
              )}

              <Reveal className="showcase-actions">
                {p.url ? (
                  <>
                    <a className="btn btn-primary" href={p.url} target="_blank" rel="noopener noreferrer" data-track={`product-site:${p.id}`}>
                      {p.cta} <span aria-hidden="true">↗</span><span className="sr-only">(opens {p.url.replace('https://', '')} in a new tab)</span>
                    </a>
                    <Link className="btn btn-ghost" to={`/contact?interest=Products&product=${encodeURIComponent(p.name)}#book`} data-track={`product-talk:${p.id}`}>
                      Talk to us about {p.name}
                    </Link>
                  </>
                ) : (
                  <Link className="btn btn-primary" to={`/contact?interest=Products&product=${encodeURIComponent(p.name)}#book`} data-track={`product-talk:${p.id}`}>
                    {p.cta}
                  </Link>
                )}
                <span className="small muted">{p.note}</span>
              </Reveal>
            </div>

            <Reveal className="showcase-art art-dark" delay={120}>
              {(() => { const Art = ART[p.art]; return Art ? <Art /> : null; })()}
            </Reveal>
          </div>
          {demoFor(p.id) && <ProductDemo product={p} demo={demoFor(p.id)} />}
        </section>
        {p.id === 'underwrit' && (
          <section className="section section-ink uw-demo-section" id="try-underwrit">
            <div className="wrap uw-demo-wrap">
              <Reveal>
                <span className="eyebrow">Try it</span>
                <h2>Approve an agent action yourself</h2>
                <p className="muted">
                  An AI agent wants to refund a customer. Watch Underwrit hold it, approve or deny it as the first
                  approver, and see the signed record it keeps either way.
                </p>
              </Reveal>
              <UnderwritDemo />
            </div>
          </section>
        )}
        </Fragment>
      ))}

      <section id="next" className="section section-alt">
        <div className="wrap">
          <Reveal className="section-head">
            <div>
              <h2>In development</h2>
              <p className="muted">{countWord(PIPELINE.length).replace(/^./, (c) => c.toUpperCase())} products on one shared platform, built from the integration, platform and AI work we do for clients. None is for sale yet; design partners shape what ships first. <Link to="/platform#roadmap">See the roadmap</Link>.</p>
            </div>
          </Reveal>
          <div className="pipeline-cards">
            {PIPELINE.map((p, i) => (
              <Reveal as="article" key={p.id} id={p.id} className="feature-card pipeline-card" delay={(i % 3) * 120}>
                <div className="pipeline-head">
                  <IconTile name={p.icon} tone={p.tone || 'teal'} />
                  <div>
                    <h3>{p.name}</h3>
                    <span className="pill info">{p.category}</span>
                  </div>
                </div>
                <p className="pipeline-problem">{p.problem}</p>
                <p>{p.text}</p>
                <h4 className="pipeline-built">Working in our lab today</h4>
                <ul className="pipeline-list">{p.built.map((b) => <li key={b}>{b}</li>)}</ul>
                <div className="chips">{p.buyers.map((b) => <span className="chip" key={b}>{b}</span>)}</div>
                <span className="small muted">Target date (not a commitment): {p.ga}</span>
                <Link to={`/contact?interest=Products&product=${encodeURIComponent(p.name)}&topic=partner#book`} data-track={`product-partner:${p.id}`}>Become a design partner →</Link>
              </Reveal>
            ))}
          </div>
          {hasMedia(MEDIA.tradewireFlow) && (
            <Reveal className="video-feature video-split">
              <div>
                <span className="eyebrow">Tradewire in 18 seconds</span>
                <h3>Agents that work across company lines</h3>
                <p className="muted">Two companies sign one agreement. When one company&apos;s agent asks the other for work, the broker and the receiving company each check it, and both keep the same signed record.</p>
                <Link to="/contact?interest=Products&product=Tradewire&topic=partner#book" data-track="product-partner:tradewire-video">Become a Tradewire design partner →</Link>
              </div>
              <MediaClip {...MEDIA.tradewireFlow} alt="Animation: Acme and Northwind sign an agreement, Acme's agent opens an incident at Northwind through Tradewire, and both keep one signed record" />
            </Reveal>
          )}
        </div>
      </section>

      <section className="cta-band">
        <div className="wrap">
          <h2>Have a product idea of your own? We build those for clients too.</h2>
          <Link className="btn" to="/process">See how a project runs</Link>
        </div>
      </section>
    </>
  );
}
