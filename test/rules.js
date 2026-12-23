// Checks database.rules.json against the emulator, over REST with fake users.
import assert from 'node:assert/strict';
const base = 'http://127.0.0.1:9000/rooms';
const token = (uid) => {
  const b64 = (o) => Buffer.from(JSON.stringify(o)).toString('base64url');
  const now = Math.floor(Date.now() / 1000);
  return `${b64({ alg: 'none', typ: 'JWT' })}.${b64({ sub: uid, user_id: uid, iat: now, exp: now + 3600, aud: 'demo-odd-socks', iss: 'https://securetoken.google.com/demo-odd-socks', firebase: { sign_in_provider: 'anonymous' } })}.`;
};
async function call(uid, method, path, body) {
  const auth = uid ? `&auth=${token(uid)}` : '';
  const r = await fetch(`${base}/${path}.json?ns=demo-odd-socks-default-rtdb${auth}`, { method, body: body === undefined ? undefined : JSON.stringify(body) });
  return r.ok;
}
export async function checkRules() {
  const yes = async (what, ...a) => assert.equal(await call(...a), true, 'should be allowed: ' + what);
  const no = async (what, ...a) => assert.equal(await call(...a), false, 'should be refused: ' + what);
  const ts = { '.sv': 'timestamp' };
  await no('signed out opens a room', null, 'PUT', 'BBBB', { meta: { host: 'tv', at: ts, tv: true } });
  await no('player writes into a room that does not exist', 'ann', 'PUT', 'BBBB/up/ann/hello', 'x');
  await no('open a room in somebody else\'s name', 'eve', 'PUT', 'BBBB', { meta: { host: 'tv', at: ts, tv: true } });
  await no('odd room code', 'tv', 'PUT', 'bb1', { meta: { host: 'tv', at: ts, tv: true } });
  await yes('host opens a room', 'tv', 'PUT', 'BBBB', { meta: { host: 'tv', at: ts, tv: true } });
  await no('steal a live room', 'eve', 'PUT', 'BBBB', { meta: { host: 'eve', at: ts, tv: true } });
  await no('delete somebody else\'s room', 'eve', 'DELETE', 'BBBB');
  await no('list all rooms', 'tv', 'GET', '');
  await yes('player looks up the room', 'ann', 'GET', 'BBBB/meta');
  await yes('player says hello', 'ann', 'PUT', 'BBBB/up/ann/hello', 'x');
  await yes('player answers', 'ann', 'PUT', 'BBBB/up/ann/acts/g1-1-w-0', '{"t":"hi"}');
  await no('huge answer', 'ann', 'PUT', 'BBBB/up/ann/acts/g1-1-w-0', 'x'.repeat(700));
  await no('unknown field', 'ann', 'PUT', 'BBBB/up/ann/junk', 'x');
  await no('answer for somebody else', 'eve', 'PUT', 'BBBB/up/ann/acts/g1-1-w-0', '{"t":"no"}');
  await no('peek at answers', 'eve', 'GET', 'BBBB/up');
  await yes('host reads answers', 'tv', 'GET', 'BBBB/up');
  await yes('host clears an answer', 'tv', 'DELETE', 'BBBB/up/ann/acts/g1-1-w-0');
  await yes('host sends a screen', 'tv', 'PUT', 'BBBB/down/ann', '{}');
  await yes('player reads own screen', 'ann', 'GET', 'BBBB/down/ann');
  await no('player reads another screen', 'eve', 'GET', 'BBBB/down/ann');
  await no('player writes a screen', 'ann', 'PUT', 'BBBB/down/ann', '{}');
  await no('player changes the room', 'ann', 'PUT', 'BBBB/meta/host', 'ann');
  // An abandoned room (opened over 12 hours ago) can be reused.
  await yes('host opens an old room', 'tv', 'PUT', 'CCCC', { meta: { host: 'tv', at: Date.now() - 13 * 3600e3, tv: false } });
  await yes('reuse an abandoned code', 'eve', 'PUT', 'CCCC', { meta: { host: 'eve', at: ts, tv: true } });
  await yes('host closes the room', 'tv', 'DELETE', 'BBBB');
  console.log('ok  database rules');
}
