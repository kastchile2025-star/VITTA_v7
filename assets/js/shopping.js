// The weekly shopping list: quantities, packages, prices and Lider links.
import { MEAL_TYPES, SHOPPING_CATEGORIES } from './data.js';
import { CUSTOM_ITEM_NAME_MAX, customShoppingKey, newItemId, state } from './state.js';
import { getScaledDayMeals } from './menu.js';
import { getPantryQuantity, getShoppingPriceHistory, isOldShoppingReference, MAX_SHOPPING_PRICE, parseShoppingAmount, recordShoppingPrice } from './shopping-ledger.js';

export { MAX_SHOPPING_PRICE, getWeeklySpending } from './shopping-ledger.js';

export const MAX_SHOPPING_PEOPLE = 10;

// How many people the week's menu is bought for. The menu is planned for one person.
export function getShoppingPeople() {
  const people = state.shopping.people;
  return Number.isSafeInteger(people) && people >= 1 && people <= MAX_SHOPPING_PEOPLE ? people : 1;
}

export function setShoppingPeople(value) {
  const people = Number(value);
  if (!Number.isSafeInteger(people) || people < 1 || people > MAX_SHOPPING_PEOPLE) return false;
  state.shopping.people = people;
  return true;
}

export function buildShoppingGroups() {
  const map = {};
  const people = getShoppingPeople();
  for (let d = 0; d < 7; d++) {
    const day = getScaledDayMeals(d);
    MEAL_TYPES.forEach(({ key }) => {
      const { ingredients, seasonings = [] } = day.meals[key];
      ingredients.forEach(ing => {
        if (!(ing.qty > 0)) return;
        const cat = SHOPPING_CATEGORIES.includes(ing.cat) ? ing.cat : 'Despensa y Grasas Saludables';
        const k = `${cat}__${ing.name}__${ing.packGrams ? 'envase' : ing.unit}`;
        if (!map[k]) map[k] = { ...getLiderProductLink(ing.name), ...ing, key: k, qty: 0, cat, isCustom: false };
        map[k].qty += ing.qty * people;
      });
      seasonings.forEach(name => {
        const cat = ['Limón', 'Ajo', 'Perejil fresco'].includes(name) ? 'Frutas y Verduras' : 'Despensa y Grasas Saludables';
        const k = `${cat}__${name}__`;
        if (!map[k]) map[k] = { ...getLiderProductLink(name), key: k, name, qty: 0, unit: '', cat, isCustom: false };
      });
    });
  }
  const grouped = {};
  SHOPPING_CATEGORIES.forEach(c => grouped[c] = []);
  Object.values(map).forEach(it => {
    if (it.packGrams) {
      it.plannedGrams = it.qty;
      it.qty = Math.ceil(it.qty / it.packGrams);
      it.unit = it.qty === 1 ? 'envase' : 'envases';
    }
    grouped[it.cat].push(it);
  });
  // Items get their id in normalizeCustomShoppingItems (on load and import) or when they are added.
  (state.shopping.customItems || []).forEach(ci => {
    const targetCat = SHOPPING_CATEGORIES.includes(ci.cat) ? ci.cat : 'Despensa y Grasas Saludables';
    grouped[targetCat].push({ key: customShoppingKey(ci.id), name: ci.name, qty: null, unit: '', cat: targetCat, isCustom: true, customId: ci.id });
  });
  return grouped;
}

export function formatShoppingQuantity({ qty, unit }) {
  if (!qty) return '';
  if (qty >= 1000 && (unit === 'g' || unit === 'ml')) {
    const amount = (qty / 1000).toLocaleString('es-CL', { maximumFractionDigits: 2 });
    return `${amount} ${unit === 'g' ? 'kg' : 'L'}`;
  }
  return `${qty} ${unit}`;
}

export function getLiderSearchUrl(item) {
  const name = item.isCustom ? item.name : item.name
    .split('/')[0].replace(/\s*\([^)]*\)/g, '').replace(/\s+cocid[oa]s?$/i, '').trim();
  const url = new URL('https://super.lider.cl/search');
  url.searchParams.set('q', name || item.name);
  return url.href;
}

// Replacements for a specific product that is out of stock or unavailable for the delivery address.
export function getLiderSimilarUrl(item, hasProduct = Boolean(item.url || item.catalogUrl)) {
  if (!hasProduct) return '';
  if (!item.similar) return getLiderSearchUrl(item);
  const url = new URL('https://super.lider.cl/search');
  url.searchParams.set('q', item.similar);
  return url.href;
}

export function getLiderItemLink(item) {
  if (item.url) return { url: item.url, label: 'Ver producto en Lider.cl' };
  if (item.catalogUrl) return { url: item.catalogUrl, label: 'Ver opciones en Lider.cl' };
  return { url: getLiderSearchUrl(item), label: 'Buscar en Lider.cl' };
}

export const CLP = new Intl.NumberFormat('es-CL', { style: 'currency', currency: 'CLP', maximumFractionDigits: 0 });

// Lider products for the ingredients of the recipes to prepare, keyed by ingredient name.
// Lider blocks automated browsers, so each product page was found through a search engine on 10 Dec 2026 and
// its price is the current price that page showed in that snapshot. Prices stay marked as a reference until
// the user types the price seen in Lider, which is saved per item.
// - size: what one package holds, in the item's unit (g, ml or u). Seasonings have no quantity: one package.
// - cooked: for dry rice and legumes, cooked grams per gram in the bag. The list counts them cooked.
// - perKg: sold by weight (granel); the price is per kg and the cart leaves the amount to the user.
export const SHOPPING_REFERENCE_PRICES = {
  // Frutas y Verduras
  'Ensalada verde mixta': { price: 2290, pack: 'bolsa 600 g', size: 600, unit: 'g', url: 'https://super.lider.cl/ip/verduras/00780461085278', similar: 'ensalada mix' },
  'Limón': { price: 2390, pack: 'malla 1 kg orgánico', url: 'https://super.lider.cl/ip/frutas/00780460120039', similar: 'limon malla' },
  'Palta / Aguacate': { price: 2000, pack: 'malla 700 g Hass', size: 700, unit: 'g', url: 'https://super.lider.cl/ip/frutas/00780953490126', similar: 'palta hass' },
  'Tomate fresco': { price: 1990, pack: 'malla 1 kg larga vida', size: 1000, unit: 'g', url: 'https://super.lider.cl/ip/verduras/00780465037000', similar: 'tomate' },
  'Pepino fresco': { price: 720, pack: 'unidad ≈ 300 g', size: 300, unit: 'g', url: 'https://super.lider.cl/ip/verduras/00780467517004', similar: 'pepino' },
  'Perejil fresco': { price: 650, pack: 'bolsa 120 g', url: 'https://super.lider.cl/ip/verduras/00780394600119', similar: 'perejil' },
  'Espinaca fresca': { price: 990, pack: 'bolsa 280 g', size: 280, unit: 'g', url: 'https://super.lider.cl/ip/verduras/00780461085431', similar: 'espinaca bolsa' },
  'Frutillas': { price: 3190, pack: 'pote 500 g', size: 500, unit: 'g', url: 'https://super.lider.cl/ip/frutas/00340191623000', similar: 'frutillas' },
  'Brócoli': { price: 1590, pack: 'unidad ≈ 300 g', size: 300, unit: 'g', url: 'https://super.lider.cl/ip/verduras/00780408600001', similar: 'brocoli' },
  'Arándanos frescos': { price: 2550, pack: 'pote 125 g', size: 125, unit: 'g', url: 'https://super.lider.cl/ip/frutas/00347357170000', similar: 'arandanos' },
  'Manzana': { price: 1890, pack: 'bolsa 1 kg Royal', size: 1000, unit: 'g', url: 'https://super.lider.cl/ip/frutas/00346448981000', similar: 'manzana bolsa' },
  'Plátano': { price: 990, pack: 'granel, precio por kg', perKg: true, url: 'https://super.lider.cl/ip/frutas/00200014000000', similar: 'platano' },
  'Zanahoria': { price: 1450, pack: 'bolsa 1 kg', size: 1000, unit: 'g', url: 'https://super.lider.cl/ip/verduras/00780461085032', similar: 'zanahoria' },
  'Ajo': { price: 1090, pack: 'malla 3 unidades', url: 'https://super.lider.cl/ip/verduras/00780460020008', similar: 'ajo' },
  // Proteínas y Lácteos
  'Atún al agua (lata)': { price: 1350, pack: 'lata 160 g, 104 g drenado', size: 104, unit: 'g', url: 'https://super.lider.cl/ip/conservas/00885846300345', similar: 'atun lomitos agua' },
  'Carne vacuno magra': { price: 9990, pack: 'posta negra, precio por kg', perKg: true, url: 'https://super.lider.cl/ip/vacuno/00212262000000', similar: 'posta' },
  'Huevos': { price: 3290, pack: 'bandeja 12 grandes', size: 12, unit: 'u', url: 'https://super.lider.cl/ip/huevos/00780414400046', similar: 'huevos 12' },
  'Jamón de pavo cocido': { price: 3000, pack: 'pechuga de pavo 200 g', size: 200, unit: 'g', url: 'https://super.lider.cl/ip/fiambres-y-embutidos/00780961171999', similar: 'pechuga de pavo cocida' },
  'Leche descremada': { price: 1000, pack: 'caja 1 L Lider', size: 1000, unit: 'ml', url: 'https://super.lider.cl/ip/leche/00780870950044', similar: 'leche descremada' },
  'Merluza / Pescado blanco': { price: 4990, pack: 'filetes sin piel 500 g', size: 500, unit: 'g', url: 'https://super.lider.cl/ip/pescados-y-mariscos/00780959370031', similar: 'merluza filete' },
  'Pechuga de pollo': { price: 5390, pack: 'deshuesada 850 g', size: 850, unit: 'g', url: 'https://super.lider.cl/ip/pollo/00780411500173', similar: 'pechuga deshuesada' },
  'Queso fresco / Quesillo': { price: 2150, pack: 'bolsa 320 g', size: 320, unit: 'g', url: 'https://super.lider.cl/ip/quesos/00780292000074', similar: 'quesillo' },
  'Ricotta': { price: 4490, pack: 'pote 200 g', size: 200, unit: 'g', url: 'https://super.lider.cl/ip/quesos/00780293000072', similar: 'ricotta' },
  'Salmón fresco': { price: 8990, pack: 'filete 500 g', size: 500, unit: 'g', url: 'https://super.lider.cl/ip/pescados-y-mariscos/00780961171917', similar: 'salmon filete' },
  'Tofu firme': { price: 2990, pack: 'bloque 300 g', size: 300, unit: 'g', url: 'https://super.lider.cl/ip/quesos/00780463480007', similar: 'tofu' },
  'Yogur griego natural': { price: 2050, pack: 'pote 400 g sin endulzar', size: 400, unit: 'g', url: 'https://super.lider.cl/ip/yoghurt/00780293000473', similar: 'yogurt griego natural' },
  // Cereales y Legumbres
  'Arroz integral cocido': { price: 2090, pack: 'bolsa 1 kg, rinde ≈ 3 kg cocido', size: 1000, cooked: 3, unit: 'g', url: 'https://super.lider.cl/ip/arroz-y-legumbres/00780142000080', similar: 'arroz integral' },
  'Avena tradicional': { price: 2190, pack: 'bolsa 700 g', size: 700, unit: 'g', url: 'https://super.lider.cl/ip/cereales/00780226400120', similar: 'avena' },
  'Camote / Batata': { price: 3090, pack: 'granel, precio por kg', perKg: true, url: 'https://super.lider.cl/ip/verduras/00200971000000', similar: 'camote' },
  'Galletas de arroz inflado': { price: 1390, pack: 'paquete 110 g', size: 110, unit: 'g', url: 'https://super.lider.cl/ip/a-base-de-plantas/00780463593070', similar: 'galletas de arroz' },
  'Garbanzos cocidos': { price: 3150, pack: 'bolsa 1 kg, rinde ≈ 2,2 kg cocido', size: 1000, cooked: 2.2, unit: 'g', url: 'https://super.lider.cl/ip/arroz-y-legumbres/00780874360288', similar: 'garbanzos' },
  'Granola sin azúcar': { price: 2650, pack: 'bolsa 320 g', size: 320, unit: 'g', url: 'https://super.lider.cl/ip/cereales/00780400000199', similar: 'granola sin azucar' },
  'Lentejas cocidas': { price: 2590, pack: 'bolsa 1 kg, rinde ≈ 2,5 kg cocido', size: 1000, cooked: 2.5, unit: 'g', url: 'https://super.lider.cl/ip/arroz-y-legumbres/00780311010821', similar: 'lentejas' },
  'Pan integral de molde': { price: 2090, pack: 'bolsa 580 g', size: 580, unit: 'g', url: 'https://super.lider.cl/ip/panaderia-envasada/00780349500229', similar: 'pan molde integral' },
  'Papa': { price: 2490, pack: 'malla 2 kg', size: 2000, unit: 'g', url: 'https://super.lider.cl/ip/verduras/00780390400001', similar: 'papa malla' },
  'Soya texturizada (seca)': { price: 1990, pack: 'bolsa 300 g', size: 300, unit: 'g', url: 'https://super.lider.cl/ip/arroz-y-legumbres/00780963720092', similar: 'soya texturizada', priceDate: '2026-12-10' },
  'Tortilla de trigo integral': { price: 2590, pack: 'bolsa 8 unidades, 380 g', size: 380, unit: 'g', url: 'https://super.lider.cl/ip/panaderia-envasada/00780209500042', similar: 'tortilla integral' },
  // The indexed pantry listings give a price but not an exact date of validity.
  'Aceite de oliva extra virgen': { price: 8990, pack: 'botella 500 ml', size: 500, unit: 'ml', url: 'https://super.lider.cl/ip/aceites-y-aderezos/00780281000231', similar: 'aceite oliva extra virgen', priceDate: '2026-12-10' },
  'Almendras naturales': { price: 10290, pack: 'bolsa 700 g', size: 700, unit: 'g', url: 'https://super.lider.cl/ip/snacks-y-picoteo/00040005028372', similar: 'almendras naturales', priceDate: '2026-12-10' },
  'Semillas de chía': { price: 1990, pack: 'bolsa 140 g', size: 140, unit: 'g', url: 'https://super.lider.cl/ip/frutos-secos/semillas-chia/00780451500534', similar: 'semillas de chía', priceDate: '2026-12-10' },
  'Canela': { price: 490, pack: 'bolsa 15 g molida', url: 'https://super.lider.cl/ip/aceites-y-aderezos/canela-molida/00780241000329', similar: 'canela molida', priceDate: '2026-12-10' },
  'Sal': { price: 550, pack: 'bolsa 1 kg', url: 'https://super.lider.cl/ip/aceites-y-aderezos/00780360003127', similar: 'sal de mesa', priceDate: '2026-12-10' },
  'Orégano': { price: 560, pack: 'bolsa 20 g', url: 'https://super.lider.cl/ip/aceites-y-aderezos/00780241019537', similar: 'orégano', priceDate: '2026-12-10' },
  'Eneldo': { price: 660, pack: 'bolsa 8 g', url: 'https://super.lider.cl/ip/aceites-y-aderezos/eneldo-bolsa/00780241059538', similar: 'eneldo', priceDate: '2026-12-10' },
  'Comino': { price: 390, pack: 'bolsa 15 g molido', url: 'https://super.lider.cl/ip/aceites-y-aderezos/00780241000331', similar: 'comino molido', priceDate: '2026-12-10' },
  'Pimentón dulce': { price: 1750, pack: 'bolsa 100 g de paprika', url: 'https://super.lider.cl/ip/aceites-y-aderezos/00780241011022', similar: 'pimentón paprika', priceDate: '2026-12-10' },
  'Caldo': { price: 950, pack: 'caja 8 tabletas de verduras', url: 'https://super.lider.cl/ip/alimentos-instantaneos/00780263000113', similar: 'caldo verduras', priceDate: '2026-12-10' },
  'Salsa de soya baja en sodio': { price: 5350, pack: 'botella 250 ml Tatio', url: 'https://www.lider.cl/ip/mundo-saludable/salsa-de-soya-tatio-sin-gluten/00780465194048', similar: 'salsa soya reducida sodio', priceDate: null },
  'Romero': { price: 440, pack: 'bolsa 10 g', url: 'https://super.lider.cl/ip/aceites-y-aderezos/00780241000346', similar: 'romero deshidratado', priceDate: '2026-12-10' },
  'Pimienta': { price: 490, pack: 'bolsa 15 g molida', url: 'https://super.lider.cl/ip/aceites-y-aderezos/00780241000334', similar: 'pimienta negra molida', priceDate: null },
  // The user gets coffee and sugar for free: they cost $0 and stay out of the Lider cart.
  'Azúcar': { price: 0, free: true },
  'Café (porción para preparar)': { price: 0, free: true }
};

// The product page and the search for replacements of a list item that has a Lider product.
function getLiderProductLink(name) {
  const product = SHOPPING_REFERENCE_PRICES[name];
  return product?.url ? { url: product.url, similar: product.similar } : {};
}

export const SIZE_UNIT_LABELS = { g: 'gramos', ml: 'ml', u: 'unidades' };

export const LIDER_PRODUCT_HOSTS = new Set(['www.lider.cl', 'super.lider.cl']);

export function getSavedShoppingPrices() {
  const prices = state.shopping.prices;
  return prices && typeof prices === 'object' && !Array.isArray(prices) ? prices : {};
}

// Keeps only https://<Lider host>/ip/.../<code> from a link copied in Lider, without tracking parameters.
export function cleanLiderProductUrl(value) {
  let url;
  try { url = new URL(String(value).trim()); } catch { return ''; }
  if (url.protocol !== 'https:' || !LIDER_PRODUCT_HOSTS.has(url.hostname) || url.port || url.username || url.password) return '';
  if (!/^\/ip\/(?:[A-Za-z0-9_-]+\/)*[0-9]{6,20}\/?$/.test(url.pathname)) return '';
  return url.origin + url.pathname.replace(/\/$/, '');
}

export function getChosenProducts() {
  const products = state.shopping.products;
  return products && typeof products === 'object' && !Array.isArray(products) ? products : {};
}

// The Lider product the user picked for one list item, with its package size in the item's unit.
export function getChosenProduct(key) {
  const chosen = getChosenProducts()[key];
  const url = chosen && typeof chosen === 'object' ? cleanLiderProductUrl(chosen.url) : '';
  if (!url) return null;
  const size = Number.isSafeInteger(chosen.size) && chosen.size > 0 && chosen.size <= 100000 ? chosen.size : null;
  return { url, size };
}

export function getShoppingPricing(item, chosen) {
  const generic = item.packGrams || chosen ? null : SHOPPING_REFERENCE_PRICES[item.name];
  const cooked = item.packGrams ? 1 : SHOPPING_REFERENCE_PRICES[item.name]?.cooked || 1;
  const size = chosen ? chosen.size : item.packGrams || (generic?.unit === item.unit ? generic?.size : null);
  const quantified = Boolean(item.packGrams || item.qty > 0);
  const needed = quantified ? Math.ceil((item.plannedGrams ?? item.qty) / cooked) : 1;
  const available = getPantryQuantity(item.key);
  const toBuy = Math.max(0, needed - available);
  const covered = toBuy === 0;
  const packages = covered ? 0 : size && quantified ? Math.ceil(toBuy / size) : 1;
  const perKg = Boolean(generic?.perKg && item.unit === 'g' && quantified);
  const kg = perKg ? toBuy / 1000 : null;
  const saved = getSavedShoppingPrices()[item.key];
  const confirmed = Number.isSafeInteger(saved) && saved >= 0 && saved <= MAX_SHOPPING_PRICE;
  const reference = chosen ? null : item.packGrams ? item.price : generic?.price;
  const price = confirmed ? saved : Number.isSafeInteger(reference) ? reference : null;
  const seenOn = !confirmed && price !== null && !chosen && item.packGrams && item.priceSeen ? item.priceSeen : '';
  const isFree = !confirmed && Boolean(generic?.free);
  const subtotal = covered ? 0 : price === null ? null : perKg ? Math.round(price * kg) : price * packages;
  const referenceDate = item.packGrams ? '2026-12-09' : generic && Object.hasOwn(generic, 'priceDate') ? generic.priceDate : '2026-12-10';
  const catalogPrice = !confirmed && price !== null && !isFree;
  const stockUnit = item.packGrams ? 'g' : item.unit || 'envase';
  const estimatedBought = covered ? 0 : size ? packages * size : perKg ? toBuy : null;
  return {
    price, packages, subtotal, isFree, seenOn, kg, confirmed, covered,
    isReferencePrice: catalogPrice && !seenOn,
    referenceDate: catalogPrice ? referenceDate : '',
    olderReference: catalogPrice && isOldShoppingReference(referenceDate),
    referencePack: generic?.pack || '',
    perPackage: Boolean(item.packGrams || generic?.size || chosen?.size),
    available, needed, toBuy, stockUnit, cooked, quantified, estimatedBought
  };
}

export function getShoppingSections(groups = buildShoppingGroups()) {
  return Object.entries(groups).filter(([, items]) => items.length).map(([title, items]) => ({
    title,
    items: items.map(item => {
      const chosen = getChosenProduct(item.key);
      const link = chosen ? { url: chosen.url, label: 'Ver producto elegido' } : getLiderItemLink(item);
      const pricing = getShoppingPricing(item, chosen);
      const generic = SHOPPING_REFERENCE_PRICES[item.name];
      const sizeUnit = item.packGrams ? 'g' : item.unit;
      // VITTA's Lider product goes to the cart in whole packages. Products sold by weight and products the
      // user picked are chosen in Lider.
      const packaged = !chosen && (item.packGrams || (generic?.url && !generic.perKg));
      return {
        key: item.key, name: item.name, customId: item.customId,
        units: packaged ? pricing.packages : null,
        sku: chosen ? undefined : item.sku,
        quantity: pricing.covered ? 'En casa' : item.packGrams
          ? formatShoppingQuantity({ qty: pricing.packages, unit: pricing.packages === 1 ? 'envase' : 'envases' })
          : pricing.available ? formatShoppingQuantity({ qty: pricing.toBuy, unit: pricing.stockUnit }) : formatShoppingQuantity(item),
        planned: item.plannedGrams ? formatShoppingQuantity({ qty: item.plannedGrams, unit: 'g' }) : '',
        checked: !!state.shopping.checked[item.key], url: link.url, linkLabel: link.label, chosen: Boolean(chosen),
        similarUrl: getLiderSimilarUrl(item, Boolean(chosen || item.url || item.catalogUrl)),
        sizeUnit: SIZE_UNIT_LABELS[sizeUnit] || '',
        defaultSize: item.packGrams || (generic?.size && generic.unit === item.unit ? generic.size : ''),
        confirmedDate: pricing.confirmed ? getShoppingPriceHistory(item.key).find(entry => entry.productUrl === (chosen?.url || item.url || '') && entry.price === pricing.price)?.date ?? '' : '',
        ...pricing
      };
    })
  }));
}

export function projectPantryCarryover(sections) {
  return sections.flatMap(section => section.items)
    .filter(item => item.quantified && !item.isFree && (item.checked || item.covered) && item.estimatedBought !== null)
    .flatMap(item => {
      const quantity = Math.max(0, item.available + item.estimatedBought - item.needed);
      return quantity || item.available ? [{ key: item.key, name: item.name, unit: item.stockUnit, quantity }] : [];
    });
}

export function buildShoppingListText() {
  const people = getShoppingPeople();
  const lines = ['LISTA DEL SÚPER SEMANAL - VITTA', people === 1 ? 'Para 1 persona' : `Para ${people} personas`, ''];
  getShoppingSections().forEach(({ title, items }) => {
    lines.push(title.toUpperCase());
    items.forEach(item => {
      const quantity = item.quantity ? ` — ${item.quantity}` : '';
      const planned = item.planned ? ` (usar ${item.planned})` : '';
      lines.push(`${item.checked ? '[x]' : '[ ]'} ${item.name}${quantity}${planned}`, item.url);
    });
    lines.push('');
  });
  lines.push('Las cantidades indicadas como cocidas corresponden al alimento listo para usar.');
  return lines.join('\n');
}

export function toggleShoppingChecked(key) {
  state.shopping.checked[key] = !state.shopping.checked[key];
}

export function clearShoppingChecked() {
  state.shopping.checked = {};
}

// The Lider cart rejects names over 512 characters, so names are kept short. Returns the item, or null.
export function addCustomShoppingItem(name, cat) {
  const text = String(name ?? '').trim().slice(0, CUSTOM_ITEM_NAME_MAX);
  if (!text) return null;
  const item = { id: newItemId(), name: text, cat: SHOPPING_CATEGORIES.includes(cat) ? cat : 'Despensa y Grasas Saludables' };
  state.shopping.customItems.push(item);
  return item;
}

// Removes the item together with its check mark, price and chosen product.
export function removeCustomShoppingItem(id) {
  const shopping = state.shopping;
  shopping.customItems = shopping.customItems.filter(item => item.id !== id);
  for (const store of [shopping.checked, shopping.prices, shopping.products]) {
    if (store && typeof store === 'object') delete store[customShoppingKey(id)];
  }
}

// CLP has no decimals: "1.390", "$1390" and "1390" are all 1390. An empty field returns to the reference price.
export function saveShoppingPrice(key, value, itemUrl = '') {
  const prices = { ...getSavedShoppingPrices() };
  const amount = parseShoppingAmount(value);
  if (Number.isNaN(amount)) return false;
  if (amount === null) delete prices[key];
  else {
    prices[key] = amount;
    const product = getChosenProduct(key);
    const name = key.split('__')[1];
    const productUrl = product?.url || SHOPPING_REFERENCE_PRICES[name]?.url || cleanLiderProductUrl(itemUrl);
    recordShoppingPrice(key, amount, productUrl);
  }
  state.shopping.prices = prices;
  return true;
}

// "1 L", "1000" or "1.000 ml" -> 1000. Returns null when no usable size was typed.
export function parsePackageSize(text, unit = '') {
  const converted = String(text ?? '').trim().match(/^(\d+(?:[.,]\d+)?)\s*(kg|l)$/i);
  if (converted && ((unit === 'g' && converted[2].toLowerCase() === 'kg') || (unit === 'ml' && converted[2].toLowerCase() === 'l'))) {
    const amount = Math.round(Number(converted[1].replace(',', '.')) * 1000);
    return Number.isSafeInteger(amount) && amount > 0 && amount <= 100000 ? amount : null;
  }
  const digits = String(text ?? '').replace(/\D/g, '');
  const amount = digits ? Number(digits) : NaN;
  return Number.isSafeInteger(amount) && amount > 0 && amount <= 100000 ? amount : null;
}

// Uses a Lider product page for an item. Returns false when the link is not a Lider product page.
// A different product needs its own price, so the previous one is dropped.
export function chooseShoppingProduct(key, link, size = null) {
  const url = cleanLiderProductUrl(link);
  if (!url) return false;
  const current = getChosenProduct(key);
  const products = { ...getChosenProducts() };
  const prices = { ...getSavedShoppingPrices() };
  if (url !== current?.url) delete prices[key];
  products[key] = size ? { url, size } : { url };
  state.shopping.products = products;
  state.shopping.prices = prices;
  return true;
}

// Goes back to VITTA's product and its reference price.
export function resetShoppingProduct(key) {
  const products = { ...getChosenProducts() };
  const prices = { ...getSavedShoppingPrices() };
  delete products[key];
  delete prices[key];
  state.shopping.products = products;
  state.shopping.prices = prices;
}
