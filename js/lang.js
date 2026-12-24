// The game speaks Flemish and English. Every text stands in the code as a pair, L('Hallo', 'Hello'),
// so both can be read and changed in one place. The TV decides; phones follow it.
import { h } from './dom.js';

const KEY = 'fagots.lang';
let now = 'nl';
try { if (localStorage.getItem(KEY) === 'en') now = 'en'; } catch { /* tests, or no storage */ }

export const lang = () => now;
export const L = (nl, en) => (now === 'en' ? en : nl);
export const locale = () => L('nl-BE', 'en-GB');
export const num = (n) => n.toLocaleString(locale());

export function setLang(to) {
  now = to === 'en' ? 'en' : 'nl';
  try { localStorage.setItem(KEY, now); } catch { /* fine without */ }
  if (typeof document !== 'undefined') document.documentElement.lang = locale();
}

/** Two flags, one pressed. `changed` runs after the switch. */
export const flags = (changed) => h('div.flags', { role: 'group', 'aria-label': 'Taal / Language' }, [['nl', 'Vlaams'], ['en', 'English']].map(([id, name]) => h('button', {
  type: 'button', lang: id, title: name, 'aria-label': name, 'aria-pressed': String(now === id), onclick: () => { if (now !== id) { setLang(id); changed(); } },
}, h('img', { src: `flags/${id}.svg`, alt: '' }))));
