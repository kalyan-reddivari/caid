import { useCallback, useRef } from 'react';
import useCanvasLoop from './useCanvasLoop.js';

// Page header backdrop: a smooth wireframe surface seen in perspective, drawn as fine contour
// lines with a sparse cross-grid. It swells very slowly (one cycle takes about half a minute),
// has no particles and does not react to the pointer, so it reads as calm depth behind the copy.

export default function SurfaceField({ tone = 'light' }) {
  const ref = useRef(null);

  const setup = useCallback((state) => {
    const ROWS = 30;
    const COLS = 90;
    const line = tone === 'dark' ? [190, 215, 235] : [14, 92, 104];
    const pts = Array.from({ length: ROWS }, () => new Float32Array(COLS * 2));

    const height = (x, z, time) =>
      Math.sin(x * 0.55 + time) * 0.28
      + Math.cos(z * 0.9 - time * 0.7) * 0.22
      + Math.sin((x + z) * 0.35 + time * 0.5) * 0.18;

    return (ctx) => {
      const { w, h, t } = state;
      ctx.clearRect(0, 0, w, h);
      const time = t * 0.00021; // slow swell
      const horizon = h * 0.1;
      const f = 1.5;

      for (let r = 0; r < ROWS; r += 1) {
        const depth = r / (ROWS - 1); // 0 far, 1 near
        const z = 5.2 - depth * 3.4; // keep the nearest row well back from the camera
        const s = f / z;
        const row = pts[r];
        for (let c = 0; c < COLS; c += 1) {
          const u = c / (COLS - 1) - 0.5;
          const xw = u * 16;
          const yw = height(xw, z, time);
          row[c * 2] = w / 2 + xw * s * (w / 9);
          row[c * 2 + 1] = horizon + (1.35 - yw * 0.5) * s * (h * 0.5);
        }
      }

      ctx.lineWidth = 1;
      ctx.lineJoin = 'round';
      // Contour lines, fading in with nearness.
      for (let r = 0; r < ROWS; r += 1) {
        const depth = r / (ROWS - 1);
        const row = pts[r];
        ctx.strokeStyle = `rgba(${line[0]},${line[1]},${line[2]},${0.04 + depth * 0.2})`;
        ctx.beginPath();
        ctx.moveTo(row[0], row[1]);
        for (let c = 1; c < COLS; c += 1) ctx.lineTo(row[c * 2], row[c * 2 + 1]);
        ctx.stroke();
      }
      // Sparse cross-grid so the surface reads as a solid 3D form.
      ctx.strokeStyle = `rgba(${line[0]},${line[1]},${line[2]},0.07)`;
      ctx.beginPath();
      for (let c = 0; c < COLS; c += 4) {
        ctx.moveTo(pts[0][c * 2], pts[0][c * 2 + 1]);
        for (let r = 1; r < ROWS; r += 1) ctx.lineTo(pts[r][c * 2], pts[r][c * 2 + 1]);
      }
      ctx.stroke();
    };
  }, [tone]);

  useCanvasLoop(ref, setup);
  return <canvas ref={ref} className="surface-field" aria-hidden="true" />;
}
