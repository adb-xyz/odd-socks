// Turns a WhatsApp chat into a spelbestand without any help: real messages, and what can be
// counted. js/writer.js can replace the parts that need a sense of humour.

const LAUGH = /(?:ha){2,}|(?:hi){2,}|😂|🤣|😭|💀|\blo+l\b|\blmao|\bxd+\b/i;
// Things that are no fun on a TV: illness, death, slurs, secrets.
const TOUCHY = /\b(?:te )?dik(?:ke|ker)?\b|\bfat\b|\bskinn|\bafvallen|\bgewicht|\bobes|vaccin|\bdokter|\bspoed\b|\bmedica|\bpillen\b|kanker|cancer|tumor|chemo|ziekenhuis|hospita|operatie|overle[de]|overlijd|begraf|cremat|condolea|gestorven|\bsterv|\bdood|zelfmoord|zelfdoding|suicid|depress|miskraam|zwanger|onvrucht|\bivf\b|diagnos|therap|psych|epilep|scheiding|gescheiden|ontslag|ontslagen|verkracht|misbruik|nazi|hitler|neger|nigg|mongool|flikker|janet|makak|wachtwoord|password|pincode|paswoord/i;
const PRIVATE = /https?:|www\.|\S+@\S+|@\u2068?\d|\d[\d .\/-]{7,}\d|\b[A-Z]{2}\d{2}[ \d]{8,}/;
const STOP = new Set('zijn niet maar voor even naar nog wel daar hier deze heeft hebben gaan kunnen moet moeten want waar weer goed iets niks over geen veel meer alles iedereen iemand vandaag morgen gisteren alleen anders eens echt gewoon misschien zeker zoals toch dus dan als aan bij ben bent ook met wat wie hoe een het that this with have what your just like from they will about would when there been voila omdat door onder tussen eigenlijk altijd nooit denk weet komt komen doen doet gaat maakt maken zien ziet wordt worden zou zouden nieuwe laatste eerste jullie mijn haar hem onze hebt had was waren kan wil willen precies trouwens dacht'.split(' '));

export const isTouchy = (t) => TOUCHY.test(t);
const words = (t) => t.toLowerCase().match(/[\p{L}][\p{L}'’]{2,}/gu) || [];
const num = (n) => n.toLocaleString('nl-BE');
const escape = (t) => t.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
export const wordIn = (word) => new RegExp(`(?<![\\p{L}\\d])${escape(word.toLowerCase())}(?![\\p{L}\\d])`, 'iu');
const shuffled = (list, rng) => { const a = [...list]; for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(rng() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; };

/** Everybody in the chat, busiest first, with a short name to start from. */
export function whoIsIn(messages) {
  const n = new Map();
  for (const m of messages) n.set(m.who, (n.get(m.who) || 0) + 1);
  const people = [...n].filter(([, c]) => c >= 10).sort((a, b) => b[1] - a[1]).slice(0, 12).map(([who, count]) => ({ who, count }));
  const first = (w) => (/\p{L}/u.test(w) ? w.split(/\s+/)[0] : '');
  const taken = new Set();
  people.forEach((p, i) => {
    const base = first(p.who) || `Nummer ${i + 1}`;
    const last = p.who.split(/\s+/).slice(1).pop();
    let name = people.some((q) => q !== p && first(q.who) === base) && last ? `${base.slice(0, 9)} ${last[0]}` : base;
    name = name.slice(0, 12);
    while (taken.has(name.toLowerCase())) name = `${base.slice(0, 9)} ${i + 1}`;
    taken.add(name.toLowerCase());
    p.name = name;
  });
  return people;
}

/** The chat of the people who play, with everything private or banned marked as not `ok`. */
export function prepare(messages, people, banned = []) {
  const byWho = new Map(people.map((p, i) => [p.who, { id: `v${i + 1}`, name: p.name }]));
  const no = banned.map((w) => w.trim().toLowerCase()).filter(Boolean);
  const list = messages.filter((m) => byWho.has(m.who)).map((m) => ({ ...m, by: byWho.get(m.who).id, ok: Boolean(m.text) && !TOUCHY.test(m.text) && !PRIVATE.test(m.text) && !no.some((w) => m.text.toLowerCase().includes(w)) }));
  list.forEach((m, i) => {
    m.i = i;
    m.laughs = new Set(list.slice(i + 1, i + 6).filter((r) => r.by !== m.by && r.at - m.at < 60 && LAUGH.test(r.text)).map((r) => r.by)).size;
  });
  return { people: [...byWho.values()], list };
}

const quotable = (m) => m.ok && m.text.length >= 12 && m.text.length <= 140 && !/[\n@]/.test(m.text) && !m.file && words(m.text).length >= 3;

/** Photos people laughed at first, the rest at random. */
export function pickPhotos(messages, photos, max = 40, rng = Math.random) {
  const score = (m, i) => messages.slice(i + 1, i + 6).filter((r) => r.who !== m.who && LAUGH.test(r.text)).length + rng() * 0.9;
  return messages.flatMap((m, i) => (m.file && photos.has(m.file) ? [{ id: m.file, s: score(m, i) }] : [])).sort((a, b) => b.s - a.s).slice(0, max).map((x) => x.id);
}

const SCENES = ['laat weten dat het iets later wordt', 'vraagt hulp bij een verhuis, zonder het woord verhuis te gebruiken', 'zegt af voor een feest', 'splitst de rekening van gisteravond', 'bestelt eten voor de hele groep', 'reageert op zeven gemiste oproepen', 'verkoopt een tweedehands zetel', 'zit vast op een trein', 'wenst iemand een gelukkige verjaardag', 'heeft iets gebroken en geeft het toe', 'plant een weekend weg met de groep', 'wint de lotto en laat het weten', 'vraagt een lift naar de luchthaven', 'schrijft een review over een frituur', 'is per ongeluk op café beland', 'wordt burgemeester', 'meldt dat het bier op is', 'verliest een spel en is er niet goed van', 'stuurt om drie uur \'s nachts een bericht', 'legt aan de politie uit waarom er een winkelkar in de tuin staat', 'opent een eigen café'].map((t) => `{naam} ${t}`);
const MOLES = ['Het eerste bericht na een zware avond', 'Wat hoor je op de voicemail van deze persoon?', 'Het openingsbod in een ruzie over de rekening', 'De openingszin op Tinder', 'De smoes om niet mee te gaan sporten', 'Een review van één ster over een hotel', 'Het laatste bericht voor de batterij leeg was', 'De speech op het eigen verjaardagsfeest', 'Het bericht aan de buren over het lawaai', 'Een poging om een vergeten verjaardag goed te maken', 'De reactie op een pint van zeven euro', 'Een zoekertje voor een nieuwe huisgenoot', 'Het antwoord op ‘waar zit je?’', 'De eerste zin van de autobiografie', 'De nieuwe groepsregel nummer één', 'Een brief aan Sinterklaas', 'De slogan van de eigen politieke partij'];
const CRIMES = ['Heeft de groepschat gelezen en niet geantwoord', 'Zei ‘ik ben onderweg’ vanuit de zetel', 'Nam de laatste friet en keek de andere kant op', 'Stemde in de poll en kwam niet opdagen', 'Vergat te betalen, twee keer', 'Kwam aan met lege handen en vertrok met restjes', 'Zei ‘nog eentje’ en meende het niet', 'Legde een spel uit zonder de regels te kennen', 'Bracht cola mee naar een bierfeest', 'Zette het gesprek stil met een kattenfilmpje', 'Zei dat donderdag past, en bedoelde een andere donderdag', 'Gooide de dobbelsteen van tafel en telde hem toch', 'Liet iedereen wachten op één persoon, namelijk zichzelf', 'Koos de muziek en vroeg het aan niemand'];

/** Make a complete spelbestand. `chat` comes from prepare(). */
export function brew(chat, { name, photos = [], rng = Math.random }) {
  const { people, list } = chat;
  const of = Object.fromEntries(people.map((p) => [p.id, list.filter((m) => m.by === p.id)]));
  const nameOf = (id) => people.find((p) => p.id === id).name;

  // Quotes, and fakes with the message they answered as context.
  const seen = new Set();
  const fresh = (m) => { const k = words(m.text).join(' '); if (seen.has(k)) return false; seen.add(k); return true; };
  const quotes = [];
  const fakes = [];
  const mentions = people.map((p) => wordIn(p.name));
  for (const p of people) {
    const good = of[p.id].filter(quotable).map((m) => ({ m, s: m.laughs * 2 + (/[!?]{2}|\b[A-Z]{4,}/.test(m.text) ? 0.6 : 0) + Math.min(m.text.length, 70) / 100 + rng() })).sort((a, b) => b.s - a.s).map((x) => x.m);
    const own = people.indexOf(p);
    let q = 0;
    let f = 0;
    for (const m of good) {
      if (q >= 12 && f >= 7) break;
      const before = list[m.i - 1];
      const asked = before && before.by !== p.id && m.at - before.at <= 10 && before.ok && before.text.length >= 8 && before.text.length <= 90 && !/[\n@]/.test(before.text);
      if (asked && f < 7 && (f <= q || q >= 12)) { if (fresh(m)) { f++; fakes.push({ by: p.id, ask: `Reageert op ${nameOf(before.by)}: “${before.text}”`, real: m.text }); } } else if (q < 12 && !mentions[own].test(m.text) && fresh(m)) { q++; quotes.push({ by: p.id, text: m.text, year: m.year }); }
    }
  }

  // What can be counted: superlatives for "over wie gaat het", and numbers.
  const facts = [
    ['berichten', () => true, (n) => `____ stuurde ${num(n)} berichten. Niemand deed er meer.`, 'Hoeveel berichten stuurde {n}?', 'Goed voor {n} berichten, en toch altijd ‘niet gezien’'],
    ['nacht', (m) => m.hour < 6, (n) => `Tussen middernacht en zes uur stuurde ____ ${num(n)} berichten. De nachtburgemeester.`, 'Hoeveel berichten stuurde {n} tussen middernacht en zes uur?', 'Maakte de groep ’s nachts wakker, {n} keer'],
    ['ochtend', (m) => m.hour >= 6 && m.hour < 8, (n) => `____ stuurde ${num(n)} berichten voor acht uur ’s ochtends. De haan van de groep.`, null, 'Stuurde {n} berichten voor acht uur ’s ochtends'],
    ['vraag', (m) => m.text.includes('?'), (n) => `____ stelde ${num(n)} vragen. Google was blijkbaar bezet.`, 'Hoeveel berichten met een vraagteken stuurde {n}?', 'Stelde {n} vragen die Google ook kon beantwoorden'],
    ['link', (m) => /https?:/.test(m.text), (n) => `____ deelde ${num(n)} links. Niemand heeft ze allemaal geopend.`, 'Hoeveel links deelde {n}?', 'Deelde {n} links en vroeg daarna of iedereen ze gelezen had'],
    ['lach', (m) => LAUGH.test(m.text), (n) => `____ lachte ${num(n)} keer in de chat. Niet altijd om een mop.`, 'Hoe vaak lachte {n} in de chat?', 'Typte {n} keer ‘haha’ met een stalen gezicht'],
    ['roep', (m) => m.text.length > 6 && /\p{L}{4}/u.test(m.text) && m.text === m.text.toUpperCase(), (n) => `____ stuurde ${num(n)} berichten in HOOFDLETTERS. De buren lazen mee.`, 'Hoeveel berichten riep {n} in HOOFDLETTERS?', 'RIEP {n} keer zonder reden'],
    ['sorry', (m) => /\bsorry|\bexcuse/i.test(m.text), (n) => `____ zei ${num(n)} keer sorry. Er zal wel iets geweest zijn.`, 'Hoe vaak zei {n} sorry?', 'Zei {n} keer sorry en leerde er niets uit'],
    ['media', (m) => m.file, (n) => `____ stuurde ${num(n)} foto’s en andere bestanden. De opslag van de groep huilt.`, null, 'Vulde ieders gsm met {n} bestanden'],
    ['kort', (m) => m.text && m.text.length <= 3, (n) => `____ stuurde ${num(n)} berichten van drie tekens of minder. Een mens van weinig letters.`, 'Hoeveel berichten van {n} zijn drie tekens of korter?', 'Antwoordde {n} keer met drie tekens of minder'],
  ];
  const jokes = [];
  const counts = [{ q: 'Hoeveel berichten staan er in de groepschat?', a: list.length, unit: 'berichten', note: '' }, { q: 'Op hoeveel verschillende dagen is er iets gestuurd?', a: new Set(list.map((m) => m.day)).size, unit: 'dagen', note: '' }];
  const crimes = CRIMES.map((text) => ({ by: '*', text }));
  for (const [, test, joke, ask, crime] of facts) {
    const rank = people.map((p) => ({ p, n: of[p.id].filter(test).length })).sort((a, b) => b.n - a.n);
    if (rank[0].n >= 5 && rank[0].n > rank[1].n) jokes.push({ by: rank[0].p.id, text: joke(rank[0].n) });
    if (ask && rank[0].n >= 5) counts.push({ q: ask.replace('{n}', rank[0].p.name), a: rank[0].n, unit: 'berichten', note: rank[1].n ? `${rank[1].p.name} volgt met ${num(rank[1].n)}.` : '' });
    for (const { p, n } of rank.slice(0, 3)) if (n >= 5) crimes.push({ by: p.id, text: crime.replace('{n}', num(n)) });
  }
  const perDay = new Map();
  for (const m of list) perDay.set(m.day, (perDay.get(m.day) || 0) + 1);
  const [busy, most] = [...perDay].sort((a, b) => b[1] - a[1])[0];
  counts.push({ q: 'Hoeveel berichten kwamen er op de drukste dag?', a: most, unit: 'berichten', note: `Dat was ${new Date(busy * 864e5).toLocaleDateString('nl-BE', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' })}.` });

  // Words somebody uses far more than the others.
  const tally = {};
  for (const p of people) { tally[p.id] = new Map(); for (const m of of[p.id]) if (m.ok) for (const w of new Set(words(m.text))) if (w.length > 3 && !STOP.has(w) && !LAUGH.test(w) && !/['’]/.test(w)) tally[p.id].set(w, (tally[p.id].get(w) || 0) + 1); }
  const names = new Set(people.flatMap((p) => words(p.name)));
  for (const p of people) {
    const others = list.length - of[p.id].length;
    const top = [...tally[p.id]].filter(([w, n]) => n >= 6 && !names.has(w)).map(([w, n]) => {
      const rest = people.reduce((s, q) => s + (q === p ? 0 : tally[q.id].get(w) || 0), 0);
      return { w, n, s: n * Math.log((n / of[p.id].length) / ((rest + 0.5) / others)) };
    }).filter((x) => x.s > 3).sort((a, b) => b.s - a.s).slice(0, 5);
    const forms = [(w, n) => `Zeg ‘${w}’ en iedereen denkt aan ____. ${num(n)} keer getypt.`, (w, n) => `Als ‘${w}’ geld kostte, was ____ blut. ${num(n)} keer in de chat.`, (w, n) => `____ typte ${num(n)} keer ‘${w}’. Het toetsenbord vult het al vanzelf aan.`, (w, n) => `Krijgt ____ ooit een standbeeld, dan staat er ‘${w}’ op.`, (w, n) => `Andere mensen hebben een hobby. ____ heeft ‘${w}’, al ${num(n)} keer.`];
    top.forEach(({ w, n }, i) => jokes.push({ by: p.id, text: forms[(i + people.indexOf(p)) % forms.length](w, n) }));
    if (top[0]) counts.push({ q: `Hoeveel berichten van ${p.name} bevatten ‘${top[0].w}’?`, a: top[0].n, unit: 'berichten', note: '' });
    if (top[1]) crimes.push({ by: p.id, text: `Typte ${num(top[1].n)} keer ‘${top[1].w}’ en vindt dat normaal` });
  }
  for (const p of people) { // small groups need a few more
    if (jokes.length >= 16) break;
    const own = of[p.id].filter((m) => m.text);
    const long = Math.max(...own.map((m) => m.text.length));
    jokes.push({ by: p.id, text: `Het langste bericht van ____ telt ${num(long)} tekens. Er is nog niemand aan het einde geraakt.` });
    jokes.push({ by: p.id, text: `____ stuurt berichten van gemiddeld ${num(Math.round(own.reduce((s, m) => s + m.text.length, 0) / own.length))} tekens. Meer zit er niet in.` });
  }

  const pack = { format: 'fagots-pack', name, people, quotes, jokes, fakes, scenes: SCENES, crimes, counts, photos: photos.length >= 3 ? photos : [], moles: MOLES };
  return Object.fromEntries(Object.entries(pack).map(([k, v]) => [k, ['quotes', 'fakes', 'jokes'].includes(k) ? shuffled(v, rng) : v]));
}
