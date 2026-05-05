// Build script for the Avatar tracker (TLA + TLE).
// Run with: node mtg-tracker-avatar/build.js

const fs = require('node:fs/promises');
const path = require('node:path');

const SET_CODES = ['TLA', 'TLE'];
const SET_NAMES = {
  TLA: 'Avatar: The Last Airbender',
  TLE: 'Avatar: The Last Airbender Eternal',
};

const MTGJSON_BASE = 'https://mtgjson.com/api/v5';
const OUT_FILE = path.join(__dirname, 'data.json');

async function fetchJson(url, label) {
  console.log(`Fetching ${label}: ${url}`);
  const res = await fetch(url);
  if (!res.ok) throw new Error(`Failed ${label}: ${res.status} ${res.statusText}`);
  return res.json();
}

function colorGroupOf(card) {
  const types = card.types || [];
  const colors = card.colors || [];
  if (types.includes('Land')) return 'Land';
  if (colors.length === 0) return types.includes('Artifact') ? 'Artifact' : 'Colorless';
  if (colors.length === 1) return colors[0];
  return 'Multicolor';
}

function compareCollectorNumber(a, b) {
  const an = parseInt(a, 10);
  const bn = parseInt(b, 10);
  if (an !== bn) return an - bn;
  return String(a).localeCompare(String(b));
}

function pickLatestPrice(priceEntry, finish) {
  // priceEntry shape: prices[uuid].paper.tcgplayer.retail[finish] = { "YYYY-MM-DD": price }
  const obj = priceEntry?.paper?.tcgplayer?.retail?.[finish];
  if (!obj || typeof obj !== 'object') return null;
  const dates = Object.keys(obj).sort();
  if (dates.length === 0) return null;
  const v = obj[dates[dates.length - 1]];
  return typeof v === 'number' ? v : null;
}

function shouldKeep(card) {
  // Drop tokens defensively, and drop the "b" face of double-faced cards
  // (MTGJSON lists each face separately with the same collector number).
  if (card.layout === 'token') return false;
  if (card.side === 'b') return false;
  return true;
}

async function main() {
  const setData = {};
  for (const code of SET_CODES) {
    const json = await fetchJson(`${MTGJSON_BASE}/${code}.json`, `${code} set`);
    setData[code] = json.data;
  }

  const pricesJson = await fetchJson(
    `${MTGJSON_BASE}/AllPricesToday.json`,
    'AllPricesToday (~50MB, takes a moment)'
  );
  const prices = pricesJson.data;

  const today = new Date().toISOString().slice(0, 10);
  const out = { generatedAt: today, sets: {} };

  for (const code of SET_CODES) {
    const set = setData[code];
    const filtered = (set.cards || []).filter(shouldKeep);
    const cards = filtered.map((c) => {
      const finishes = c.finishes || [];
      const priceEntry = prices[c.uuid];
      return {
        uuid: c.uuid,
        name: c.name,
        number: c.number,
        rarity: c.rarity,
        colorGroup: colorGroupOf(c),
        manaCost: c.manaCost || '',
        type: c.type || '',
        hasFoil: finishes.includes('foil'),
        hasNonFoil: finishes.includes('nonfoil'),
        price: pickLatestPrice(priceEntry, 'normal'),
        foilPrice: pickLatestPrice(priceEntry, 'foil'),
      };
    });
    cards.sort((a, b) => compareCollectorNumber(a.number, b.number));

    const withPrice = cards.filter((c) => c.price != null).length;
    const foilOnly = cards.filter((c) => !c.hasNonFoil && c.hasFoil).length;
    console.log(`  ${code}: ${cards.length} cards, ${withPrice} with non-foil prices, ${foilOnly} foil-only`);

    out.sets[code] = {
      name: SET_NAMES[code] || set.name,
      releaseDate: set.releaseDate,
      cards,
    };
  }

  await fs.writeFile(OUT_FILE, JSON.stringify(out));
  const stat = await fs.stat(OUT_FILE);
  console.log(`Wrote ${OUT_FILE} (${(stat.size / 1024).toFixed(1)} KB)`);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
