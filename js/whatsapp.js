// Reads a WhatsApp export (the zip, or just the txt) inside the browser. Nothing is uploaded.
import { L } from './lang.js';

/* ---------- The zip ---------- */

const u16 = (v, i) => v.getUint16(i, true);
const u32 = (v, i) => v.getUint32(i, true);
const view = async (blob) => new DataView(await blob.arrayBuffer());
const broken = () => new Error(L('Deze zip kan ik niet lezen. Exporteer de chat opnieuw en probeer nog eens.', "I can't read this zip. Export the chat again and try once more."));

/** Lists a zip without reading it whole, because exports with video are huge. */
export async function openZip(file) {
  const tailAt = Math.max(0, file.size - 65557);
  const tail = await view(file.slice(tailAt));
  let end = tail.byteLength - 22;
  while (end >= 0 && u32(tail, end) !== 0x06054b50) end--;
  if (end < 0 || u32(tail, end + 16) === 0xffffffff) throw broken();
  const [size, at, total] = [u32(tail, end + 12), u32(tail, end + 16), u16(tail, end + 10)];
  const dir = await view(file.slice(at, at + size));
  const entries = [];
  for (let i = 0, n = 0; n < total; n++) {
    if (i + 46 > dir.byteLength || u32(dir, i) !== 0x02014b50) throw broken();
    const name = u16(dir, i + 28);
    entries.push({ name: new TextDecoder().decode(new Uint8Array(dir.buffer, i + 46, name)), method: u16(dir, i + 10), packed: u32(dir, i + 20), size: u32(dir, i + 24), at: u32(dir, i + 42) });
    i += 46 + name + u16(dir, i + 30) + u16(dir, i + 32);
  }
  const read = async (entry) => {
    const head = await view(file.slice(entry.at, entry.at + 30));
    if (head.byteLength < 30 || u32(head, 0) !== 0x04034b50) throw broken();
    const from = entry.at + 30 + u16(head, 26) + u16(head, 28);
    const body = file.slice(from, from + entry.packed);
    if (entry.method === 0) return body;
    if (entry.method !== 8) throw broken();
    return new Response(body.stream().pipeThrough(new DecompressionStream('deflate-raw'))).blob();
  };
  return { entries, read };
}

/* ---------- The chat text ---------- */

// "06/12/20, 16:51 - Naam: tekst" (Android) and "[06/12/2020, 16:51:07] Naam: tekst" (iPhone)
const LINE = /^\u200e?\[?(\d{1,4})[/.-](\d{1,2})[/.-](\d{1,4}),?\s+(\d{1,2})[:.](\d{2})(?:[:.]\d{2})?\s*([ap])?\.?\s?m?\.?\]?\s*(?:-\s)?(.*)$/i;
const FILE = /<(?:attached|bijgevoegd|bijlage): ([^>]+)>|([\w()+ .-]+\.\w{2,5}) \((?:file attached|bestand bijgevoegd|bestand toegevoegd)\)/i;
const MEDIA = /^<[^>]*(?:omitted|weggelaten)[^>]*>\s*/i;
const GONE = /^(?:this message was deleted|you deleted this message|dit bericht is verwijderd|(?:je|u) hebt dit bericht verwijderd|dit bericht werd verwijderd|null)\.?$|^(?:poll|peiling):|^(?:location|locatie|live location|live locatie):/i;
const EDITED = /\s*<(?:this message was edited|dit bericht is bewerkt|dit bericht werd bewerkt)>\s*$/i;

/** Returns [{ who, text, file, year, hour, day, at }] in order. Notices without a sender are left out. */
export function parseChat(raw) {
  const rows = [];
  for (const line of raw.replace(/\r/g, '').split('\n')) {
    const m = LINE.exec(line.replace(/[\u202f\u00a0]/g, ' '));
    if (m) rows.push({ m, body: m[7] });
    else if (rows.length) rows[rows.length - 1].body += '\n' + line;
  }
  const monthFirst = !rows.some(({ m }) => m[1].length < 3 && Number(m[1]) > 12) && rows.some(({ m }) => Number(m[2]) > 12);
  const messages = [];
  for (const { m, body } of rows) {
    const cut = /^(?:~\s?)?\u200e?([^:\n]{1,60}): ?([\s\S]*)$/.exec(body);
    if (!cut) continue;
    const iso = m[1].length === 4;
    const [y, mo, d] = iso ? [m[1], m[2], m[3]] : monthFirst ? [m[3], m[1], m[2]] : [m[3], m[2], m[1]];
    const year = Number(y) < 100 ? 2000 + Number(y) : Number(y);
    let hour = Number(m[4]);
    if (m[6]) hour = (hour % 12) + (m[6].toLowerCase() === 'p' ? 12 : 0);
    const day = Date.UTC(year, Number(mo) - 1, Number(d)) / 864e5;
    let text = cut[2];
    const found = FILE.exec(text);
    const file = found ? (found[1] || found[2]).trim() : null;
    if (found) text = text.replace(FILE, '');
    else if (/^\u200e/.test(text)) text = ''; // iPhone marks its own notices this way
    text = text.replace(/[\u200e\u200f\u2068\u2069]/g, '').replace(MEDIA, '').replace(EDITED, '').trim();
    if (GONE.test(text)) text = '';
    messages.push({ who: cut[1].replace(/[\u200e\u202a\u202c]/g, '').trim(), text, file, year, hour, day, at: day * 1440 + hour * 60 + Number(m[5]) });
  }
  return messages;
}

/* ---------- Together ---------- */

const chatName = (file) => file.replace(/\.(zip|txt)$/i, '').replace(/_/g, ' ').replace(/\s*\(\d+\)$/, '').replace(/^WhatsApp[ -]?chat\s*(?:with|met|-)?\s*/i, '').trim();

/** Reads the uploaded file: the chat's name, its messages, and a way to get at its photos. */
export async function readExport(file) {
  let raw;
  let zip = null;
  if (/\.txt$/i.test(file.name)) raw = await file.text();
  else {
    zip = await openZip(file);
    const txt = zip.entries.filter((e) => /\.txt$/i.test(e.name) && !e.name.startsWith('__MACOSX')).sort((a, b) => /chat/i.test(b.name) - /chat/i.test(a.name) || b.size - a.size)[0];
    if (!txt) throw new Error(L('In deze zip zit geen WhatsApp-chat.', 'There is no WhatsApp chat in this zip.'));
    raw = await (await zip.read(txt)).text();
  }
  const messages = parseChat(raw);
  if (messages.length < 100) throw new Error(L('Ik vind te weinig berichten. Is dit wel een export van een WhatsApp-groep?', "I can't find enough messages. Is this really an export of a WhatsApp group?"));
  const photos = new Map((zip?.entries || []).filter((e) => /\.jpe?g$/i.test(e.name) && e.size > 15000 && e.size < 12e6).map((e) => [e.name.split('/').pop(), () => zip.read(e)]));
  return { name: chatName(file.name) || L('Onze groep', 'Our group'), messages, photos };
}
