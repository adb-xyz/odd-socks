# Odd Socks

A party game for 4 to 12 players. One big screen, everybody's phones. Players scan a QR code to join, from the same sofa or from another country (share the TV over a video call).

First game: **Sock It To 'Em**, a funny-answer face-off. Two rounds of head-to-head prompts (three-way bouts from 9 players up), then one final prompt for everybody with gold, silver and bronze votes. A game takes roughly 10 to 15 minutes.

## Play

1. Open the site on the TV or laptop and press **Open a new room**.
2. Everybody scans the QR code, or opens the site on a phone and types the four letters.
3. Press **Start** on the TV, or on the phone of whoever joined first.

On the TV: space pauses, right arrow skips ahead, F is full screen. The menu can remove a player, and switch the sound or the narrator off. If the TV or a phone reloads, it carries on where it was.

## Connect Firebase

The site is static, so a free Firebase project passes messages between the TV and the phones. The free Spark plan needs no credit card and allows 100 devices at once.

1. Go to <https://console.firebase.google.com> and create a project. Google Analytics is not needed.
2. Open **Databases & Storage > Realtime Database** and create a database. Choose the Belgium location (europe-west1) and start in locked mode.
3. In its **Rules** tab, replace everything with the contents of [`database.rules.json`](database.rules.json) and publish.
4. Open **Security > Authentication**, press **Get started**, and enable **Anonymous** on the **Sign-in method** tab. Players never see a login.
5. In **Project settings**, under **Your apps**, add a web app (without Firebase Hosting). Copy the `firebaseConfig` it shows into [`config.js`](config.js).

That config is meant to be public. The rules decide who may read and write what: players can only send their own answers and only see their own screen.

## Add your own prompts

Edit [`js/prompts.js`](js/prompts.js): one line per prompt. Inside jokes work best.

## Develop

No build step. `npm install` is only for tests and for updating the bundled Firebase SDK (`npm run vendor`).

- `npm test`: game rules, for 3 to 12 players.
- `npm run test:e2e`: security rules, then full games with separate phone browsers, against the Firebase emulators (needs Java and Playwright).
- `npm run emulators` and `node test/serve.js 8080`, then open <http://localhost:8080/?emu=1>. Add `&seat=2`, `&seat=3` and so on to the join link to be several players in one browser.

A new game goes in `js/games/` as a state machine like `sockit.js`, with its TV scenes in `js/host.js`.

Fonts: Bowlby One and Hanken Grotesk, both under the SIL Open Font License. QR codes: qrcode-generator, MIT.
