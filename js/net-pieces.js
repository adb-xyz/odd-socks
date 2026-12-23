// Long answers (drawings) travel in pieces of this many characters.
export const PIECE = 580;

/** Undo the splitting above: { key: { json, parts } }, leaving out what is not complete yet. */
export function assemble(acts = {}) {
  const out = {};
  const split = {};
  for (const [name, text] of Object.entries(acts)) {
    const [key, i, count] = name.split('~');
    if (count === undefined) { out[key] = { json: text, parts: [name] }; continue; }
    (split[key] ??= { count: Number(count), texts: [], parts: [] }).texts[Number(i)] = text;
    split[key].parts.push(name);
  }
  for (const [key, { count, texts, parts }] of Object.entries(split)) {
    if (parts.length === count) out[key] = { json: texts.join(''), parts };
  }
  return out;
}
