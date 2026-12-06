import { useEffect, useRef, useState } from 'react';

// Fades and lifts its content into place the first time it scrolls into view.
// With reduced motion (or no IntersectionObserver) the content simply shows.
//
// The observer uses threshold 0, not a share of the element: a tall section (a long form on a phone)
// can never be 12% on screen, so a ratio threshold left it invisible after an anchor link such as
// /process#brief. Anything already on screen when the page opens is shown at once, and a safety timer
// shows everything after a short wait, so key content can never stay hidden.
export default function Reveal({ as: Tag = 'div', delay = 0, className = '', style, children, ...rest }) {
  const ref = useRef(null);
  const [seen, setSeen] = useState(false);

  useEffect(() => {
    const el = ref.current;
    if (!el) return undefined;
    if (typeof IntersectionObserver === 'undefined') {
      setSeen(true);
      return undefined;
    }
    const onScreen = () => {
      const r = el.getBoundingClientRect();
      return r.bottom > 0 && r.top < (window.innerHeight || document.documentElement.clientHeight);
    };
    if (onScreen()) {
      setSeen(true);
      return undefined;
    }
    const io = new IntersectionObserver(
      ([entry]) => {
        if (entry.isIntersecting) {
          setSeen(true);
          io.disconnect();
        }
      },
      { threshold: 0, rootMargin: '0px 0px -8% 0px' },
    );
    io.observe(el);
    // An anchor link can scroll the page after this effect runs; check again then.
    const recheck = () => { if (onScreen()) { setSeen(true); io.disconnect(); } };
    window.addEventListener('hashchange', recheck);
    const t1 = setTimeout(recheck, 350);
    const t2 = setTimeout(recheck, 1200);
    return () => {
      io.disconnect();
      window.removeEventListener('hashchange', recheck);
      clearTimeout(t1);
      clearTimeout(t2);
    };
  }, []);

  return (
    <Tag
      ref={ref}
      className={`reveal${seen ? ' is-in' : ''}${className ? ` ${className}` : ''}`}
      style={{ '--delay': `${delay}ms`, ...style }}
      {...rest}
    >
      {children}
    </Tag>
  );
}
