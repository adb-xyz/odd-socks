// The players: twelve Belgian beer glasses with a face. Drawn here, so nothing to load.
const FOAM = '#fff6df';
const INK = '#240a12';
// Outline of the bowl, then whatever holds it up.
const SHAPES = [
  { bowl: 'M24 24L76 24L69 118Q68 122 64 122L36 122Q32 122 31 118Z' }, // pint
  { bowl: 'M16 26L84 26Q84 76 58 82L42 82Q16 76 16 26Z', foot: 'M46 82L54 82L54 112L72 118L72 123L28 123L28 118L46 112Z' }, // chalice
  { bowl: 'M26 24L74 24Q70 44 78 58Q80 86 56 90L44 90Q20 86 22 58Q30 44 26 24Z', foot: 'M46 90L54 90L55 112L70 118L70 123L30 123L30 118L45 112Z' }, // tulip
  { bowl: 'M20 26L72 26L72 118Q72 122 68 122L24 122Q20 122 20 118Z', handle: 'M72 44Q94 42 94 70Q94 98 72 98' }, // mug
  { bowl: 'M33 14L67 14L62 104Q61 108 57 108L43 108Q39 108 38 104Z', foot: 'M45 108L55 108L56 114L68 118L68 123L32 123L32 118L44 114Z' }, // flute
  { bowl: 'M22 24L78 24Q84 40 76 54L68 118Q67 122 63 122L37 122Q33 122 32 118L24 54Q16 40 22 24Z' }, // weizen
];
const BEERS = ['#f5b421', '#c8551b', '#6b2a16', '#e8402f', '#ffd95a', '#8f3c1f', '#f08a24', '#3d1a14', '#f7c948', '#b5341f', '#dd7a1c', '#ff7a9c'];
const MOUTHS = ['M40 76Q50 86 60 76', 'M41 78L59 78', 'M42 74Q50 90 58 74Z', 'M40 80Q50 72 60 80', 'M41 76Q46 82 50 76Q54 82 59 76', 'M46 78A4 5 0 1 0 54 78A4 5 0 1 0 46 78Z'];
const EYES = [
  '<circle cx="41" cy="60" r="7" fill="#fff"/><circle cx="59" cy="60" r="7" fill="#fff"/><circle cx="43" cy="61" r="3.4"/><circle cx="57" cy="61" r="3.4"/>',
  '<circle cx="41" cy="60" r="7" fill="#fff"/><circle cx="59" cy="60" r="7" fill="#fff"/><path d="M34 60A7 7 0 0 1 48 60ZM52 60A7 7 0 0 1 66 60Z"/><circle cx="41" cy="63" r="2.6"/><circle cx="59" cy="63" r="2.6"/>',
  '<rect x="31" y="53" width="17" height="12" rx="4"/><rect x="52" y="53" width="17" height="12" rx="4"/><path d="M46 57L54 57" stroke-width="3"/>',
  '<path d="M35 61Q41 53 47 61M53 61Q59 53 65 61" fill="none" stroke-width="4" stroke-linecap="round"/>',
];

export const PINTS = BEERS.map((beer, i) => ({ beer, shape: SHAPES[i % 6], mouth: MOUTHS[(i * 5 + (i > 5 ? 2 : 0)) % 6], eyes: EYES[(i + (i > 5 ? 1 : 0)) % 4] }));
let n = 0;

/** A glass as an element. Everything in the markup comes from the tables above. */
export function pint(index, cls = 'pint') {
  const { beer, shape, mouth, eyes } = PINTS[index] || PINTS[0];
  const el = document.createElement('span');
  el.className = cls.includes('pint') ? cls : `pint ${cls}`;
  const id = `bowl${n++}`;
  const top = shape.bowl.match(/^M\d+ (\d+)/)[1] * 1;
  el.innerHTML = `<svg viewBox="0 0 100 126" aria-hidden="true"><defs><clipPath id="${id}"><path d="${shape.bowl}"/></clipPath></defs>
<g stroke="${INK}" stroke-width="5" stroke-linejoin="round">
${shape.handle ? `<path d="${shape.handle}" fill="none" stroke-width="15" stroke-linecap="round"/><path d="${shape.handle}" fill="none" stroke="#ffe9b8" stroke-width="6" stroke-linecap="round"/>` : ''}
${shape.foot ? `<path d="${shape.foot}" fill="#ffe9b8"/>` : ''}
<path d="${shape.bowl}" fill="${beer}"/></g>
<g clip-path="url(#${id})"><path d="M0 0H100V${top + 13}Q88 ${top + 22} 76 ${top + 14}T50 ${top + 15}T24 ${top + 14}T0 ${top + 14}Z" fill="${FOAM}"/><path d="M66 0H78L70 130H60Z" fill="#fff" opacity=".28"/></g>
<path d="${shape.bowl}" fill="none" stroke="${INK}" stroke-width="5" stroke-linejoin="round"/>
<g fill="${FOAM}" stroke="${INK}" stroke-width="4"><path d="M22 ${top + 2}Q14 ${top - 12} 30 ${top - 11}Q34 ${top - 22} 48 ${top - 15}Q62 ${top - 23} 68 ${top - 11}Q86 ${top - 11} 78 ${top + 2}Z"/></g>
<g fill="${INK}" stroke="${INK}" stroke-width="2.5">${eyes}</g><path d="${mouth}" fill="${mouth.endsWith('Z') ? INK : 'none'}" stroke="${INK}" stroke-width="4" stroke-linecap="round" stroke-linejoin="round"/></svg>`;
  return el;
}
