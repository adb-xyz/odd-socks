// The page that makes a spelbestand from a WhatsApp export. It is the same page in two places:
// on the game site it makes the simple version, and on claude.ai it can also ask Claude, on the
// account of whoever opens it. The export itself never leaves the browser.
import { h } from './dom.js';
import { L, flags, num, setLang, lang } from './lang.js';
import { pint } from './pint.js';
import { checkPack, keepPack, takeFile } from './pack.js';
import { readExport } from './whatsapp.js';
import { brew, pickPhotos, prepare, whoIsIn } from './brew.js';
import { askJokes, askRead, askRest, checkDossier, chunks, enrich, addEnglish, askEnglish, untranslated } from './writer.js';

const GAME = 'https://adb-xyz.github.io/odd-socks/';
const WITH_CLAUDE = 'https://claude.ai/artifact/9WRZXdVd96YXEefXD2zqGb'; // the claude.ai copy of this page
const onSite = !window.claude && !/claude/.test(location.hostname);

const app = document.getElementById('app');
document.getElementById('glasses').append(pint(1), pint(0), pint(3));
const btn = (text, onclick, props) => h('button.btn', { type: 'button', onclick, ...props }, text);

let sample = null;
let downloads = null;
const asked = window.claude ? Promise.all([window.claude.use('sample').then((x) => { sample = x; }), window.claude.use('downloads').then((x) => { downloads = x; })]).catch(() => {}) : Promise.resolve();

/* ---------- 1. The export ---------- */

/** Title and flags. The language can only change before a chat is open, so nothing typed is lost. */
function head(open) {
  document.title = L('Spelbestand uit WhatsApp', 'Game file from WhatsApp');
  document.querySelector('h1').textContent = L('Van groepschat naar spel', 'From group chat to game');
  document.getElementById('flags').replaceChildren(...(open ? [flags(() => start())] : []));
}

function start(error = '') {
  head(true);
  const err = h('p.err', { role: 'alert' }, error);
  const input = h('input', { type: 'file', id: 'export', accept: '.zip,.txt,application/zip,text/plain', onchange: () => input.files[0] && load(input.files[0]) });
  const drop = h('label.drop', { for: 'export' }, h('span.btn', null, L('Kies de WhatsApp-export', 'Choose the WhatsApp export')), h('span', null, L('of sleep de zip hierheen', 'or drop the zip here')), input);
  drop.addEventListener('dragover', (e) => { e.preventDefault(); drop.classList.add('over'); });
  drop.addEventListener('dragleave', () => drop.classList.remove('over'));
  drop.addEventListener('drop', (e) => { e.preventDefault(); drop.classList.remove('over'); if (e.dataTransfer.files[0]) load(e.dataTransfer.files[0]); });
  app.replaceChildren(h('section', null, h('h2', null, L('Geef je groepschat', 'Hand over your group chat')), drop, err,
    h('p', null, L('De zip wordt hier in je browser gelezen en nergens naartoe gestuurd.', 'The zip is read here in your browser and sent nowhere.')),
    h('h2', null, L('Zo maak je die zip', 'How to make that zip')),
    h('ol', null, h('li', null, L('Open de groep in WhatsApp op je gsm.', 'Open the group in WhatsApp on your phone.')), h('li', null, L('Tik op de naam van de groep of op de drie puntjes, en kies ‘Chat exporteren’.', 'Tap the group name or the three dots, and choose ‘Export chat’.')), h('li', null, L('Kies ‘Met media’, anders speel je zonder foto’s.', 'Choose ‘Include media’, otherwise you play without photos.')), h('li', null, L('Bewaar de zip en kies hem hier.', 'Save the zip and choose it here.')))));
}

async function load(file) {
  head(false);
  app.replaceChildren(h('section', null, h('h2', null, L('De chat wordt gelezen...', 'Reading the chat...'))));
  try { review(await readExport(file)); } catch (e) { console.warn(e); start(e.message || L('Dat bestand kan ik niet lezen.', "I can't read that file.")); }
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
  if (people.length < 3) return start(L('In deze chat zitten te weinig mensen. Je hebt er minstens drie nodig.', 'There are too few people in this chat. You need at least three.'));
  const err = h('p.err', { role: 'alert' });
  const rows = people.map((p, i) => {
    const on = h('input', { type: 'checkbox', id: `on${i}`, checked: true, 'aria-label': L(`${p.who} speelt mee`, `${p.who} plays`), onchange: () => row.classList.toggle('off', !on.checked) });
    const name = h('input', { type: 'text', id: `name${i}`, maxlength: '12', value: p.name, 'aria-label': L(`Naam van ${p.who} in het spel`, `Name of ${p.who} in the game`) });
    const row = h('div', null, on, name, h('small', null, L(`${p.who}, ${num(p.count)} berichten`, `${p.who}, ${num(p.count)} messages`)));
    return { p, on, name, row };
  });
  const title = h('input', { type: 'text', id: 'title', maxlength: '40', value: chat.name });
  const banned = h('input', { type: 'text', id: 'banned', placeholder: L('bijvoorbeeld een naam of een onderwerp', 'a name or a subject, for example'), autocomplete: 'off' });
  const snaps = h('div.snaps');
  const photos = [];
  const status = h('p');
  let busy = Promise.resolve();
  const ids = pickPhotos(chat.messages, chat.photos);
  if (ids.length) {
    status.textContent = L('Foto’s laden...', 'Loading photos...');
    busy = (async () => {
      for (const id of ids) {
        try {
          const photo = { id, src: await shrinkPhoto(await chat.photos.get(id)()), on: true };
          const b = h('button', { type: 'button', 'aria-pressed': 'true', 'aria-label': L(`Foto ${photos.length + 1}`, `Photo ${photos.length + 1}`), onclick: () => { photo.on = !photo.on; b.setAttribute('aria-pressed', String(photo.on)); } }, h('img', { src: photo.src, alt: '' }));
          photos.push(photo);
          snaps.append(b);
        } catch (e) { console.warn('[foto]', id, e?.message); }
      }
      status.textContent = L('Tik op een foto om hem weg te laten. Kijk ze goed na, want ze komen groot op de tv.', 'Tap a photo to leave it out. Check them well, because they appear large on the TV.');
    })();
  } else status.textContent = L('In deze export zitten geen foto’s, dus de ronde Onderschrift valt weg.', 'There are no photos in this export, so the Caption round is skipped.');

  const collect = async () => {
    const chosen = rows.filter((r) => r.on.checked).map((r) => ({ who: r.p.who, name: r.name.value.trim() }));
    const say = (t) => { err.textContent = t; err.scrollIntoView({ block: 'center' }); return null; };
    if (chosen.length < 3) return say(L('Kies minstens drie mensen.', 'Choose at least three people.'));
    if (chosen.some((c) => !c.name)) return say(L('Iemand heeft nog geen naam.', 'Somebody has no name yet.'));
    if (new Set(chosen.map((c) => c.name.toLowerCase())).size < chosen.length) return say(L('Twee mensen hebben dezelfde naam. Pas er één aan.', 'Two people have the same name. Change one of them.'));
    err.textContent = '';
    await busy;
    const ready = prepare(chat.messages, chosen, banned.value.split(','));
    const pack = brew(ready, { name: title.value.trim() || chat.name, photos: photos.filter((p) => p.on).map(({ id, src }) => ({ id, src })) });
    try { checkPack(pack); } catch (e) { console.warn(e); return say(L('Er staat te weinig in deze chat om een spel te vullen.', 'There is not enough in this chat to fill a game.')); }
    return { chat: ready, pack };
  };
  const simple = async () => { const made = await collect(); if (made) finish(made.pack); };
  const funny = async () => { const made = await collect(); if (made) write(made); };

  const make = h('section');
  const draw = () => {
    const { parts } = chunks(prepare(chat.messages, people));
    make.replaceChildren(h('h2', null, L('Maak het spel', 'Make the game')), ...(sample ? [
      h('p', null, L(`Claude leest de chat en kiest de beste berichten, schrijft moppen en stelt aanklachten op. Dat gaat in ${parts.length + 2} vragen en duurt een paar minuten.`, `Claude reads the chat and picks the best messages, writes jokes and draws up charges, in Flemish and in English. That takes ${parts.length + 4} questions and several minutes.`)),
      h('p', null, L('De tekst van jullie berichten gaat daarvoor naar Claude, op het account waarmee je hier bent aangemeld, en telt mee voor je gebruikslimiet. Foto’s, links en telefoonnummers gaan niet mee, en berichten met woorden over ziekte of verlies ook niet.', 'For that, the text of your messages goes to Claude, on the account you are signed in with here, and it counts towards your usage limit. Photos, links and phone numbers are left out, and so are messages with words about illness or loss.')),
      h('div.row', null, btn(L('Laat Claude schrijven', 'Let Claude write'), funny), h('button.plain', { type: 'button', onclick: simple }, L('Liever de simpele versie, zonder Claude', 'Just the simple version, without Claude'))),
    ] : [
      h('p', null, L('Het spel kiest zelf berichten, foto’s en cijfers uit de chat. De moppen gaan dan over wat er te tellen valt.', 'The game picks messages, photos and numbers from the chat by itself. The jokes are then about whatever can be counted.')),
      h('div.row', null, btn(L('Maak het spelbestand', 'Make the game file'), simple)),
      WITH_CLAUDE && onSite && h('p', null, L('Met echte moppen op maat? ', 'Want real jokes about your group? '), h('a', { href: WITH_CLAUDE }, L('Maak het op claude.ai', 'Make it on claude.ai')), L('. Je hebt er een Claude-account en toegang tot die pagina voor nodig.', '. You need a Claude account and access to that page.')),
    ].filter(Boolean)));
  };
  draw();
  asked.then(draw);
  app.replaceChildren(
    h('section', null, h('h2', null, L('Wie speelt er mee?', 'Who is playing?')), h('p', null, L('Geef iedereen de naam die jullie gebruiken. Vink uit wie er niet bij hoort.', 'Give everyone the name you use for them. Untick anyone who should not be in it.')), h('div.people', null, rows.map((r) => r.row)),
      h('label.field', { for: 'title' }, L('Naam van de groep', 'Name of the group'), title),
      h('label.field', { for: 'banned' }, L('Hier praten we niet over', "We don't talk about this"), h('span', null, L('Berichten met deze woorden doen niet mee. Zet een komma tussen de woorden.', 'Messages with these words are left out. Put a comma between the words.')), banned)),
    h('section', null, h('h2', null, L('Welke foto’s mogen erin?', 'Which photos can be used?')), status, snaps),
    err, make);
  scrollTo(0, 0);
}

/* ---------- 3. Claude writes ---------- */

const why = (code) => ({
  not_granted: L('Claude kreeg geen toestemming. Je kan nog altijd de simpele versie maken.', 'Claude did not get permission. You can still make the simple version.'),
  rate_limited: L('Je zit even aan de limiet van Claude. Wacht een tijdje en ga dan verder. Wat klaar is, blijft bewaard zolang deze pagina open staat.', "You have reached Claude's limit for now. Wait a while and then go on. What is done stays, as long as this page is open."),
  session_expired: L('Je bent afgemeld bij Claude. Meld je opnieuw aan en ga verder.', 'You are signed out of Claude. Sign in again and go on.'),
  refused: L('Claude wou dit stuk niet schrijven. Sla het over, of zet een gevoelig onderwerp bij ‘Hier praten we niet over’.', 'Claude would not write this part. Skip it, or start again and put a sensitive subject under ‘We don’t talk about this’.'),
  sampling_disabled: L('Claude is op dit account niet beschikbaar. Maak de simpele versie.', 'Claude is not available on this account. Make the simple version.'),
})[code];

async function write({ chat, pack }) {
  const { people } = chat;
  const { parts, sent, all } = chunks(chat);
  const done = { read: parts.map(() => null), jokes: null, rest: null, english: [] };
  const written = () => enrich(pack, chat, { read: done.read.filter(Boolean), jokes: done.jokes, rest: done.rest });
  let texts = [[], []]; // what is left to put in English, in two halves
  const dossier = () => done.read.flatMap((r) => checkDossier(people, r));
  const jobs = [
    ...parts.map((part, i) => ({ label: L(`Deel ${i + 1} van ${parts.length} van de chat lezen`, `Read part ${i + 1} of ${parts.length} of the chat`), ask: () => askRead(people, part, i + 1, parts.length), keep: (x) => { done.read[i] = x; } })),
    { label: L('Moppen schrijven', 'Write jokes'), ask: () => askJokes(people, dossier()), keep: (x) => { done.jokes = x; }, tier: 'complex', needs: true },
    { label: L('Aanklachten, situaties en opdrachten bedenken', 'Think up charges, scenes and tasks'), ask: () => askRest(people, dossier()), keep: (x) => { done.rest = x; }, needs: true },
    ...[0, 1].map((half) => ({
      label: L(`In het Engels zetten, deel ${half + 1} van 2`, `Put it in English, part ${half + 1} of 2`),
      ask: () => { if (!half) { const all = untranslated(written()); texts = [all.slice(0, Math.ceil(all.length / 2)), all.slice(Math.ceil(all.length / 2))]; } return askEnglish(texts[half]); },
      keep: (x) => { done.english[half] = x; },
      needs: true,
    })),
  ];
  const lines = jobs.map((j) => h('li', null, j.label));
  const err = h('p.err', { role: 'alert' });
  const row = h('div.row');
  app.replaceChildren(h('section', null, h('h2', null, L('Claude is bezig', 'Claude is working')), h('p', null, sent < all ? L(`Je chat is erg lang. Claude leest de ${num(sent)} sterkste van ${num(all)} berichten. Laat deze pagina open.`, `Your chat is very long. Claude reads the ${num(sent)} strongest of ${num(all)} messages. Keep this page open.`) : L(`Claude leest ${num(sent)} berichten. Laat deze pagina open.`, `Claude reads ${num(sent)} messages. Keep this page open.`)), h('ul.steps', null, lines), err, row));
  scrollTo(0, 0);
  const wrapUp = () => finish(done.english.reduce((p, x, half) => addEnglish(p, texts[half], x), written()));

  const run = async (from) => {
    err.textContent = '';
    for (let i = from; i < jobs.length; i++) {
      const job = jobs[i];
      if (job.needs && !dossier().length) { lines[i].className = 'fail'; continue; }
      const stop = new AbortController();
      row.replaceChildren(h('button.plain', { type: 'button', onclick: () => stop.abort() }, 'Stop'));
      lines[i].className = 'now';
      try {
        job.keep(await sample.json(job.ask(), { signal: stop.signal, modelTier: job.tier || 'default', onText: ({ text }) => { lines[i].textContent = L(`${job.label} (${num(text.length)} tekens)`, `${job.label} (${num(text.length)} characters)`); } }));
        lines[i].className = 'done';
        lines[i].textContent = job.label;
      } catch (e) {
        console.warn('[claude]', e?.code, e?.message);
        lines[i].className = 'fail';
        lines[i].textContent = job.label;
        err.textContent = e?.code === 'cancelled' ? L('Gestopt.', 'Stopped.') : why(e?.code) || L('Dat stuk is mislukt. Probeer het nog eens.', 'That part failed. Try again.');
        const never = ['not_granted', 'sampling_disabled', 'not_declared', 'capability_disabled', 'capability_removed'].includes(e?.code);
        row.replaceChildren(...[!never && btn(L('Probeer dit stuk opnieuw', 'Try this part again'), () => run(i)), !never && i < jobs.length - 1 && h('button.plain', { type: 'button', onclick: () => run(i + 1) }, L('Sla dit stuk over', 'Skip this part')), h('button.plain', { type: 'button', onclick: wrapUp }, done.read.some(Boolean) ? L('Maak het spel met wat er is', 'Make the game with what there is') : L('Maak de simpele versie', 'Make the simple version'))].filter(Boolean));
        return;
      }
    }
    wrapUp();
  };
  run(0);
}

/* ---------- 4. Done ---------- */

function finish(pack) {
  try { checkPack(pack); } catch (e) { console.warn(e); return start(L('Het is niet gelukt om een spel te maken van deze chat.', 'Making a game from this chat did not work.')); }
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
    try { await downloads.save({ filename, data: json }); } catch (e) { if (e?.code !== 'declined') err.textContent = e?.code === 'host_unavailable' ? L('Deze app kan geen bestanden bewaren. Open deze pagina in een browser op een computer.', 'This app cannot save files. Open this page in a browser on a computer.') : L('Bewaren is niet gelukt. Probeer het nog eens.', 'Saving did not work. Try again.'); }
  };
  const play = async () => { await keepPack(pack); location.href = './'; };
  const tally = [[L('citaten', 'quotes'), pack.quotes], [L('moppen', 'jokes'), pack.jokes], [L('berichten om te vervalsen', 'messages to forge'), pack.fakes], [L('aanklachten', 'charges'), pack.crimes], [L('cijfers', 'numbers'), pack.counts], [L('foto’s', 'photos'), pack.photos]];
  const canSave = onSite || downloads;
  app.replaceChildren(h('section', null, h('h2', null, L(`${pack.name} is klaar om te spelen`, `${pack.name} is ready to play`)),
    h('ul.tally-list', null, tally.map(([t, l]) => h('li', null, h('b', null, l.length), t))),
    onSite ? h('p', null, L('Speel meteen op deze computer, of bewaar het bestand voor een andere tv.', 'Play right away on this computer, or save the file for another TV.'))
      : canSave ? h('p', null, L('Bewaar het bestand, open het spel op de computer aan de tv en kies het daar.', 'Save the file, open the game on the computer at the TV and choose it there.')) : h('p', null, L('Deze pagina mag hier geen bestanden bewaren. Vraag de eigenaar van de pagina om het bestand te maken.', 'This page may not save files here. Ask the owner of the page to make the file.')),
    h('p', null, L('In het bestand staan echte berichten en foto’s. Deel het alleen met je vrienden.', 'The file holds real messages and photos. Only share it with your friends.')),
    h('div.row', null, onSite && btn(L('Speel nu', 'Play now'), play), canSave && btn(L('Bewaar het spelbestand', 'Save the game file'), save), !onSite && h('a', { href: GAME, target: '_blank', rel: 'noopener' }, L('Open het spel', 'Open the game'))),
    err, h('button.plain', { type: 'button', onclick: () => start() }, L('Opnieuw beginnen', 'Start again'))));
  scrollTo(0, 0);
}

setLang(lang());
start();
if (onSite) takeFile().then((file) => { if (file) load(file); }); // picked on the TV page
