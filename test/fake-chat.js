// An invented WhatsApp export, in Android's or the iPhone's format.
export const NAMES = ['Bram Peeters', 'Lotte', 'Sus De Wit', '+32 470 12 34 56'];
export function fakeChat(n = 1200, ios = false) {
  const bits = ['de frietketel', 'mijn fiets', 'een aanhangwagen', 'de kat van Lotte', 'het bordspel', 'die zetel', 'de barbecue', 'een ladder'];
  const does = ['staat nog in Gent', 'is weer eens kwijt', 'past niet in de auto', 'ruikt naar kaas', 'moet zondag weg', 'heeft gewonnen van mij'];
  const place = (i) => ['ba', 'ko', 'lu', 'me', 'ri', 'so', 'ta', 'vu', 'wi', 'zo'].map((s, k, all) => all[Math.floor(i / 10 ** k) % 10]).slice(0, 4).join(''); // a made-up village
  const lines = [ios ? '[13/02/2021, 09:00:01] Bram Peeters: \u200eBerichten zijn versleuteld' : '13/02/21, 09:00 - Bram Peeters created group "Test"'];
  for (let i = 0; i < n; i++) {
    const d = new Date(Date.UTC(2021, 1, 13, 10, i * 7));
    const two = (x) => String(x).padStart(2, '0');
    const [day, time] = [`${two(d.getUTCDate())}/${two(d.getUTCMonth() + 1)}/${ios ? 2021 : 21}`, `${two(d.getUTCHours())}:${two(d.getUTCMinutes())}`];
    const text = i % 9 === 4 ? 'hahaha 😂' : i % 50 === 7 ? (ios ? `\u200e<attached: 0000${i}-PHOTO.jpg>` : `IMG-${i}.jpg (file attached)`) : i % 97 === 3 ? 'mijn wachtwoord is kaas' : `${i % 4 ? 'Amai' : 'Zeg'} ${bits[(i * 7) % 8]} op ${place(i)} ${does[(i * 5) % 6]}${i % 3 ? '' : '?'}`;
    lines.push(ios ? `[${day}, ${time}:09] ${NAMES[(i * 3 + (i % 5 === 0)) % 4]}: ${text}` : `${day}, ${time} - ${NAMES[(i * 3 + (i % 5 === 0)) % 4]}: ${text}`);
    if (i % 40 === 0) lines.push('en nog een tweede regel');
  }
  return lines.join('\n');
}
