// TEMPORARY: a link that brings its own game file. The file sits encrypted on the branch
// "temporary-pack"; the key is only in the link, after the #, which browsers never send along.
// To remove it: delete that branch, this file and every line marked "link"
// in js/host.js, css/tv.css and test/solo.e2e.js.
const FILE = 'https://raw.githubusercontent.com/adb-xyz/odd-socks/temporary-pack/pack.bin';

export const key = location.hash.match(/^#g=([\w-]{22})$/)?.[1];

/** Fetches and unlocks the game file. Throws when the link is wrong or has been removed. */
export async function fetchPack() {
  const res = await fetch(FILE);
  if (!res.ok) throw new Error(`file ${res.status}`);
  const data = new Uint8Array(await res.arrayBuffer());
  const raw = Uint8Array.from(atob(key.replace(/-/g, '+').replace(/_/g, '/')), (c) => c.charCodeAt(0));
  const aes = await crypto.subtle.importKey('raw', raw, 'AES-GCM', false, ['decrypt']);
  const zipped = await crypto.subtle.decrypt({ name: 'AES-GCM', iv: data.subarray(0, 12) }, aes, data.subarray(12));
  return new Response(new Blob([zipped]).stream().pipeThrough(new DecompressionStream('gzip'))).json();
}
