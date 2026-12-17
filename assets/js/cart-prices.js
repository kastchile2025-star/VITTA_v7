// Prices read from the text of a Lider cart that the user copied (Ctrl+A, Ctrl+C on the cart page).
// Only list items whose name appears in that text are proposed, and nothing is saved until the user
// confirms them. No DOM access.

const normalize = text => String(text).normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();
// Words that describe a product without identifying it.
const GENERIC = new Set(['con', 'del', 'las', 'los', 'para', 'por', 'sin', 'fresco', 'fresca', 'frescos', 'frescas',
  'natural', 'cocido', 'cocida', 'cocidos', 'cocidas', 'lata', 'porcion', 'preparar']);
const SAME_WORD = { yoghurt: 'yogur', yogurt: 'yogur', yogurth: 'yogur' };
// "$1.990" or "$990", also at the end of a sentence ("$1.990."), but not part of "$1.9905" or "$12.50".
const PRICE = /\$\s*(\d{1,3}(?:\.\d{3})+|\d+)(?!\.?\d)/g;
// "$3.817 x kg", "$1.000 / L", "$590 por 100 g": a price per measure, not the package price.
const PER_MEASURE = /^\s*(?:x|\/|por)\s*(?:kg|kilo|k\b|lt?\b|litro|100\s*(?:g|gr|ml)|g\b|gr\b|ml\b)/i;
const BLOCK_LINES = 6;

const wordsOf = text => normalize(text).replace(/[^a-z0-9]+/g, ' ').trim().split(' ')
  .filter(Boolean).map(word => SAME_WORD[word] || word);

// "huevo" and "huevos", "limon" and "limones" are the same word here; "pan" and "pana" are not.
function sameWord(a, b) {
  if (a === b) return true;
  const [short, long] = a.length <= b.length ? [a, b] : [b, a];
  return short.length >= 4 && long.length - short.length <= 2 && long.startsWith(short);
}

// The words that identify an item, for each name it has: "Palta / Aguacate" has two.
function nameOptions(name) {
  return String(name).split('/')
    .map(part => wordsOf(part.replace(/\([^)]*\)/g, ' ')).filter(word => word.length >= 3 && !GENERIC.has(word)))
    .filter(words => words.length);
}

function mentions(lineWords, options) {
  return options.some(words => words.every(word => lineWords.some(lineWord => sameWord(word, lineWord))));
}

function packagePrices(lines) {
  return lines.flatMap(line => [...line.matchAll(PRICE)]
    .filter(match => !PER_MEASURE.test(line.slice(match.index + match[0].length)))
    .map(match => Number(match[1].replace(/\./g, '')))
    .filter(price => Number.isSafeInteger(price) && price >= 50 && price <= 5_000_000));
}

// items: the list's rows ({ key, name, price }). Returns [{ key, name, price, previous, line }].
// For each item, the first line that names it starts its block, which ends where another item starts. The
// lowest package price in the block is taken: an offer under the regular price, or one unit's price when
// the cart also shows the total for several.
export function readCartPrices(text, items) {
  const lines = String(text ?? '').split(/\r?\n/).map(line => line.trim()).filter(Boolean);
  const lineWords = lines.map(wordsOf);
  const found = items.flatMap(item => {
    const options = nameOptions(item.name);
    const start = options.length ? lineWords.findIndex(words => mentions(words, options)) : -1;
    return start < 0 ? [] : [{ item, start }];
  });
  const starts = [...new Set(found.map(entry => entry.start))].sort((a, b) => a - b);
  return found.flatMap(({ item, start }) => {
    const nextStart = starts.find(index => index > start) ?? lines.length;
    const prices = packagePrices(lines.slice(start, Math.min(nextStart, start + BLOCK_LINES)));
    if (!prices.length) return [];
    return [{ key: item.key, name: item.name, price: Math.min(...prices), previous: item.price ?? null, line: lines[start] }];
  });
}
