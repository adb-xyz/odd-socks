# Les Fagots Jackbox

Een partygame voor 3 tot 12 vrienden met een groepschat. Eén groot scherm, ieders gsm. De spelers scannen een QR-code en spelen met hun eigen citaten, foto's en gewoontes.

## De rondes

- **Wie zei het?** Echte berichten uit de chat. Wie stuurde het? Snel zijn loont.
- **Echt of nep** Je vervalst twee berichten van een vriend. Daarna zoekt iedereen het echte ertussenuit.
- **Over wie gaat het?** Moppen waarin één naam is weggelaten.
- **In character** Je krijgt in het geheim een naam en schrijft een bericht zoals die persoon. De rest raadt wie je nadoet.
- **Hoeveel keer?** Cijfers uit de chat. Wie zit het dichtst?
- **De rechtbank** Iedereen wordt beschuldigd en schrijft een verdediging. De groep oordeelt.
- **Onderschrift** Eén foto, ieder een tekst eronder.
- **De mol** Iedereen doet dezelfde persoon na, behalve één iemand die dat zelf niet weet.

**De grote show** speelt ze alle acht (zo'n 25 minuten), **Nog rap eentje** speelt er vier. Je kan ze ook apart kiezen.

## Spelen

1. Open de site op de tv of een laptop en kies de **WhatsApp-export** van jullie groep (zip), of een spelbestand dat je al hebt. Dat moet één keer per computer.
2. Druk op **Open een kamer**. Iedereen scant de QR-code en tikt aan wie hij is. Wie niet in het bestand staat, kiest **Ik sta er niet bij**.
3. Kies een spel en start, op de tv of op de gsm van wie er eerst was.

Op de tv: spatie pauzeert, pijl rechts slaat over, F is volledig scherm. Via het menu verwijder je een speler of zet je het geluid of de verteller uit. Als de tv of een gsm herlaadt, gaat het spel gewoon verder.

## Vlaams of Engels

Met de vlaggen bovenaan het startscherm (en aan de toog, voor het spel start) kies je de taal. De tv, de verteller en alle gsm's volgen. Echte berichten blijven altijd zoals ze verstuurd zijn. De geschreven teksten, zoals moppen en aanklachten, komen in het Engels uit `en` in het spelbestand. Wat daar niet in staat, valt weg zolang er genoeg overblijft. Anders vult het spel aan met algemene teksten uit `js/stock.js`, en moppen blijven dan Vlaams.

In de code staat elke tekst op het scherm als paar: `L('Kies een spel', 'Choose a game')`.

## Van WhatsApp naar spel

Exporteer de groep in WhatsApp (**Chat exporteren**, **Met media**) en kies de zip op de site. Je kijkt de namen en de foto's na en kiest onderwerpen die niet meedoen. Daarna zijn er twee manieren:

- **Op de site**, zonder AI. De browser kiest zelf berichten en foto's en telt wie wat hoe vaak zegt. Er wordt niets opgeladen.
- **Op claude.ai**, met dezelfde pagina als Claude-artifact. Claude kiest de grappigste berichten en schrijft moppen en aanklachten op maat, op het account van wie de pagina opent. Er is geen API-sleutel nodig. De tekst van de berichten gaat dan naar Claude. Foto's, links en telefoonnummers gaan niet mee. Het resultaat is een spelbestand dat je op de tv kiest.

Citaten zijn altijd echte berichten: Claude geeft alleen het nummer van een bericht en de pagina zoekt de tekst op. Alles wat Claude teruggeeft wordt gecontroleerd en aangevuld met de simpele versie.

`js/whatsapp.js` leest de export, `js/brew.js` maakt de simpele versie, `js/writer.js` stelt de vragen aan Claude en `js/maker.js` is de pagina. De artifact bestaat uit `maker.html` (als `index.html`), `icon.svg`, `flags/`, `css/base.css`, `css/maker.css`, de lettertypes en de modules die `js/maker.js` gebruikt, met de capabilities `sample` en `downloads`. Voor een eigen kopie pas je `WITH_CLAUDE` in `js/maker.js` aan.

## Het spelbestand

Deze repository en de site zijn openbaar, dus er staan **geen echte namen, berichten of foto's** in. Die zitten in een apart JSON-bestand dat je zelf bewaart. De browser op de tv houdt het bij. Tijdens het spel gaat alleen de tekst die op een gsm moet staan via Firebase naar die gsm, en bij het sluiten van de kamer wordt die gewist. Foto's verlaten de tv nooit.

Zet zo'n bestand nooit in deze repository. [`demo-pack.json`](demo-pack.json) is een verzonnen voorbeeld (gemaakt door `tools/demo-pack.js`). De vorm:

| Onderdeel | Inhoud | Minstens |
| --- | --- | --- |
| `people` | `{ id, name }` | 3 |
| `quotes` | `{ by, text, year }` | 14 |
| `jokes` | `{ by, text }`, met `____` op de plaats van de naam | 12 |
| `fakes` | `{ by, ask, real }`: de context en het echte bericht | 16 |
| `scenes` | zinnen met `{naam}` | 2 |
| `crimes` | `{ by, text }`, met `*` voor iedereen | 12 |
| `counts` | `{ q, a, unit, note }` | 3 |
| `photos` | `{ id, src, alt }`, met `src` als data-URI | 3, of geen (dan valt Onderschrift weg) |
| `moles` | opdrachten | 3 |
| `en` | niet verplicht: `{ "Vlaamse tekst": "English text" }` voor `jokes`, `ask`, `scenes`, `crimes`, `moles` en de tekst van `counts`. `____` en `{naam}` blijven staan | 0 |

Controleer je bestand met `PACK=/pad/naar/bestand.json npm test`.

## Firebase

De site is statisch. Een gratis Firebase-project (Spark, geen kredietkaart, 100 toestellen tegelijk) geeft de berichten door tussen tv en gsm's. Voor een eigen kopie:

1. Maak een project op <https://console.firebase.google.com>.
2. Maak onder **Realtime Database** een database in europe-west1, in locked mode.
3. Plak [`database.rules.json`](database.rules.json) in het tabblad **Rules** en publiceer.
4. Zet onder **Authentication** de methode **Anonymous** aan.
5. Voeg een webapp toe en kopieer de `firebaseConfig` naar [`config.js`](config.js). Die mag openbaar zijn. De regels bepalen wie wat leest en schrijft.

## Ontwikkelen

Geen build. `npm install` is alleen nodig voor de tests en om de Firebase-SDK bij te werken (`npm run vendor`).

- `npm test`: de spelregels, met 3 tot 12 spelers.
- `npm run test:e2e`: de databaseregels, en daarna volledige spellen met aparte browsers tegen de Firebase-emulators (Java en Playwright nodig). `PLAY_IN=en` speelt in het Engels. `GAMES=mole PLAYERS=5` kiest wat er gespeeld wordt, `SHOTS=map` bewaart schermafbeeldingen, `LIVE=https://...` speelt op een gepubliceerde versie.
- `npm run test:maker`: maakt een spelbestand in een echte browser, ook met een nagebootste Claude. `ZIP=/pad/naar/export.zip` gebruikt je eigen export.
- `npm run emulators` en `node test/serve.js 8080`, en dan <http://localhost:8080/?emu=1>. Zet `&seat=2`, `&seat=3` achter de deelnamelink om in één browser meerdere spelers te zijn.

De regels van elke ronde staan in `js/games/show.js` (zonder DOM), de tv-schermen in `js/tv/show.js`, het gsm-scherm in `js/play.js` en de lijst met spellen in `js/games/index.js`.

Lettertypes: Alfa Slab One en Hanken Grotesk, onder de SIL Open Font License. QR-codes: qrcode-generator, MIT. De leeuw op de Vlaamse vlag komt uit een tekening van de Open Clip Art Library, CC0.
