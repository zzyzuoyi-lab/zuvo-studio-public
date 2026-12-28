import { settings, chartProblem, isPart, isXY, kinds, extent, bridgeData } from './chart-model.js';

const esc = (s) =>
  String(s).replace(
    /[&<>"']/g,
    (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&apos;' })[c],
  );
const clamp = (n, min, max) => Math.max(min, Math.min(max, n));
const measure = (s, f) =>
  Array.from(String(s)).reduce(
    (w, c) => w + (c.charCodeAt(0) > 255 ? 1.03 : /[MW%]/.test(c) ? 0.94 : 0.61) * f,
    0,
  );
const formatMean = (n) =>
  Math.abs(n) < 0.0001 ? fmt(n) : fmt(+n.toFixed(Math.max(1, 1 - Math.floor(Math.log10(Math.abs(n))))));
const fmt = (n) =>
  Math.abs(n) >= 1e7 || (Math.abs(n) > 0 && Math.abs(n) < 0.0001)
    ? n.toExponential(2)
    : Number(n.toPrecision(9)).toLocaleString('en-US', { maximumFractionDigits: 7 });
const cut = (s, limit, f) => {
  let a = Array.from(String(s));
  if (measure(s, f) <= limit) return s;
  while (a.length && measure(a.join('') + '…', f) > limit) a.pop();
  return a.join('') + '…';
};
export const mix = (a, b, t) =>
  [0, 2, 4]
    .map((i) =>
      Math.round(parseInt(a.slice(i, i + 2), 16) * (1 - t) + parseInt(b.slice(i, i + 2), 16) * t)
        .toString(16)
        .padStart(2, '0'),
    )
    .join('');
export function rankColor(el, index) {
  const s = settings(el),
    v = el.series[0].values;
  const rank = v.filter((n) => n > v[index]).length;
  if (el.highlight != null)
    return index === el.highlight ? s.colors[0] : mix(s.colors[1] || s.colors[0], s.paper, 0.36);
  if (el.colors?.length) return s.colors[index % s.colors.length];
  if (s.gridMode === 'edge') return rank===0?s.colors[0]:mix(s.colors[0],s.paper,.19+.39*rank/Math.max(1,v.length-1));
  if (s.gridMode === 'ticks') return s.colors[0];
  if (s.gridMode === 'none') return rank===0?s.colors[0]:mix(s.colors[1],s.paper,.18+rank*.4/Math.max(v.length-1,1));
  if (s.gridMode === 'mean') return rank===0?s.colors[0]:mix(s.colors[0],s.paper,.23+rank*.34/Math.max(v.length-1,1));
  return rank === 0 ? s.colors[0] : mix(s.colors[1], s.colors[3], rank / Math.max(v.length - 1, 1));
}
export function scaleFor(values, zero = true, low, high, count = 4) {
  let lo = Math.min(...values),
    hi = Math.max(...values);
  if (zero) {
    lo = Math.min(0, lo);
    hi = Math.max(0, hi);
  } else {
    const pad = (hi - lo || Math.abs(hi) || 1) * 0.1;
    lo -= pad;
    hi += pad;
  }
  if (lo === hi) hi = lo + 1;
  const raw = (hi - lo) / count,
    p = 10 ** Math.floor(Math.log10(raw)),
    step = ([1, 2, 2.5, 5, 10].find((d) => d >= raw / p) || 10) * p;
  const clean = (x) => +x.toPrecision(15);
  lo = low ?? clean(Math.floor(lo / step + 1e-10) * step);
  hi = high ?? clean(Math.ceil(hi / step - 1e-10) * step);
  if (hi <= lo) hi = lo + step;
  const unit = high != null || low != null ? (hi - lo) / count : step;
  const ticks = Array.from({ length: Math.max(2, Math.min(12, Math.round((hi - lo) / unit) + 1)) }, (_, i) =>
    clean(lo + i * unit),
  );
  return { lo, hi, step: unit, ticks, at: (v) => (v - lo) / (hi - lo) };
}
export function chartRange(e) {
  const values = extent(e);
  return scaleFor(values, e.chartType !== 'line' && !isXY(e.chartType), e.yMin, e.yMax);
}
export function percentLabels(values) {
  const total = values.reduce((a, b) => a + b, 0),
    raw = values.map((x) => (x / total) * 1000),
    ints = raw.map(Math.floor);
  const order = raw.map((v, i) => [v - ints[i], i]).sort((a, b) => b[0] - a[0]);
  for (let n = 0, nLeft = 1000 - ints.reduce((a, b) => a + b, 0); n < nLeft; n++) ints[order[n][1]]++;
  return ints.map((v, i) => (v === 0 && values[i] > 0 ? '<0.1%' : v / 10 + '%'));
}
// Geometry stays independent of SVG serialisation so tests can inspect coordinates and scales.
export function chartScene(e, fixedRange=null) {
  const issue = chartProblem(e);
  if (issue) throw Error(issue);
  const s = settings(e),
    k = e.chartType,
    c = e.categories,
    ss = e.series,
    m = ss.length,
    n = c.length;
  const W = Math.max(e.w || 900, 1),
    H = Math.max(e.h || 520, 1),
    ratio = clamp(W/H,0.12,12);
  // The drawing surface follows the actual chart frame, including tall and
  // extra-wide formats. Text and symbols stay undistorted.
  const h = Math.max(520,300/ratio),
    w = h * ratio,
    unit = Math.min(w / 900, 1),
    f = clamp(((e.fontSize || Math.min(W, H * 1.8) * 0.022) * h) / H, 13, 38);
  const small = w < 550,
    pad = Math.min(w * s.pad, 54),
    dark = s.gridMode === 'dash',
    press = s.gridMode === 'edge',
    lab = s.gridMode === 'ticks',
    plain = s.gridMode === 'none',
    air = s.gridMode === 'mean';
  const handles=[];
  const marks = [],
    palette = s.colors,
    colors = (i) => palette[i % palette.length];
  const tx = (x, y, t, size = f, color = s.ink, anchor = 'start', weight = 400, font = s.face, limit = w) => {
    if (t !== undefined && t !== null && String(t) !== '')
      marks.push({
        tag: 'text',
        x,
        y,
        t: cut(t, limit, size),
        full: String(t),
        size,
        color,
        anchor,
        weight,
        font,
      });
  };
  const rect = (x, y, width, height, color, r = 0, opacity = 1, end = null) => {
    if (width > 0 && height > 0)
      marks.push({ tag: 'rect', x, y, width, height, color, r: Math.min(r, width / 2, height / 2), opacity, end });
  };
  const line = (x, y, x2, y2, color = s.grid, width = 1, dash = '') =>
    marks.push({ tag: 'line', x, y, x2, y2, color, width, dash });
  const dot = (x, y, r, color, stroke = 'none', width = 0, opacity = 1) =>
    marks.push({ tag: 'circle', x, y, r, color, stroke, width, opacity });
  const path = (d, color, stroke = 'none', width = 0, opacity = 1, dash = '') =>
    marks.push({ tag: 'path', d, color, stroke, width, opacity, dash });
  const numeric = (x, y, t, size = f, color = s.ink, anchor = 'start', weight = 500, limit = w) =>
    tx(x, y, t, size, color, anchor, weight, s.numerals, limit);
  const values = e.showValues !== false,
    legend = e.showLegend ?? (m > 1 || isPart(k));
  rect(0, 0, w, h, s.paper);
  const title = e.title || '',
    caption = e.unit || '',
    titleSize = Math.min(f * s.headline, 42, Math.max(19, w * 0.063));
  const marginY = small ? 32 : 42;
  const unitW = caption ? Math.min(w * 0.49, measure(caption, f) + 20) : 0;
  const titleInset=title&&(air||dark)?17:0;
  if(title){
    if(air)rect(pad,marginY-titleSize*.44,5,titleSize*.88,colors(0),2.5);
    if(dark){
      rect(pad,marginY-titleSize*.42,5,titleSize*.43,colors(0),1);
      rect(pad,marginY+4,5,titleSize*.36,colors(1),1);
    }
    if(press)line(pad,marginY+titleSize*.8,w-pad,marginY+titleSize*.8,s.ink,1.4);
    if(plain)line(pad,marginY+titleSize*.8,w-pad,marginY+titleSize*.8,s.ink,2.4);
  }
  tx(pad+titleInset,marginY,title,titleSize,s.ink,'start',s.weight,s.display,w-pad*2-unitW-titleInset-10);
  const badge=caption&&(air||dark);
  if(badge)rect(w-pad-unitW,marginY-f*.81,unitW,f*1.65,mix(colors(0),s.paper,dark?.86:.92),f*.76);
  tx(w-pad-(badge?unitW/2:0),marginY+1,caption,f*.87,badge?(dark?colors(0):s.ink):s.muted,
    badge?'middle':'end',badge?550:400,s.face,unitW-(badge?13:0));
  let top=title||caption?marginY+titleSize*.72+(press||plain?32:22):32,
      bottom=h-36;
  const key = (x, y, i, t, width) => {
    if (lab || k === 'line') {
      line(x, y, x + 21, y, colors(i), 2.5, lab && i % 2 ? '6 4' : '');
      dot(x + 10, y, 3.2, s.paper, colors(i), 1.9);
    } else rect(x, y - 5, 16, 10, colors(i), dark ? 0 : 4);
    tx(x + 28, y, t, f * 0.89, s.muted, 'start', 400, s.face, width - 30);
  };
  if (legend && !isPart(k) && k !== 'waterfall') {
    const cols = Math.max(1, Math.min(m, Math.floor((w - 2 * pad) / Math.max(105, f * 6)))),
      rows = Math.ceil(m / cols);
    const step = Math.max(21, f * 1.35),
      space = step * rows + 10,
      above = s.legend !== 'bottom';
    const span = Math.min((w - 2 * pad) / cols, Math.max(...ss.map((a) => measure(a.name, f * 0.89))) + 68);
    const x = above ? pad : (w - span * cols) / 2;
    ss.forEach((a, i) =>
      key(
        x + (i % cols) * span,
        (above ? top + 7 : bottom - space + 18) + Math.floor(i / cols) * step,
        i,
        a.name,
        span - 6,
      ),
    );
    if (above) top += space;
    else bottom -= space;
  }
  if (isPart(k)) {
    const a = ss[0].values,
      total = a.reduce((p, q) => p + q, 0),
      per = percentLabels(a),
      compact = small || (dark && n <= 6 && w<740);
    const cols = compact && !small ? (n === 4 ? 2 : Math.min(3, n)) : 1;
    const rows = Math.ceil(n / cols);
    const perH = Math.max(17, Math.min(59, (bottom - top - 8) / (rows + (compact ? 4.7 : 0))));
    const space = legend && compact ? Math.min(185, rows * perH + 17) : 0;
    const cw = legend && !compact ? (w - 2 * pad) * 0.5 : w - 2 * pad;
    const r = Math.min(cw * 0.45, (bottom - top - space) * 0.465),
      cx = pad + cw / 2,
      cy = (top + bottom - space) / 2;
    const q = k === 'pie' ? 0 : (r * s.hole) / 100,
      major = a.indexOf(Math.max(...a));
    if(dark&&q)dot(cx,cy,r+8,'none',s.grid,1.2);
    let start = -Math.PI / 2;
    a.forEach((v, i) => {
      if (!v) return;
      const end = start + (v / total) * 2 * Math.PI,
        large = end - start > Math.PI ? 1 : 0,
        mid = (start + end) / 2;
      const pt = (r, t) => [cx + Math.cos(t) * r, cy + Math.sin(t) * r].join(' ');
      if (v === total) {
        dot(cx, cy, r, colors(i));
        if (q) dot(cx, cy, q, s.paper);
      } else {
        const arc =
          'M ' +
          pt(r, start) +
          ' A ' +
          r +
          ' ' +
          r +
          ' 0 ' +
          large +
          ' 1 ' +
          pt(r, end) +
          ' ' +
          (q
            ? 'L ' + pt(q, end) + ' A ' + q + ' ' + q + ' 0 ' + large + ' 0 ' + pt(q, start)
            : 'L ' + cx + ' ' + cy) +
          ' Z';
        path(arc, colors(i), s.paper, n>8?1:plain?1:air?5:dark?3:2);
      }
      if (
        values &&
        (!legend || (!q && v / total > 0.165 && !compact)) &&
        v / total > 0.113 &&
        r > 85 &&
        (q === 0 || r - q > f * 1.25)
      ) {
        const pos = q ? (r + q) / 2 : r * 0.665;
        const rgb = colors(i)
          .match(/../g)
          .map((x) => parseInt(x, 16));
        numeric(
          cx + pos * Math.cos(mid),
          cy + pos * Math.sin(mid),
          per[i],
          Math.min(f, r * 0.13),
          rgb[0] * 0.299 + rgb[1] * 0.587 + rgb[2] * 0.114 > 151 ? '172536' : 'FFFFFF',
          'middle',
          600,
        );
      }
      handles.push({i,j:0,x:cx+Math.cos(mid)*(q+r)/2,y:cy+Math.sin(mid)*(q+r)/2,dx:0,dy:-Math.max(...a)/Math.max(1,r),min:0});
      start = end;
    });
    if (q && q > 30 && values) {
      const amount = air || lab ? fmt(total) : per[major];
      const sz = Math.min(q * 0.56, (1.65 * q) / measure(amount, 1));
      numeric(cx, cy - q * 0.13, amount, sz, s.ink, 'middle', 600);
      tx(
        cx,
        cy + q * 0.455,
        air || lab ? '合计' : c[major],
        Math.min(f * 0.91, q * 0.24),
        s.muted,
        'middle',
        400,
        s.face,
        q * 1.52,
      );
    }
    if (legend) {
      const sy = compact ? bottom - space + 12 : cy - (Math.min(perH, 55) * (n - 1)) / 2;
      const dy = compact ? (space - 8) / rows : Math.min(perH, 55);
      const half = compact ? (w - 2 * pad) / cols : w - 2 * pad - cw - 23;
      const lf = Math.max(6, Math.min(f, dy * 0.54, half * 0.095));
      for (let i = 0; i < n; i++) {
        const x = compact ? pad + (i % cols) * half : pad + cw + 23,
          y = sy + Math.floor(i / cols) * dy;
        const stop = x + half - (compact && cols > 1 ? Math.min(44, half * 0.18) : 0);
        if (dy > 35 && !compact && i) line(x, y - dy / 2, stop, y - dy / 2);
        if(!compact&&dy>=45&&(air||dark||press)){
          const width=half-2,yy=y+dy*.29;
          rect(x,yy,width,3,s.grid,1.5);
          rect(x,yy,width*(a[i]/total),3,colors(i),1.5);
        }
        if (plain || lab) rect(x, y - lf * 0.32, lf * 0.64, lf * 0.64, colors(i));
        else dot(x + lf * 0.33, y, lf * 0.32, colors(i));
        tx(
          x + lf * 1.25,
          y,
          c[i],
          lf,
          s.ink,
          'start',
          400,
          s.face,
          Math.max(1, half - (values ? (compact ? lf * 6.4 + half * 0.12 : half * 0.54) : lf * 2)),
        );
        if (values) {
          if (!compact && half > 268)
            numeric(stop - half * 0.29, y, fmt(a[i]), lf * 0.9, s.muted, 'end', 400, half * 0.23);
          numeric(stop, y, per[i], lf, i === major ? s.ink : s.muted, 'end', i === major ? 650 : 450, half * 0.4);
        }
      }
    }
    return { w, h, marks, handles };
  }
  const range = fixedRange||chartRange(e),
    { ticks, at } = range;
  const spanValue=range.hi-range.lo;
  const trace=(i,j,x,y,dx,dy,min)=>handles.push({i,j,x,y,dx,dy,min});
  if (k === 'radar') {
    const radius = Math.min(w * 0.321, (bottom - top) * 0.418),
      cx = w / 2,
      cy = (top + bottom) / 2;
    const point = (i, len) => [
      cx + len * Math.sin((2 * Math.PI * i) / n),
      cy - len * Math.cos((2 * Math.PI * i) / n),
    ];
    const poly = (points) => points.map((v, i) => (i ? 'L' : 'M') + v.join(' ')).join(' ') + ' Z';
    if(!lab&&!plain){
      for(let r=ticks.length-1;r>0;r-=2){
        const points=c.map((_,i)=>point(i,radius*at(ticks[r])));
        path(poly(points),mix(colors(0),s.paper,dark?.94:.965),'none',0,1);
        if(r>1)path(poly(c.map((_,i)=>point(i,radius*at(ticks[r-1])))),s.paper,'none',0,1);
      }
    }
    for (const tick of ticks.slice(1)) {
      const r = radius * at(tick);
      path(poly(c.map((_, i) => point(i, r))), 'none', s.grid, 1.2, 1, dark ? '3 4' : '');
      numeric(cx + 7, cy - r + 8, fmt(tick), f * 0.65, s.muted);
    }
    c.forEach((title, i) => {
      const [a, b] = point(i, radius),
        [x, y] = point(i, radius + 23);
      line(cx, cy, a, b, s.grid, 1);
      const anchor = Math.abs(x - cx) < 1 ? 'middle' : x < cx ? 'end' : 'start';
      tx(
        x,
        y,
        title,
        f * 0.94,
        s.ink,
        anchor,
        450,
        s.face,
        anchor === 'middle' ? w * 0.36 : Math.min(x, w - x) - 4,
      );
    });
    ss.forEach((a, j) => {
      const coords = a.values.map((v, i) => point(i, radius * at(v)));
      path(poly(coords), colors(j), 'none', 0, lab ? 0.045 : dark ? 0.15 : 0.115);
      path(poly(coords), 'none', colors(j), s.stroke, 1, lab && j % 2 ? '7 4' : '');
      coords.forEach(([x, y], i) => {
        const angle=2*Math.PI*i/n;
        trace(i,j,x,y,spanValue*Math.sin(angle)/radius,-spanValue*Math.cos(angle)/radius,0);
        if (lab && j % 2) rect(x - 3.4, y - 3.4, 6.8, 6.8, colors(j));
        else dot(x, y, s.marker, s.paper, colors(j), 2);
        if (values && m === 1 && n < 10 && a.values[i] > range.hi * 0.33)
          numeric(x + (x < cx ? -14 : 14), y + 10, fmt(a.values[i]), f * 0.72, s.ink, 'middle');
      });
    });
    return { w, h, marks, handles };
  }
  if (isXY(k)) {
    const bubble = k === 'bubble',
      sizes = ss.flatMap((a) => a.sizes || []),
      maxSize = bubble ? Math.max(...sizes) : 1;
    if (bubble && e.sizeTitle && e.showLegend !== false) {
      const min = Math.min(...sizes),
        max = Math.max(...sizes),
        sz = Math.min(f * 0.8, 18);
      const legend = fmt(min) + ' – ' + fmt(max);
      const suffix = measure(legend, sz) + 75;
      tx(
        pad,
        top + 7,
        '面积 · ' + e.sizeTitle,
        sz,
        s.muted,
        'start',
        400,
        s.face,
        w - 2 * pad - (small ? 0 : suffix),
      );
      if (!small) {
        dot(w - pad - suffix + 20, top + 7, 10 * Math.sqrt(min / max), colors(0), colors(0), 1, 0.5);
        dot(w - pad - suffix + 44, top + 7, 10, colors(0), colors(0), 1, 0.5);
        numeric(w - pad, top + 7, legend, sz, s.muted, 'end', 450);
      }
      top += 32;
    }
    const maxRadius = bubble ? Math.min(37, w * 0.051) : 6,
      margin = maxRadius + 5;
    const left = pad + Math.min(w * 0.18, Math.max(...ticks.map((n) => measure(fmt(n), f * 0.8))) + 15),
      right = w - pad;
    const xr = scaleFor(c.map(Number), false);
    bottom -= 28;
    top += 12;
    const X = (v) => left + margin + (right - left - 2 * margin) * xr.at(v);
    const Y = (v) => bottom - margin - (bottom - top - 2 * margin) * at(v);
    for (const tick of ticks) {
      const y = Y(tick);
      if (!plain && !press) line(left, y, right, y, s.grid, 1, dark ? '5 5' : '');
      numeric(left - 9, y, fmt(tick), f * 0.8, s.muted, 'end', 400, left - 11);
    }
    for (const tick of xr.ticks) {
      const x = X(tick);
      if (lab || dark) line(x, top, x, bottom, s.grid, 1, dark ? '5 5' : '');
      numeric(
        x,
        bottom + 20,
        fmt(tick),
        f * 0.81,
        s.muted,
        'middle',
        400,
        (right - left - 2 * margin) / xr.ticks.length,
      );
    }
    line(left, bottom, right, bottom, s.muted);
    if (lab || press) line(left, top, left, bottom, s.muted);
    const points = ss.flatMap((a, j) =>
      a.values.map((v, i) => ({
        x: X(Number(c[i])),
        y: Y(v),
        v,
        j,
        i,
        r: bubble ? maxRadius * Math.sqrt(a.sizes[i] / maxSize) : s.marker * 1.52,
      })),
    );
    const occupied = [];
    for (const { x, y, v, j, i, r } of points.sort((a, b) => b.r - a.r)) {
      trace(i,j,x,y,0,-spanValue/Math.max(1,bottom-top-2*margin));
      const col = colors(j);
      if (!bubble && lab && j % 2) rect(x - r, y - r, 2 * r, 2 * r, col);
      else dot(x,y,r,lab&&!bubble?s.paper:col,bubble?mix(col,s.ink,.13):col,bubble?1.7:2.2,bubble?(dark?.64:.54):.92);
      if (!values || points.length > 28) continue;
      const tag = fmt(bubble ? ss[j].sizes[i] : v),
        size = f * 0.79,
        ww = measure(tag, size);
      const labelY = [y - r - 11, y + r + 12].find(
        (py) =>
          py >= top - 7 &&
          py < bottom - 4 &&
          x - ww / 2 > left &&
          x + ww / 2 < right &&
          !occupied.some((b) => Math.abs(b.x - x) < (b.w + ww) / 2 + 3 && Math.abs(b.y - py) < size * 1.3) &&
          !points.some((b) => Math.abs(b.y - py) < b.r + size * 0.55 && Math.abs(b.x - x) < b.r + ww / 2),
      );
      if (labelY != null) {
        numeric(x, labelY, tag, size, s.ink, 'middle', 500);
        occupied.push({ x, y: labelY, w: ww });
      }
    }
    return { w, h, marks, handles };
  }
  const hor = k === 'bar',
    multi = m > 1;
  const v = ss[0].values,
    average = v.reduce((a, b) => a + b, 0) / n;
  const showGrid = !plain && !press;
  const widest = (a, size) => Math.max(...a.map((x) => measure(x, size)), 0);
  if (hor) {
    const maxVal = widest(
        ss.flatMap((a) => a.values.map(fmt)),
        f,
      ),
      ranked = press && !multi && v.every((x, i) => i === 0 || v[i - 1] >= x);
    const labelW = Math.min(w * 0.32, widest(c, f) + 13 + (ranked ? 38 : 0));
    const left = pad + labelW + (range.lo < 0 && values && !air ? maxVal : 0),
      right = w - pad - (values ? maxVal + 18 : 0);
    const X = (x) => left + at(x) * (right - left),
      ref = air && !multi && n >= 3;
    top += ref || ranked ? 41 : 15;
    bottom -= lab || dark || press ? 30 : 0;
    const step = (bottom - top) / n,
      bw = (step * s.bar) / (multi ? m * 0.83 : 1),
      numSize = Math.min(f, step * 0.67, step / (m * 1.34));
    if (lab || dark || press)
      ticks.forEach((t) => {
        if (showGrid) line(X(t), top, X(t), bottom, s.grid, 1, dark ? '4 5' : '');
        line(X(t), bottom, X(t), bottom + 5, s.muted);
        numeric(
          X(t),
          bottom + 21,
          fmt(t),
          Math.min(f * 0.81, ((right - left) / ticks.length) * 0.34),
          s.muted,
          'middle',
        );
      });
    if (lab || press) line(left, bottom, right, bottom, s.muted);
    if (!air || range.lo < 0) line(X(0), top, X(0), bottom, s.muted, 1.1);
    c.forEach((cat, i) => {
      const y = top + step * (i + 0.5),
        lf = Math.min(f, step * 0.66);
      if (ranked) numeric(pad, y, String(i + 1).padStart(2, '0'), lf * 0.75, s.muted);
      tx(pad + (ranked ? 36 : 0), y, cat, lf, s.ink, 'start', 400, s.face, labelW - (ranked ? 46 : 9));
      if (!multi && air) rect(left, y - bw / 2, right - left, bw, s.grid, bw / 2, 0.75);
      ss.forEach((series, j) => {
        const val = series.values[i],
          xx = X(val),
          zero = X(0),
          yy = y + (j - (m - 1) / 2) * bw * 1.16;
        trace(i,j,xx,yy,spanValue/Math.max(1,right-left),0);
        const col = multi ? colors(j) : rankColor(e, i);
        rect(
          Math.min(zero, xx),
          yy - bw / 2,
          Math.abs(xx - zero),
          bw,
          col,
          s.radius,
          1,
          air && !multi ? mix(col,s.paper,.40) : dark ? mix(col,s.paper,.60) : null,
        );
        if (air && !multi && val) dot(xx, yy, Math.min(bw * 0.52, 12), col, s.paper, 1.7);
        if (dark && val) line(xx, yy - bw / 2, xx, yy + bw / 2, s.ink, 1.55);
        if (values && numSize >= 8)
          numeric(
            air ? w - pad : xx + (val < 0 ? -8 : 8),
            yy,
            fmt(val),
            numSize,
            s.ink,
            air || val < 0 ? 'end' : 'start',
            550,
          );
      });
    });
    if (ref) {
      const x = X(average);
      line(x, top - 3, x, bottom, s.muted, 1.1, '4 6');
      tx(
        clamp(x, left + 47, right - 47),
        top - 21,
        '平均 ' + formatMean(average),
        f * 0.81,
        s.muted,
        'middle',
        450,
        s.face,
        Math.max(80, right - left),
      );
    }
    if (ranked && n > 1 && v[0] > v[1]) {
      const a = X(v[1]),
        b = X(v[0]),
        y = top - 3;
      line(a, y, b, y, colors(0));
      for (const x of [a, b]) line(x, y, x, y + 8, colors(0));
      numeric((a + b) / 2, y - 17, '+' + fmt(v[0] - v[1]), f * 0.9, colors(0), 'middle', 600);
    }
    return { w, h, marks, handles };
  }
  const left = pad + (plain && k !== 'line' ? 0 : Math.min(w * 0.19, widest(ticks.map(fmt), f * 0.8) + 18)),
    right = w - pad;
  top += values ? 22 : 12;
  bottom -= 32;
  if (range.lo < 0) bottom -= values ? 16 : 0;
  const Y = (v) => bottom - at(v) * (bottom - top),
    base = Y(0);
  const waterfall = k === 'waterfall' ? bridgeData(e) : null;
  const labels = waterfall ? waterfall.map((d) => d.label) : c;
  const step = (right - left) / labels.length,
    xx = (i) => left + step * (i + 0.5);
  const drawGrid = !plain || k === 'line';
  if (drawGrid)
    ticks.forEach((t) => {
      const y = Y(t);
      if (!press || t === 0)
        line(left, y, right, y, t === 0 ? s.muted : s.grid, t === 0 ? 1.25 : 1, dark ? '4 6' : '');
      numeric(left - 12, y, fmt(t), f * 0.79, s.muted, 'end', 400, left - 12);
      if (lab) line(left - 5, y, left, y, s.muted);
    });
  if (lab) line(left, top, left, bottom, s.muted);
  if (plain && k !== 'line') line(left, base, right, base, s.muted);
  const stride = Math.max(1, Math.ceil(Math.min(widest(labels, f * 0.84) + 12, 96) / step));
  labels.forEach((cat, i) => {
    if (i % stride === 0)
      tx(
        xx(i),
        bottom + 24,
        cat,
        f * 0.85,
        s.muted,
        'middle',
        400,
        s.face,
        Math.min(step * stride - 5, step * (2 * Math.min(i, labels.length - i - 1) + 1) + pad),
      );
  });
  if (waterfall) {
    const bw = step * Math.min(0.83, s.bar + 0.14),
      fills = s.colors;
    if (legend && w > 550) {
      const gap = f * 4.7;
      ['合计', '增加', '减少'].forEach((name, i) => {
        const x = right - 3 * gap + i * gap;
        rect(x, top - 33, 13, 9, fills[i], 2);
        tx(x + 19, top - 29, name, f * 0.74, s.muted);
      });
    }
    waterfall.forEach(({ from, to, value, kind }, i) => {
      if(i<n)trace(i,0,xx(i),Y(to),0,-spanValue/Math.max(1,bottom-top));
      const x = xx(i),
        y = Y(to),
        anchor = Y(from);
      if (i)
        line(xx(i - 1) + bw / 2, Y(waterfall[i - 1].to), x - bw / 2, Y(waterfall[i - 1].to), s.muted, 1.25, '4 4');
      rect(x-bw/2,Math.min(y,anchor),bw,Math.abs(anchor-y),fills[kind%fills.length],Math.min(5,s.radius),1,dark?mix(fills[kind%fills.length],s.paper,.55):null);
      const str = (kind === 1 && value > 0 ? '+' : '') + fmt(value);
      const size = Math.min(f * 0.92, (step - 4) / measure(str, 1));
      if (values && size >= 8) numeric(x, y + (value < 0 ? 16 : -15), str, size, s.ink, 'middle', 550);
    });
  } else if (k === 'stacked') {
    c.forEach((_, i) => {
      let pos = 0,
        neg = 0;
      const bw = step * Math.min(0.77, s.bar + 0.11);
      ss.forEach((a, j) => {
        const v = a.values[i],
          start = v >= 0 ? pos : neg,
          end = start + v;
        if (v >= 0) pos = end;
        else neg = end;
        const y = Y(end),
          height = Math.abs(Y(start) - y),
          top = Math.min(y, Y(start)),
          col = colors(j);
        trace(i,j,xx(i),y,0,-spanValue/Math.max(1,bottom-top));
        rect(xx(i)-bw/2,top,bw,height,col,dark||air?Math.min(4,bw*.08):0);
        if (j && height > 2) line(xx(i) - bw / 2, Y(start), xx(i) + bw / 2, Y(start), s.paper, 0.75);
        if (values && height > f * 1.32 && measure(fmt(v), f * 0.83) < bw - 7) {
          const [r, g, b] = col.match(/../g).map((s) => parseInt(s, 16));
          numeric(
            xx(i),
            top + height / 2,
            fmt(v),
            f * 0.83,
            r * 0.299 + g * 0.587 + b * 0.114 > 148 ? '192335' : 'FFFFFF',
            'middle',
            600,
          );
        }
      });
      if (values && neg === 0 && measure(fmt(pos), f) < step - 6)
        numeric(xx(i), Y(pos) - 15, fmt(pos), f, s.ink, 'middle', 600);
    });
  } else if (k === 'line' || k === 'area') {
    const occupied = [];
    ss.forEach((a, j) => {
      const d = a.values.map((v, i) => (i ? 'L' : 'M') + xx(i) + ' ' + Y(v)).join(' ');
      const floor = k === 'area' ? base : bottom;
      if (k === 'area' || ((dark||air) && !j))
        path(
          d + ' L' + xx(n - 1) + ' ' + floor + ' L' + xx(0) + ' ' + floor + 'Z',
          colors(j),
          'none',
          0,
          k === 'area' ? (dark?.52:.33) : .13,
        );
      if((k==='area'||((dark||air)&&!j))&&!lab&&!plain)marks.at(-1).fade=true;
      path(d, 'none', colors(j), s.stroke, 1, lab && j % 2 ? '8 5' : '');
      const peak = a.values.indexOf(Math.max(...a.values));
      a.values.forEach((v, i) => {
        const x = xx(i),
          y = Y(v),
          sel = i === (e.highlight ?? peak),
          r = s.marker;
        trace(i,j,x,y,0,-spanValue/Math.max(1,bottom-top));
        if ((air || dark) && sel) dot(x, y, 11, colors(j), 'none', 0, 0.14);
        if (n < 26 || i === n - 1 || sel) {
          if (lab && j % 2) rect(x - r, y - r, 2 * r, 2 * r, colors(j));
          else dot(x, y, sel ? r + 1.4 : r, sel || dark ? colors(j) : s.paper, colors(j), s.stroke * 0.73);
        }
        if (values && (n * m <= 12 || sel || i === n - 1 || (!i && m < 3))) {
          const str = fmt(v),
            size = f * 0.9,
            hw = measure(str, size) / 2 + 5;
          const yy = [y - 20, y + 21].find(
            (b) =>
              b < bottom + 11 &&
              b > top - 32 &&
              !occupied.some(([a, c, d]) => Math.abs(x - a) < hw + c && Math.abs(b - d) < size * 1.3),
          );
          if (yy !== undefined) {
            numeric(x, yy, str, size, s.ink, 'middle', 550);
            occupied.push([x, hw, yy]);
          }
        }
      });
    });
  } else {
    const span = step * (multi ? Math.min(0.86, s.bar + 0.31) : s.bar),
      bw = span / m;
    c.forEach((cat, i) =>
      ss.forEach((a, j) => {
        const x = xx(i) + (j - (m - 1) / 2) * bw,
          y = Y(a.values[i]),
          width = bw * (multi ? 0.9 : 1),
          col = multi ? colors(j) : rankColor(e, i);
        trace(i,j,x,y,0,-spanValue/Math.max(1,bottom-top));
        const y0 = Math.min(base, y),
          height = Math.abs(base - y);
        rect(x-width/2,y0,width,height,col,s.radius,1,air?mix(col,s.paper,.27):dark?mix(col,s.paper,.61):null);
        if (dark && height)
          rect(
            x - width / 2,
            a.values[i] >= 0 ? y : y - Math.min(5, height),
            width,
            Math.min(height, 5),
            s.ink,
            1,
            0.8,
          );
        const size = Math.min(f * 0.92, ((multi ? bw : step) * 0.88) / measure(fmt(a.values[i]), 1));
        if (values && size > 8)
          numeric(x, y + (a.values[i] < 0 ? 16 : -15), fmt(a.values[i]), size, s.ink, 'middle', 600);
      }),
    );
  }
  return { w, h, marks, handles };
}
export function chartSVG(el, prefix = 'chart', fixedRange=null) {
  const { w, h, marks } = chartScene(el,fixedRange),
    defs = [],
    id = prefix.replace(/[^a-z0-9_-]/gi, '');
  const hex = (c) => (c === 'none' ? c : '#' + c);
  const content = marks
    .map((a, i) => {
      const { tag, x, y, width, height, color, r, stroke, opacity, anchor, font, weight, size, t, full, dash } = a;
      if (tag === 'text')
        return (
          '<text x="' +
          x +
          '" y="' +
          y +
          '" fill="' +
          hex(color) +
          '" font-family="' +
          esc(font) +
          ', Microsoft YaHei, sans-serif" font-size="' +
          size +
          '" font-weight="' +
          weight +
          '" text-anchor="' +
          anchor +
          '" dominant-baseline="central" style="font-variant-numeric:tabular-nums">' +
          (full !== t ? '<title>' + esc(full) + '</title>' : '') +
          esc(t) +
          '</text>'
        );
      const pen =
        ' stroke="' +
        hex(stroke || color) +
        '" stroke-width="' +
        width +
        '"' +
        (dash ? ' stroke-dasharray="' + dash + '"' : '');
      if (tag === 'line')
        return '<line x1="' + x + '" y1="' + y + '" x2="' + a.x2 + '" y2="' + a.y2 + '"' + pen + '/>';
      if (tag === 'circle')
        return (
          '<circle cx="' +
          x +
          '" cy="' +
          y +
          '" r="' +
          r +
          '" fill="' +
          hex(color) +
          '"' +
          pen +
          ' opacity="' +
          opacity +
          '"/>'
        );
      if(a.fade){
        const key=id+'Area'+i;
        defs.push('<linearGradient id="'+key+'" x1="0" y1="0" x2="0" y2="1"><stop stop-color="'+hex(color)+'"/><stop offset="1" stop-color="'+hex(color)+'" stop-opacity=".04"/></linearGradient>');
        return '<path d="'+a.d+'" fill="url(#'+key+')" opacity="'+opacity+'"/>';
      }
      if (tag === 'path')
        return (
          '<path d="' +
          a.d +
          '" fill="' +
          hex(color) +
          '" stroke-linejoin="round"' +
          pen +
          ' opacity="' +
          opacity +
          '"/>'
        );
      let fill = hex(color);
      if (a.end) {
        const key = id + 'G' + i;
        defs.push(
          '<linearGradient id="' +
            key +
            '" ' +
            (el.chartType === 'bar' ? 'x1="0" x2="1" y1="0" y2="0"' : 'x1="0" x2="0" y1="1" y2="0"') +
            '><stop stop-color="' +
            hex(a.end) +
            '"/><stop offset="1" stop-color="' +
            fill +
            '"/></linearGradient>',
        );
        fill = 'url(#' + key + ')';
      }
      return (
        '<rect x="' +
        x +
        '" y="' +
        y +
        '" width="' +
        width +
        '" height="' +
        height +
        '" rx="' +
        r +
        '" fill="' +
        fill +
        '" opacity="' +
        opacity +
        '"/>'
      );
    })
    .join('');
  return (
    '<svg xmlns="http://www.w3.org/2000/svg" class="zp-chart-svg" role="img" aria-label="' +
    esc((el.title || '') + ' ' + kinds[el.chartType][0]) +
    '" width="' +
    (Number(el.w) || 900) +
    '" height="' +
    (Number(el.h) || 520) +
    '" viewBox="0 0 ' +
    w +
    ' ' +
    h +
    '" preserveAspectRatio="xMidYMid meet"><defs>' +
    defs.join('') +
    '</defs>' +
    content +
    '</svg>'
  );
}
