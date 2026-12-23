// Drawings as short strings: strokes separated by spaces, one brush size per stroke,
// then three characters per point on a 512 x 512 grid. Decoding can only yield numbers.
const ABC = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_';
export const GRID = 512;
export const BRUSHES = [6, 14, 32];

const point = (x, y) => {
  const n = (Math.max(0, Math.min(511, Math.round(x))) << 9) | Math.max(0, Math.min(511, Math.round(y)));
  return ABC[n >> 12] + ABC[(n >> 6) & 63] + ABC[n & 63];
};

/** Drop points that hardly change the line (Ramer-Douglas-Peucker). */
export function thin(points, tolerance) {
  if (points.length < 3) return points;
  const [ax, ay] = points[0];
  const [bx, by] = points.at(-1);
  const len = Math.hypot(bx - ax, by - ay);
  let far = 0;
  let index = 0;
  for (let i = 1; i < points.length - 1; i++) {
    const [x, y] = points[i];
    const d = len ? Math.abs((bx - ax) * (ay - y) - (ax - x) * (by - ay)) / len : Math.hypot(x - ax, y - ay);
    if (d > far) { far = d; index = i; }
  }
  if (far <= tolerance) return [points[0], points.at(-1)];
  return [...thin(points.slice(0, index + 1), tolerance).slice(0, -1), ...thin(points.slice(index), tolerance)];
}

/** strokes: [{ b: brush index, p: [[x, y], ...] }]. Simplifies more until it fits. */
export function encode(strokes, max) {
  for (let tolerance = 0.8; tolerance < 60; tolerance *= 1.4) {
    const text = strokes.map(({ b, p }) => ABC[b] + thin(p, tolerance).map(([x, y]) => point(x, y)).join('')).join(' ');
    if (text.length <= max) return text;
  }
  // Hopeless scribbles lose their oldest strokes.
  return strokes.length > 1 ? encode(strokes.slice(Math.ceil(strokes.length / 4)), max) : '';
}

export function decode(text) {
  return String(text || '').split(' ').filter((s) => s.length >= 4).map((s) => {
    const p = [];
    for (let i = 1; i + 2 < s.length; i += 3) {
      const n = (ABC.indexOf(s[i]) << 12) | (ABC.indexOf(s[i + 1]) << 6) | ABC.indexOf(s[i + 2]);
      p.push([(n >> 9) & 511, n & 511]);
    }
    return { b: BRUSHES[ABC.indexOf(s[0])] ? ABC.indexOf(s[0]) : 0, p };
  });
}

/** Smooth SVG path through the points. */
export function path(p) {
  if (p.length < 3) return `M${p[0].join(' ')}L${(p[1] || p[0]).join(' ')}`;
  let d = `M${p[0].join(' ')}`;
  for (let i = 1; i < p.length - 1; i++) {
    const [x, y] = p[i];
    const end = i === p.length - 2 ? p[i + 1] : [(x + p[i + 1][0]) / 2, (y + p[i + 1][1]) / 2];
    d += `Q${x} ${y} ${end[0]} ${end[1]}`;
  }
  return d;
}

const NS = 'http://www.w3.org/2000/svg';
export function svg(tag, attrs = {}, ...kids) {
  const el = document.createElementNS(NS, tag);
  for (const [k, v] of Object.entries(attrs)) el.setAttribute(k, v);
  el.append(...kids);
  return el;
}
export const inkGroup = (text, color) => svg('g', { fill: 'none', stroke: color, 'stroke-linecap': 'round', 'stroke-linejoin': 'round' },
  ...decode(text).map(({ b, p }) => svg('path', { d: path(p), 'stroke-width': BRUSHES[b] })));

const SHIRT = 'M205 40C225 78 375 78 395 40L470 66 580 170 505 262 462 226V640H138V226L95 262 20 170 130 66Z';
/** A T-shirt with both ink layers and the slogan below the print. */
export function tee({ cloth, d, slogan }) {
  const wrap = document.createElement('div');
  wrap.className = 'tee';
  const print = svg('svg', { x: 160, y: 118, width: 280, height: 280, viewBox: '0 0 512 512' }, inkGroup(d[0], cloth[1]), inkGroup(d[1], cloth[2]));
  wrap.append(svg('svg', { viewBox: '0 0 600 660', 'aria-hidden': 'true' },
    svg('path', { d: SHIRT, fill: cloth[0], stroke: '#0d1340', 'stroke-width': 12, 'stroke-linejoin': 'round' }), print));
  if (slogan) {
    const text = document.createElement('div');
    text.className = 'slogan';
    text.style.color = cloth[1];
    text.textContent = slogan;
    wrap.append(text);
  }
  return wrap;
}
