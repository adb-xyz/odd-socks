// Twelve odd socks, drawn in code. Each player wears one.
const LEG = 'M29 14H79V84C79 95 85 99 95 103C112 109 117 123 113 136C108 151 94 155 80 153L52 149C36 146 28 134 28 118Z';

const stripes = (c, w = 10, gap = 20) => Array.from({ length: 9 }, (_, i) => `<rect x="0" y="${26 + i * gap}" width="130" height="${w}" fill="${c}"/>`).join('');
const grid = (fn, step = 20) => {
  let out = '';
  for (let y = 0; y < 9; y++) for (let x = 0; x < 7; x++) out += fn(18 + x * step + (y % 2) * (step / 2), 30 + y * (step * 0.8));
  return out;
};
const dots = (c, r = 4.5) => grid((x, y) => `<circle cx="${x}" cy="${y}" r="${r}" fill="${c}"/>`);
const argyle = (c, l) => grid((x, y) => `<path d="M${x} ${y - 13}l9 13-9 13-9-13z" fill="${c}"/>`, 26)
  + Array.from({ length: 10 }, (_, i) => `<path d="M${-60 + i * 26} 20l110 160M${190 - i * 26} 20l-110 160" stroke="${l}" stroke-width="1.6" fill="none"/>`).join('');
const zigzag = (c) => Array.from({ length: 6 }, (_, i) => `<path d="M10 ${42 + i * 23}l11-11 11 11 11-11 11 11 11-11 11 11 11-11 11 11 11-11 11 11" stroke="${c}" stroke-width="6" fill="none"/>`).join('');
const checks = (c) => { let o = ''; for (let y = 0; y < 11; y++) for (let x = 0; x < 9; x++) if ((x + y) % 2) o += `<rect x="${16 + x * 13}" y="${24 + y * 13}" width="13" height="13" fill="${c}"/>`; return o; };
const plus = (c) => grid((x, y) => `<path d="M${x - 5} ${y}h10M${x} ${y - 5}v10" stroke="${c}" stroke-width="4"/>`, 24);
const half = (c) => `<rect x="54" y="0" width="80" height="170" fill="${c}"/>`;

const eyes = {
  round: '<circle cx="45" cy="56" r="11" fill="#fff" stroke="#0d1340" stroke-width="3"/><circle cx="68" cy="56" r="11" fill="#fff" stroke="#0d1340" stroke-width="3"/><circle cx="48" cy="58" r="5" fill="#0d1340"/><circle cx="71" cy="58" r="5" fill="#0d1340"/>',
  odd: '<circle cx="44" cy="56" r="13" fill="#fff" stroke="#0d1340" stroke-width="3"/><circle cx="69" cy="58" r="8" fill="#fff" stroke="#0d1340" stroke-width="3"/><circle cx="46" cy="53" r="6" fill="#0d1340"/><circle cx="70" cy="60" r="4" fill="#0d1340"/>',
  sleepy: '<circle cx="45" cy="57" r="11" fill="#fff" stroke="#0d1340" stroke-width="3"/><circle cx="68" cy="57" r="11" fill="#fff" stroke="#0d1340" stroke-width="3"/><circle cx="45" cy="62" r="5" fill="#0d1340"/><circle cx="68" cy="62" r="5" fill="#0d1340"/><path d="M33 55a12 12 0 0 1 24 0zM56 55a12 12 0 0 1 24 0z" fill="#0d1340"/>',
  button: '<circle cx="45" cy="57" r="9" fill="#0d1340"/><circle cx="68" cy="57" r="9" fill="#0d1340"/><path d="M42 54l6 6m0-6l-6 6M65 54l6 6m0-6l-6 6" stroke="#fff" stroke-width="2"/>',
  one: '<circle cx="56" cy="56" r="16" fill="#fff" stroke="#0d1340" stroke-width="3"/><circle cx="59" cy="58" r="7" fill="#0d1340"/>',
  angry: '<circle cx="45" cy="58" r="10" fill="#fff" stroke="#0d1340" stroke-width="3"/><circle cx="68" cy="58" r="10" fill="#fff" stroke="#0d1340" stroke-width="3"/><circle cx="48" cy="59" r="4.5" fill="#0d1340"/><circle cx="65" cy="59" r="4.5" fill="#0d1340"/><path d="M33 44l19 8M80 44l-19 8" stroke="#0d1340" stroke-width="5" stroke-linecap="round"/>',
};
const mouths = {
  grin: '<path d="M42 78h28c0 11-6 17-14 17s-14-6-14-17z" fill="#0d1340"/><path d="M47 78h18v5H47z" fill="#fff"/>',
  line: '<path d="M46 84h21" stroke="#0d1340" stroke-width="5" stroke-linecap="round"/>',
  oh: '<ellipse cx="57" cy="86" rx="7" ry="9" fill="#0d1340"/>',
  smirk: '<path d="M45 82c8 7 17 6 24-3" stroke="#0d1340" stroke-width="5" stroke-linecap="round" fill="none"/>',
  tongue: '<path d="M43 79h27" stroke="#0d1340" stroke-width="5" stroke-linecap="round"/><path d="M56 80h11v9a5.5 5.5 0 0 1-11 0z" fill="#ff5a8a"/>',
};

// name, base colour, trim colour (cuff, heel, toe), pattern, eyes, mouth
export const SOCKS = [
  ['Tangerine', '#ff6a1f', '#ffffff', stripes('#ffd21f'), 'round', 'grin'],
  ['Minty', '#2fd6a3', '#0d1340', dots('#ffffff'), 'odd', 'smirk'],
  ['Argyle', '#ff5a8a', '#ffd21f', argyle('#ffffff', '#0d1340'), 'button', 'line'],
  ['Lemon', '#ffd21f', '#ff5a8a', zigzag('#ff6a1f'), 'sleepy', 'tongue'],
  ['Chess', '#ffffff', '#ff6a1f', checks('#bfc8ff'), 'angry', 'line'],
  ['Grape', '#8b5cf6', '#2fd6a3', stripes('#6a3fe0', 7, 14), 'one', 'grin'],
  ['Sky', '#7fd4ff', '#ff3b30', plus('#ffffff'), 'round', 'oh'],
  ['Ketchup', '#ff3b30', '#ffd21f', dots('#ffffff', 6), 'angry', 'grin'],
  ['Pickle', '#a5d63f', '#8b5cf6', half('#7fb526'), 'sleepy', 'smirk'],
  ['Peach', '#ffb48a', '#0d1340', zigzag('#ffffff'), 'one', 'oh'],
  ['Teal', '#0fa3a3', '#ffb48a', checks('#0b8585'), 'odd', 'tongue'],
  ['Smoke', '#c3c9dc', '#ff3b30', stripes('#8d96b5', 5, 26), 'button', 'smirk'],
];

let serial = 0;
const BITES = ['M36 96l9-7 9 5 3 10-9 8-11-4z', 'M66 112l10-5 9 6-2 10-11 4-8-6z', 'M66 28l9-3 6 7-4 9-10-1-4-6z'];
/** holes: 0 to 3, eaten by the moth. */
export function sock(index, className = 'sock', holes = 0) {
  const [name, base, trim, pattern, eye, mouth] = SOCKS[index % SOCKS.length];
  const id = 'sock' + serial++;
  const wrap = document.createElement('span');
  wrap.className = className;
  // Static markup only: nothing a player typed ever reaches innerHTML.
  wrap.innerHTML = `<svg viewBox="0 0 126 162" role="img" aria-label="${name} sock"><defs><clipPath id="${id}"><path d="${LEG}"/></clipPath></defs>
    <path d="${LEG}" fill="${base}"/><g clip-path="url(#${id})">${pattern}<circle cx="31" cy="134" r="22" fill="${trim}"/><circle cx="114" cy="132" r="24" fill="${trim}"/></g>
    <path d="${LEG}" fill="none" stroke="#0d1340" stroke-width="5" stroke-linejoin="round"/>
    <rect x="24" y="5" width="60" height="20" rx="7" fill="${trim}" stroke="#0d1340" stroke-width="5"/>${eyes[eye]}${mouths[mouth]}${BITES.slice(0, holes).map((d) => `<path d="${d}" fill="#0d1340" stroke="#fff" stroke-width="2" stroke-dasharray="3 3"/>`).join('')}</svg>`;
  return wrap;
}

/** The moth, also worn by players who got eaten. */
export function mothFace(className = 'sock moth') {
  const wrap = document.createElement('span');
  wrap.className = className;
  wrap.innerHTML = `<svg viewBox="0 0 200 150" role="img" aria-label="Moth"><g stroke="#0d1340" stroke-width="5" stroke-linejoin="round">
    <g class="wing"><path d="M96 62C70 10 20 6 8 30c-10 22 10 52 40 54-22 6-26 34-8 46 20 12 48-14 56-44z" fill="#d9c7a3"/><circle cx="42" cy="46" r="11" fill="#ff6a1f"/></g>
    <g class="wing r"><path d="M104 62c26-52 76-56 88-32 10 22-10 52-40 54 22 6 26 34 8 46-20 12-48-14-56-44z" fill="#d9c7a3"/><circle cx="158" cy="46" r="11" fill="#ff6a1f"/></g>
    <path d="M92 40C84 22 74 14 62 12M108 40c8-18 18-26 30-28" fill="none" stroke-linecap="round"/>
    <rect x="82" y="38" width="36" height="92" rx="18" fill="#8a6d4b"/></g>
    <circle cx="91" cy="58" r="9" fill="#fff"/><circle cx="109" cy="58" r="9" fill="#fff"/><circle cx="93" cy="60" r="4" fill="#0d1340"/><circle cx="107" cy="60" r="4" fill="#0d1340"/>
    <path d="M90 76l5 8 5-8 5 8 5-8" fill="none" stroke="#0d1340" stroke-width="4" stroke-linejoin="round"/></svg>`;
  return wrap;
}
