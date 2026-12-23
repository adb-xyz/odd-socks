# Odd Socks

A party game for 4 to 12 players. One big screen, everybody's phones. Players scan a QR code to join, from the same sofa or from another country (share the TV over a video call).

## The games

- **Sock It To 'Em**: funny answers, head to head. Two rounds of duels (three-way from 9 players up), then one prompt for everybody.
- **Pull the Wool**: fill the gap in a strange fact with a lie, then find the truth among everybody's lies. Bet your other sock if you are sure. It ends with six quick rounds of "true or wool".
- **The Moth Hour**: a quiz in the dark. Wrong answers put holes in your sock, and after three holes you become a moth who hunts the others. With hiding in drawers, stopping the drum and spotting the missing sock.
- **Press Gang**: every T-shirt passes through three pairs of hands. One draws for a client, one adds a colour without knowing the client, one writes the slogan. Then everybody goes shopping.

A game takes roughly 10 to 15 minutes.

## Play

1. Open the site on the TV or laptop and press **Open a new room**.
2. Everybody scans the QR code, or opens the site on a phone and types the four letters.
3. Pick a game and press **Start**, on the TV or on the phone of whoever joined first.

On the TV: space pauses, right arrow skips ahead, F is full screen. The menu can remove a player, and switch the sound or the narrator off. If the TV or a phone reloads, it carries on where it was.

## Connect Firebase

The site is static, so a free Firebase project passes messages between the TV and the phones. The free Spark plan needs no credit card and allows 100 devices at once.

1. Go to <https://console.firebase.google.com> and create a project. Google Analytics is not needed.
2. Open **Databases & Storage > Realtime Database** and create a database. Choose the Belgium location (europe-west1) and start in locked mode.
3. In its **Rules** tab, replace everything with the contents of [`database.rules.json`](database.rules.json) and publish.
4. Open **Security > Authentication**, press **Get started**, and enable **Anonymous** on the **Sign-in method** tab. Players never see a login.
5. In **Project settings**, under **Your apps**, add a web app (without Firebase Hosting). Copy the `firebaseConfig` it shows into [`config.js`](config.js).

That config is meant to be public. The rules decide who may read and write what: players can only send their own answers and only see their own screen.

## Add your own prompts and questions

Edit the files in [`js/decks/`](js/decks): one line per prompt, fact, question or client. Inside jokes work best.

## Develop

No build step. `npm install` is only for tests and for updating the bundled Firebase SDK (`npm run vendor`).

- `npm test`: game rules, for 3 to 12 players.
- `npm run test:e2e`: security rules, then full games with separate phone browsers, against the Firebase emulators (needs Java and Playwright).
- `npm run emulators` and `node test/serve.js 8080`, then open <http://localhost:8080/?emu=1>. Add `&seat=2`, `&seat=3` and so on to the join link to be several players in one browser.

`GAMES=moth PLAYERS=5 npm run test:e2e` plays just one game. `LIVE=https://...` plays on a deployed copy.

A game is a state machine in `js/games/` (rules, no DOM), its scenes in `js/tv/`, its content in `js/decks/`, and a line in `js/games/index.js`. The phone screens in `js/play.js` are shared.

Fonts: Bowlby One and Hanken Grotesk, both under the SIL Open Font License. QR codes: qrcode-generator, MIT.
