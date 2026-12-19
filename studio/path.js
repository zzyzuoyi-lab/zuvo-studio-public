// Custom shape outlines (shape: 'custom'). A path is a small SVG-path subset in a
// 0..1000 box that stretches to the element's frame: M x y, L x y, C x1 y1 x2 y2 x y,
// Q x1 y1 x y, Z. Shared by validation (deck.js), the Studio renderer and the PPTX
// exporter (native custGeom), so an imported PowerPoint freeform stays an editable
// vector shape end to end.

export const PATH_BOX = 1000;
const ARGS = { M: 2, L: 2, C: 6, Q: 4, Z: 0 };

// -> [{cmd, args:number[]}] or throws Error with a short reason.
export function parsePath(d) {
  if (typeof d !== 'string' || !d.trim()) throw new Error('path must be a non-empty string');
  if (d.length > 300000) throw new Error('path too long (max 300000 chars)');
  const tokens = d.match(/[MLCQZ]|-?(?:\d+\.?\d*|\.\d+)(?:e-?\d+)?|\S/gi) || [];
  const out = [];
  let i = 0;
  while (i < tokens.length) {
    const cmd = tokens[i++].toUpperCase();
    if (!(cmd in ARGS)) throw new Error(`unexpected "${cmd}" in path (allowed: M L C Q Z)`);
    if (!out.length && cmd !== 'M') throw new Error('path must start with M');
    const n = ARGS[cmd];
    const args = [];
    for (let k = 0; k < n; k++) {
      const v = Number(tokens[i++]);
      if (!Number.isFinite(v) || v < -PATH_BOX * 4 || v > PATH_BOX * 5) throw new Error(`bad number after ${cmd} in path`);
      args.push(v);
    }
    out.push({ cmd, args });
    if (out.length > 30000) throw new Error('path has too many segments (max 30000)');
  }
  return out;
}

// ---- motion paths (motion.effect 'move' with `path`) --------------------------
// A motion path is the same M/L/C/Q subset in stage px, relative to where the
// element starts (the first point is the origin). Q is raised to C so PowerPoint
// (animMotion: M L C only) and the Studio sample the same curve.
export function motionSegments(d) {
  const cmds = parsePath(d);
  const [x0, y0] = cmds[0].args;
  const segs = [];
  let cx = 0, cy = 0, sx = 0, sy = 0;
  for (const { cmd, args: a } of cmds) {
    const p = (i) => [a[i] - x0, a[i + 1] - y0];
    if (cmd === 'M') { [cx, cy] = p(0); [sx, sy] = [cx, cy]; continue; }
    if (cmd === 'L') { const [x, y] = p(0); segs.push({ k: 'L', pts: [[cx, cy], [x, y]] }); [cx, cy] = [x, y]; }
    else if (cmd === 'C') { const q = [p(0), p(2), p(4)]; segs.push({ k: 'C', pts: [[cx, cy], ...q] }); [cx, cy] = q[2]; }
    else if (cmd === 'Q') { const [qx, qy] = p(0), [x, y] = p(2); segs.push({ k: 'C', pts: [[cx, cy], [cx + (2 / 3) * (qx - cx), cy + (2 / 3) * (qy - cy)], [x + (2 / 3) * (qx - x), y + (2 / 3) * (qy - y)], [x, y]] }); [cx, cy] = [x, y]; }
    else if (cmd === 'Z') { segs.push({ k: 'L', pts: [[cx, cy], [sx, sy]] }); [cx, cy] = [sx, sy]; }
  }
  return segs;
}
const segPoint = (s, t) => {
  if (s.k === 'L') { const [[ax, ay], [bx, by]] = s.pts; return [ax + (bx - ax) * t, ay + (by - ay) * t]; }
  const [[ax, ay], [bx, by], [cx, cy], [dx, dy]] = s.pts, u = 1 - t;
  return [u * u * u * ax + 3 * u * u * t * bx + 3 * u * t * t * cx + t * t * t * dx, u * u * u * ay + 3 * u * u * t * by + 3 * u * t * t * cy + t * t * t * dy];
};
/** Point at fraction p (0..1) of the path's arc length, relative to its start. */
export function motionPathSampler(d) {
  const segs = motionSegments(d), pts = [[0, 0]], len = [0];
  for (const s of segs) for (let i = 1; i <= 24; i++) {
    const q = segPoint(s, i / 24), [px, py] = pts[pts.length - 1];
    pts.push(q); len.push(len[len.length - 1] + Math.hypot(q[0] - px, q[1] - py));
  }
  const total = len[len.length - 1];
  return (p) => {
    if (!(total > 0)) return pts[pts.length - 1];
    const L = Math.min(1, Math.max(0, p)) * total;
    let i = 1; while (i < len.length - 1 && len[i] < L) i++;
    const f = (L - len[i - 1]) / Math.max(1e-9, len[i] - len[i - 1]);
    return [pts[i - 1][0] + (pts[i][0] - pts[i - 1][0]) * f, pts[i - 1][1] + (pts[i][1] - pts[i - 1][1]) * f];
  };
}
/** End offset of a motion path. */
export function motionPathEnd(d) { const segs = motionSegments(d); const s = segs[segs.length - 1]; return s ? s.pts[s.pts.length - 1] : [0, 0]; }

// Path in box units -> SVG d in element px.
export function pathToSvg(d, w, h) {
  const sx = w / PATH_BOX, sy = h / PATH_BOX;
  return parsePath(d).map(({ cmd, args }) => cmd + args.map((v, i) => +(i % 2 ? v * sy : v * sx).toFixed(2)).join(' ')).join(' ');
}

// Path in box units -> PptxGenJS custGeom points (inches, relative to the shape box).
export function pathToPptxPoints(d, wIn, hIn) {
  const X = (v) => +(v / PATH_BOX * wIn).toFixed(4), Y = (v) => +(v / PATH_BOX * hIn).toFixed(4);
  return parsePath(d).map(({ cmd, args: a }) => {
    if (cmd === 'M') return { x: X(a[0]), y: Y(a[1]), moveTo: true };
    if (cmd === 'L') return { x: X(a[0]), y: Y(a[1]) };
    if (cmd === 'C') return { x: X(a[4]), y: Y(a[5]), curve: { type: 'cubic', x1: X(a[0]), y1: Y(a[1]), x2: X(a[2]), y2: Y(a[3]) } };
    if (cmd === 'Q') return { x: X(a[2]), y: Y(a[3]), curve: { type: 'quadratic', x1: X(a[0]), y1: Y(a[1]) } };
    return { close: true };
  });
}
