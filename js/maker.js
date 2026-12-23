// The page that makes a spelbestand from a WhatsApp export. It is the same page in two places:
// on the game site it makes the simple version, and on claude.ai it can also ask Claude, on the
// account of whoever opens it. The export itself never leaves the browser.
import { h } from './dom.js';
import { pint } from './pint.js';
import { checkPack, keepPack, takeFile } from './pack.js';
import { readExport } from './whatsapp.js';
import { brew, pickPhotos, prepare, whoIsIn } from './brew.js';
import { askJokes, askRead, askRest, checkDossier, chunks, enrich } from './writer.js';

const GAME = 'https://adb-xyz.github.io/odd-socks/';
const WITH_CLAUDE = 'https://claude.ai/artifact/9WRZXdVd96YXEefXD2zqGb'; // the claude.ai copy of this page
const onSite = !window.claude && !/claude/.test(location.hostname);

const app = document.getElementById('app');
document.getElementById('glasses').append(pint(1), pint(0), pint(3));
const btn = (text, onclick, props) => h('button.btn', { type: 'button', onclick, ...props }, text);
const num = (n) => n.toLocaleString('nl-BE');

let sample = null;
let downloads = null;
const asked = window.claude ? Promise.all([window.claude.use('sample').then((x) => { sample = x; }), window.claude.use('downloads').then((x) => { downloads = x; })]).catch(() => {}) : Promise.resolve();

/* ---------- 1. The export ---------- */

function start(error = '') {
  const err = h('p.err', { role: 'alert' }, error);
  const input = h('input', { type: 'file', id: 'export', accept: '.zip,.txt,application/zip,text/plain', onchange: () => input.files[0] && load(input.files[0]) });
  const drop = h('label.drop', { for: 'export' }, h('span.btn', null, 'Kies de WhatsApp-export'), h('span', null, 'of sleep de zip hierheen'), input);
  drop.addEventListener('dragover', (e) => { e.preventDefault(); drop.classList.add('over'); });
  drop.addEventListener('dragleave', () => drop.classList.remove('over'));
  drop.addEventListener('drop', (e) => { e.preventDefault(); drop.classList.remove('over'); if (e.dataTransfer.files[0]) load(e.dataTransfer.files[0]); });
  app.replaceChildren(h('section', null, h('h2', null, 'Geef je groepschat'), drop, err,
    h('p', null, 'De zip wordt hier in je browser gelezen en nergens naartoe gestuurd.'),
    h('h2', null, 'Zo maak je die zip'),
    h('ol', null, h('li', null, 'Open de groep in WhatsApp op je gsm.'), h('li', null, 'Tik op de naam van de groep of op de drie puntjes, en kies ‘Chat exporteren’.'), h('li', null, 'Kies ‘Met media’, anders speel je zonder foto’s.'), h('li', null, 'Bewaar de zip en kies hem hier.'))));
}

async function load(file) {
  app.replaceChildren(h('section', null, h('h2', null, 'De chat wordt gelezen...')));
  try { review(await readExport(file)); } catch (e) { console.warn(e); start(e.message || 'Dat bestand kan ik niet lezen.'); }
}

/* ---------- 2. Names and photos ---------- */

async function shrinkPhoto(blob) {
  const image = await createImageBitmap(blob, { imageOrientation: 'from-image' });
  const k = Math.min(1, 1100 / image.width, 1000 / image.height);
  const canvas = h('canvas', { width: Math.round(image.width * k), height: Math.round(image.height * k) });
  canvas.getContext('2d').drawImage(image, 0, 0, canvas.width, canvas.height);
  image.close();
  return canvas.toDataURL('image/jpeg', 0.74);
}

function review(chat) {
  const people = whoIsIn(chat.messages);
  if (people.length < 3) return start('In deze chat zitten te weinig mensen. Je hebt er minstens drie nodig.');
  const err = h('p.err', { role: 'alert' });
  const rows = people.map((p, i) => {
    const on = h('input', { type: 'checkbox', id: `on${i}`, checked: true, 'aria-label': `${p.who} speelt mee`, onchange: () => row.classList.toggle('off', !on.checked) });
    const name = h('input', { type: 'text', id: `name${i}`, maxlength: '12', value: p.name, 'aria-label': `Naam van ${p.who} in het spel` });
    const row = h('div', null, on, name, h('small', null, `${p.who}, ${num(p.count)} berichten`));
    return { p, on, name, row };
  });
  const title = h('input', { type: 'text', id: 'title', maxlength: '40', value: chat.name });
  const banned = h('input', { type: 'text', id: 'banned', placeholder: 'bijvoorbeeld een naam of een onderwerp', autocomplete: 'off' });
  const snaps = h('div.snaps');
  const photos = [];
  const status = h('p');
  let busy = Promise.resolve();
  const ids = pickPhotos(chat.messages, chat.photos);
  if (ids.length) {
    status.textContent = 'Foto’s laden...';
    busy = (async () => {
      for (const id of ids) {
        try {
          const photo = { id, src: await shrinkPhoto(await chat.photos.get(id)()), on: true };
          const b = h('button', { type: 'button', 'aria-pressed': 'true', 'aria-label': `Foto ${photos.length + 1}`, onclick: () => { photo.on = !photo.on; b.setAttribute('aria-pressed', String(photo.on)); } }, h('img', { src: photo.src, alt: '' }));
          photos.push(photo);
          snaps.append(b);
        } catch (e) { console.warn('[foto]', id, e?.message); }
      }
      status.textContent = 'Tik op een foto om hem weg te laten. Kijk ze goed na, want ze komen groot op de tv.';
    })();
  } else status.textContent = 'In deze export zitten geen foto’s, dus de ronde Onderschrift valt weg.';

  const collect = async () => {
    const chosen = rows.filter((r) => r.on.checked).map((r) => ({ who: r.p.who, name: r.name.value.trim() }));
    const say = (t) => { err.textContent = t; err.scrollIntoView({ block: 'center' }); return null; };
    if (chosen.length < 3) return say('Kies minstens drie mensen.');
    if (chosen.some((c) => !c.name)) return say('Iemand heeft nog geen naam.');
    if (new Set(chosen.map((c) => c.name.toLowerCase())).size < chosen.length) return say('Twee mensen hebben dezelfde naam. Pas er één aan.');
    err.textContent = '';
    await busy;
    const ready = prepare(chat.messages, chosen, banned.value.split(','));
    const pack = brew(ready, { name: title.value.trim() || chat.name, photos: photos.filter((p) => p.on).map(({ id, src }) => ({ id, src })) });
    try { checkPack(pack); } catch (e) { console.warn(e); return say('Er staat te weinig in deze chat om een spel te vullen.'); }
    return { chat: ready, pack };
  };
  const simple = async () => { const made = await collect(); if (made) finish(made.pack); };
  const funny = async () => { const made = await collect(); if (made) write(made); };

  const make = h('section');
  const draw = () => {
    const { parts } = chunks(prepare(chat.messages, people));
    make.replaceChildren(h('h2', null, 'Maak het spel'), ...(sample ? [
      h('p', null, `Claude leest de chat en kiest de beste berichten, schrijft moppen en stelt aanklachten op. Dat gaat in ${parts.length + 2} vragen en duurt een paar minuten.`),
      h('p', null, 'De tekst van jullie berichten gaat daarvoor naar Claude, op het account waarmee je hier bent aangemeld, en telt mee voor je gebruikslimiet. Foto’s, links en telefoonnummers gaan niet mee, en berichten met woorden over ziekte of verlies ook niet.'),
      h('div.row', null, btn('Laat Claude schrijven', funny), h('button.plain', { type: 'button', onclick: simple }, 'Liever de simpele versie, zonder Claude')),
    ] : [
      h('p', null, 'Het spel kiest zelf berichten, foto’s en cijfers uit de chat. De moppen gaan dan over wat er te tellen valt.'),
      h('div.row', null, btn('Maak het spelbestand', simple)),
      WITH_CLAUDE && onSite && h('p', null, 'Met echte moppen op maat? ', h('a', { href: WITH_CLAUDE }, 'Maak het op claude.ai'), '. Je hebt er een Claude-account en toegang tot die pagina voor nodig.'),
    ].filter(Boolean)));
  };
  draw();
  asked.then(draw);
  app.replaceChildren(
    h('section', null, h('h2', null, 'Wie speelt er mee?'), h('p', null, 'Geef iedereen de naam die jullie gebruiken. Vink uit wie er niet bij hoort.'), h('div.people', null, rows.map((r) => r.row)),
      h('label.field', { for: 'title' }, 'Naam van de groep', title),
      h('label.field', { for: 'banned' }, 'Hier praten we niet over', h('span', null, 'Berichten met deze woorden doen niet mee. Zet een komma tussen de woorden.'), banned)),
    h('section', null, h('h2', null, 'Welke foto’s mogen erin?'), status, snaps),
    err, make);
  scrollTo(0, 0);
}

/* ---------- 3. Claude writes ---------- */

const WHY = {
  not_granted: 'Claude kreeg geen toestemming. Je kan nog altijd de simpele versie maken.',
  rate_limited: 'Je zit even aan de limiet van Claude. Wacht een tijdje en ga dan verder. Wat klaar is, blijft bewaard zolang deze pagina open staat.',
  session_expired: 'Je bent afgemeld bij Claude. Meld je opnieuw aan en ga verder.',
  refused: 'Claude wou dit stuk niet schrijven. Sla het over, of zet een gevoelig onderwerp bij ‘Hier praten we niet over’.',
  sampling_disabled: 'Claude is op dit account niet beschikbaar. Maak de simpele versie.',
};

async function write({ chat, pack }) {
  const { people } = chat;
  const { parts, sent, all } = chunks(chat);
  const done = { read: parts.map(() => null), jokes: null, rest: null };
  const dossier = () => done.read.flatMap((r) => checkDossier(people, r));
  const jobs = [
    ...parts.map((part, i) => ({ label: `Deel ${i + 1} van ${parts.length} van de chat lezen`, ask: () => askRead(people, part, i + 1, parts.length), keep: (x) => { done.read[i] = x; } })),
    { label: 'Moppen schrijven', ask: () => askJokes(people, dossier()), keep: (x) => { done.jokes = x; }, tier: 'complex', needs: true },
    { label: 'Aanklachten, situaties en opdrachten bedenken', ask: () => askRest(people, dossier()), keep: (x) => { done.rest = x; }, needs: true },
  ];
  const lines = jobs.map((j) => h('li', null, j.label));
  const err = h('p.err', { role: 'alert' });
  const row = h('div.row');
  app.replaceChildren(h('section', null, h('h2', null, 'Claude is bezig'), h('p', null, sent < all ? `Je chat is erg lang. Claude leest de ${num(sent)} sterkste van ${num(all)} berichten. Laat deze pagina open.` : `Claude leest ${num(sent)} berichten. Laat deze pagina open.`), h('ul.steps', null, lines), err, row));
  scrollTo(0, 0);
  const wrapUp = () => finish(enrich(pack, chat, { read: done.read.filter(Boolean), jokes: done.jokes, rest: done.rest }));

  const run = async (from) => {
    err.textContent = '';
    for (let i = from; i < jobs.length; i++) {
      const job = jobs[i];
      if (job.needs && !dossier().length) { lines[i].className = 'fail'; continue; }
      const stop = new AbortController();
      row.replaceChildren(h('button.plain', { type: 'button', onclick: () => stop.abort() }, 'Stop'));
      lines[i].className = 'now';
      try {
        job.keep(await sample.json(job.ask(), { signal: stop.signal, modelTier: job.tier || 'default', onText: ({ text }) => { lines[i].textContent = `${job.label} (${num(text.length)} tekens)`; } }));
        lines[i].className = 'done';
        lines[i].textContent = job.label;
      } catch (e) {
        console.warn('[claude]', e?.code, e?.message);
        lines[i].className = 'fail';
        lines[i].textContent = job.label;
        err.textContent = e?.code === 'cancelled' ? 'Gestopt.' : WHY[e?.code] || 'Dat stuk is mislukt. Probeer het nog eens.';
        const never = ['not_granted', 'sampling_disabled', 'not_declared', 'capability_disabled', 'capability_removed'].includes(e?.code);
        row.replaceChildren(...[!never && btn('Probeer dit stuk opnieuw', () => run(i)), !never && i < jobs.length - 1 && h('button.plain', { type: 'button', onclick: () => run(i + 1) }, 'Sla dit stuk over'), h('button.plain', { type: 'button', onclick: wrapUp }, done.read.some(Boolean) ? 'Maak het spel met wat er is' : 'Maak de simpele versie')].filter(Boolean));
        return;
      }
    }
    wrapUp();
  };
  run(0);
}

/* ---------- 4. Done ---------- */

function finish(pack) {
  try { checkPack(pack); } catch (e) { console.warn(e); return start('Het is niet gelukt om een spel te maken van deze chat.'); }
  const json = JSON.stringify(pack);
  const filename = `spelbestand-${pack.name.toLowerCase().normalize('NFD').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'groep'}.json`;
  const err = h('p.err', { role: 'alert' });
  const save = async () => {
    err.textContent = '';
    if (onSite) {
      const url = URL.createObjectURL(new Blob([json], { type: 'application/json' }));
      h('a', { href: url, download: filename }).click();
      setTimeout(() => URL.revokeObjectURL(url), 60000);
      return;
    }
    try { await downloads.save({ filename, data: json }); } catch (e) { if (e?.code !== 'declined') err.textContent = e?.code === 'host_unavailable' ? 'Deze app kan geen bestanden bewaren. Open deze pagina in een browser op een computer.' : 'Bewaren is niet gelukt. Probeer het nog eens.'; }
  };
  const play = async () => { await keepPack(pack); location.href = './'; };
  const tally = [['citaten', pack.quotes], ['moppen', pack.jokes], ['berichten om te vervalsen', pack.fakes], ['aanklachten', pack.crimes], ['cijfers', pack.counts], ['foto’s', pack.photos]];
  const canSave = onSite || downloads;
  app.replaceChildren(h('section', null, h('h2', null, `${pack.name} is klaar om te spelen`),
    h('ul.tally-list', null, tally.map(([t, l]) => h('li', null, h('b', null, l.length), t))),
    onSite ? h('p', null, 'Speel meteen op deze computer, of bewaar het bestand voor een andere tv.')
      : canSave ? h('p', null, 'Bewaar het bestand, open het spel op de computer aan de tv en kies het daar.') : h('p', null, 'Deze pagina mag hier geen bestanden bewaren. Vraag de eigenaar van de pagina om het bestand te maken.'),
    h('p', null, 'In het bestand staan echte berichten en foto’s. Deel het alleen met je vrienden.'),
    h('div.row', null, onSite && btn('Speel nu', play), canSave && btn('Bewaar het spelbestand', save), !onSite && h('a', { href: GAME, target: '_blank', rel: 'noopener' }, 'Open het spel')),
    err, h('button.plain', { type: 'button', onclick: () => start() }, 'Opnieuw beginnen')));
  scrollTo(0, 0);
}

start();
if (onSite) takeFile().then((file) => { if (file) load(file); }); // picked on the TV page
