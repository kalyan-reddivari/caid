import { useEffect, useRef, useState } from 'react';
import SurfaceField from './SurfaceField.jsx';
import NetworkGlobe from './NetworkGlobe.jsx';

// WebGL (three.js) version of the hero globe. The prerendered page and
// visitors without WebGL, with reduced motion, or on small screens keep the Canvas 2D drawings; three.js
// loads on demand in the browser, so it never weighs on pages that do not use it.

function canUseWebGL(minWidth) {
  if (typeof window === 'undefined') return false;
  if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return false;
  if (minWidth && window.innerWidth < minWidth) return false;
  try {
    const c = document.createElement('canvas');
    return !!(c.getContext('webgl2') || c.getContext('webgl'));
  } catch (e) {
    return false;
  }
}

function useThreeScene(load, minWidth) {
  const ref = useRef(null);
  const [state, setState] = useState('fallback'); // fallback → loading → ready
  useEffect(() => {
    if (!canUseWebGL(minWidth)) return undefined;
    let cleanup = null;
    let cancelled = false;
    setState('loading');
    load().then((mount) => {
      if (cancelled || !ref.current) return;
      try {
        cleanup = mount(ref.current, { onReady: () => setState('ready') });
        setState((s) => (s === 'loading' ? 'ready' : s));
      } catch (e) {
        setState('fallback');
      }
    }).catch(() => setState('fallback'));
    return () => { cancelled = true; cleanup?.(); };
  }, [load, minWidth]);
  return [ref, state];
}

const loadGlobe = () => import('./three/GlobeScene.js').then((m) => m.mountGlobe);

export function GlobeHero() {
  const [ref, state] = useThreeScene(loadGlobe, 760);
  return (
    <div ref={ref} className={`globe-host is-${state}`} role="img"
      aria-label="A turning globe of business systems such as SAP, Salesforce and Workday, all connected through the CAID {Ai} core">
      {state !== 'ready' && <NetworkGlobe />}
    </div>
  );
}

// Page-hero backdrop on Services and Products: the same calm wireframe surface as the other
// inner pages (the earlier drifting node field was replaced in Dec 2026 as too busy).
export function NodeFieldBackdrop() {
  return (
    <div className="node-field" aria-hidden="true">
      <SurfaceField />
    </div>
  );
}
