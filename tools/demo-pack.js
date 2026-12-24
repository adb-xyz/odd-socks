// Writes demo-pack.json: an invented group, for trying the game and for the tests.
// It is also the example to copy for a real spelbestand (see README.md).
import { writeFileSync } from 'node:fs';
const people = ['Bram', 'Lotte', 'Sus', 'Nand', 'Mira', 'Wout'].map((name) => ({ id: name.toLowerCase(), name }));
const by = (i) => people[i % people.length].id;
const quotes = ['Ik ben er binnen vijf minuten, moet enkel nog douchen', 'Wie heeft mijn frietketel?', 'Ik drink vandaag niks. Buiten bier dan.', 'De gps zei links, ik voelde rechts', 'Sorry, ik sliep. Al twee dagen.', 'Kan iemand mijn kat uitleggen dat het zondag is', 'Ik heb een plan en een aanhangwagen', 'Mijn fiets staat nog in Gent, ikzelf niet', 'Niemand raakt de kaas aan', 'Ik kom, maar ik ben er niet', 'Dat was geen deur, zo blijkt', 'Wie rijdt? Ik alleszins niet meer', 'Ik ben niet verloren, ik ben vroeg', 'Volgende keer lezen we de handleiding'].map((text, i) => ({ by: by(i), text, year: 2019 + (i % 6) }));
const jokes = ['____ bakt pannenkoeken op gevoel. Het gevoel is spijt.', '____ parkeert zoals een ander bowlt.', '____ heeft een moestuin. De slakken zijn content.', '____ komt altijd op tijd voor het dessert.', '____ zingt in de auto. De auto is verkocht.', '____ leest de kleine lettertjes hardop voor.', '____ heeft drie sleutels en geen enkel slot.', '____ kampeert graag, tot het donker wordt.', '____ wint nooit, maar telt wel de punten.', '____ belt aan met de elleboog.', '____ noemt een boterham een project.', '____ heeft de wifi een naam en een verjaardag gegeven.'].map((text, i) => ({ by: by(i), text }));
const fakes = [['Op de vraag wie de barbecue aansteekt', 'Ik heb een brandverzekering, dus ik'], ['Na een verloren potje kaarten', 'De kaarten waren nat'], ['Te laat op een trouwfeest', 'Zeg dat ik de taart ben'], ['Over de nieuwe zetel', 'Hij past niet binnen maar hij zit goed'], ['Bij het splitsen van de rekening', 'Ik had enkel de olijf'], ['Na een nacht in de tent', 'Er was een egel en hij snurkte'], ['Over het weer', 'Het regent hier horizontaal'], ['Op zoek naar een ladder', 'Of een heel grote vriend'], ['Over de verhuis', 'De frigo is al boven, de rest is van Wout'], ['Na het joggen', 'Ik ben ingehaald door een kinderwagen'], ['Over het eten', 'Het moest zwart zijn'], ['Bij een lekkende kraan', 'We noemen het nu een fontein'], ['Over een cadeau', 'Het leeft nog, dus geef het snel'], ['Op restaurant', 'De ober kent mij en dat helpt niet'], ['Over vakantieplannen', 'Alles behalve water, bergen of mensen'], ['Na een quiz', 'We waren eerste langs achter']].map(([ask, real], i) => ({ by: by(i), ask, real }));
const colours = ['#2f7d6b', '#b5452c', '#3b5ba5'];
const svg = (i, shape) => 'data:image/svg+xml,' + encodeURIComponent(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 800 600"><rect width="800" height="600" fill="${colours[i]}"/>${shape}</svg>`);
const pack = {
  format: 'fagots-pack', name: 'Voorbeeldgroep', people, quotes, jokes, fakes,
  scenes: ['{naam} laat weten dat het iets later wordt', '{naam} vraagt hulp bij een verhuis'],
  crimes: [...['Heeft de laatste friet gepakt zonder te vragen', 'Zette een wekker en liet hem een uur afgaan', 'Zei ‘ik betaal volgende keer’ in 2017'].map((text) => ({ by: '*', text })), ...['Leende een boormachine en gaf een doos terug', 'Won een spel dat nog niet begonnen was', 'Gaf de plant van de buren cola', 'Verklapte het einde van een film in de rij', 'Bracht een hond mee die van niemand is', 'Noemde de moeder van Sus ‘maat’', 'Stuurde dertien spraakberichten na elkaar', 'Schreef de regels van een bordspel zelf', 'Deed alsof de bel stuk was', 'Kwam verkleed naar een gewoon feestje', 'Verstopte de afstandsbediening uit principe', 'At soep met een vork en hield vol'].map((text, i) => ({ by: by(i), text }))],
  counts: [{ q: 'Hoe vaak stuurde Sus ‘onderweg’?', a: 212, unit: 'keer', note: 'Vanuit bed, meestal.' }, { q: 'Hoeveel foto\'s van brood staan er in de chat?', a: 47, unit: 'foto\'s' }, { q: 'Hoeveel dagen duurde de langste stilte?', a: 9, unit: 'dagen', note: 'Iedereen was kwaad om een vierkant bord.' }],
  photos: [svg(0, '<circle cx="400" cy="280" r="150" fill="#ffd25a"/><path d="M340 260h20M440 260h20M330 340q70 60 140 0" stroke="#222" stroke-width="16" fill="none"/>'), svg(1, '<path d="M150 450L400 120L650 450Z" fill="#fff6df"/><rect x="360" y="330" width="80" height="120"/>'), svg(2, '<ellipse cx="400" cy="380" rx="250" ry="90" fill="#fff"/><path d="M320 340q-40-90 0-160M400 340q-40-90 0-160M480 340q-40-90 0-160" stroke="#fff" stroke-width="18" fill="none"/>')].map((src, i) => ({ id: `demo${i + 1}`, src, alt: 'Tekening uit het voorbeeld' })),
  moles: ['Wat staat er in de voicemail van deze persoon?', 'Het laatste bericht voor de batterij leeg was', 'Een recensie over het eigen verjaardagsfeest'],
};
// The same texts in English, for whoever presses the British flag.
pack.en = {
  "____ bakt pannenkoeken op gevoel. Het gevoel is spijt.": "____ makes pancakes by feel. The feeling is regret.",
  "____ parkeert zoals een ander bowlt.": "____ parks the way other people bowl.",
  "____ heeft een moestuin. De slakken zijn content.": "____ has a vegetable patch. The slugs are delighted.",
  "____ komt altijd op tijd voor het dessert.": "____ is always on time for dessert.",
  "____ zingt in de auto. De auto is verkocht.": "____ sings in the car. The car has been sold.",
  "____ leest de kleine lettertjes hardop voor.": "____ reads the small print out loud.",
  "____ heeft drie sleutels en geen enkel slot.": "____ has three keys and not a single lock.",
  "____ kampeert graag, tot het donker wordt.": "____ loves camping, until it gets dark.",
  "____ wint nooit, maar telt wel de punten.": "____ never wins, but does keep the score.",
  "____ belt aan met de elleboog.": "____ rings the doorbell with an elbow.",
  "____ noemt een boterham een project.": "____ calls a sandwich a project.",
  "____ heeft de wifi een naam en een verjaardag gegeven.": "____ gave the wifi a name and a birthday.",
  "Op de vraag wie de barbecue aansteekt": "When asked who's lighting the barbecue",
  "Na een verloren potje kaarten": "After losing a game of cards",
  "Te laat op een trouwfeest": "Late for a wedding",
  "Over de nieuwe zetel": "About the new sofa",
  "Bij het splitsen van de rekening": "While splitting the bill",
  "Na een nacht in de tent": "After a night in a tent",
  "Over het weer": "About the weather",
  "Op zoek naar een ladder": "Looking for a ladder",
  "Over de verhuis": "About moving house",
  "Na het joggen": "After a run",
  "Over het eten": "About the food",
  "Bij een lekkende kraan": "With a leaking tap",
  "Over een cadeau": "About a present",
  "Op restaurant": "At a restaurant",
  "Over vakantieplannen": "About holiday plans",
  "Na een quiz": "After a quiz",
  "{naam} laat weten dat het iets later wordt": "{naam} lets everyone know they're running late",
  "{naam} vraagt hulp bij een verhuis": "{naam} asks for help moving house",
  "Heeft de laatste friet gepakt zonder te vragen": "Took the last chip without asking",
  "Zette een wekker en liet hem een uur afgaan": "Set an alarm and let it ring for an hour",
  "Zei ‘ik betaal volgende keer’ in 2017": "Said ‘I'll pay next time’ in 2017",
  "Leende een boormachine en gaf een doos terug": "Borrowed a drill and gave back a box",
  "Won een spel dat nog niet begonnen was": "Won a game that hadn't started yet",
  "Gaf de plant van de buren cola": "Gave the neighbours' plant cola",
  "Verklapte het einde van een film in de rij": "Gave away the end of a film in the queue",
  "Bracht een hond mee die van niemand is": "Brought along a dog that belongs to nobody",
  "Noemde de moeder van Sus ‘maat’": "Called Sus's mother ‘mate’",
  "Stuurde dertien spraakberichten na elkaar": "Sent thirteen voice messages in a row",
  "Schreef de regels van een bordspel zelf": "Wrote the rules of a board game personally",
  "Deed alsof de bel stuk was": "Pretended the doorbell was broken",
  "Kwam verkleed naar een gewoon feestje": "Came in costume to a normal party",
  "Verstopte de afstandsbediening uit principe": "Hid the remote control on principle",
  "At soep met een vork en hield vol": "Ate soup with a fork and saw it through",
  "Hoe vaak stuurde Sus ‘onderweg’?": "How often did Sus send ‘onderweg’ (on my way)?",
  "keer": "times",
  "Vanuit bed, meestal.": "From bed, mostly.",
  "Hoeveel foto's van brood staan er in de chat?": "How many photos of bread are in the chat?",
  "foto's": "photos",
  "Hoeveel dagen duurde de langste stilte?": "How many days did the longest silence last?",
  "dagen": "days",
  "Iedereen was kwaad om een vierkant bord.": "Everyone was angry about a square plate.",
  "Wat staat er in de voicemail van deze persoon?": "What is on this person's voicemail?",
  "Het laatste bericht voor de batterij leeg was": "The last message before the battery died",
  "Een recensie over het eigen verjaardagsfeest": "A review of their own birthday party",
};
writeFileSync(new URL('../demo-pack.json', import.meta.url), JSON.stringify(pack, null, 1) + '\n');
