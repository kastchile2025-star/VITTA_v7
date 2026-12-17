// Pruebas de la lógica y los datos de VITTA. Ejecutar: npm test  (o node --test "tests/**/*.test.js")
// Los módulos de assets/js no tocan la página al importarse, así que se prueban sin navegador.
import { beforeEach, test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';
import { fileURLToPath } from 'node:url';

import { DEFAULT_BREAKFAST, FOOD_DB, RECIPES, SHOPPING_CATEGORIES } from '../assets/js/data.js';
import { READY_MAIN_MEALS, READY_SIDE_OPTIONS, READY_SNACKS } from '../assets/js/ready-menu.js';
import { formatDateDisplay, formatDateISO, parseDateDisplay } from '../assets/js/dates.js';
import { escapeHtml, joinSpanishList } from '../assets/js/format.js';
import {
  DEFAULT_PROFILE, createEmptyDayLog, loadState, normalizeCustomShoppingItems, normalizeReadySideOverrides,
  peekDayLog, persistState, resetState, state
} from '../assets/js/state.js';
import { calculateDailyScore, calculateTargets, getDayConsumed } from '../assets/js/nutrition.js';
import {
  findRecipe, generateWeeklyPlanData, getScaledDayMeals, normalizeMealTime, placeReadyMeal, saveReadySideChoice, swapMeal, toggleMealPin
} from '../assets/js/menu.js';
import { getIngredientNutrition, meetsMenuTarget } from '../assets/js/menu-portions.js';
import {
  applyMenuDay, clearDayMeals, clearHistory, dayHasMeals, deleteWeight, DIARY_FOODS, importBackupData, loadDemoHistory,
  mealsReplacedByMenu, recordDiaryFood, removeDiaryItem, saveWeight, setMealSkipped, setWaterMl
} from '../assets/js/diary.js';
import {
  addCustomShoppingItem, buildShoppingGroups, chooseShoppingProduct, cleanLiderProductUrl, formatShoppingQuantity,
  getShoppingSections, parsePackageSize, removeCustomShoppingItem, resetShoppingProduct, saveShoppingPrice,
  SHOPPING_REFERENCE_PRICES
} from '../assets/js/shopping.js';
import { MEAL_MEDIA } from '../assets/js/meal-media.js';
import { buildVittaShoppingWorkbook } from '../assets/js/shopping-excel.js';
import { ACTIONS } from '../assets/js/app.js';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const read = file => fs.readFileSync(path.join(ROOT, file), 'utf8');
const TODAY = formatDateISO(new Date());

function memoryStorage() {
  const data = new Map();
  return {
    getItem: key => (data.has(key) ? data.get(key) : null),
    setItem: (key, value) => data.set(key, String(value)),
    removeItem: key => data.delete(key)
  };
}

beforeEach(() => {
  globalThis.localStorage = memoryStorage();
  resetState();
});

const PREPARE_DAY = { desayuno: 'd_cafe_leche_azucar', almuerzo: 'a_pollo_quinoa', cena: 'c_merluza_papas', snacks: 'o_yogur_frutillas' };
const READY_DAY = { desayuno: 'd_cafe_leche_azucar', almuerzo: 'ready_fish', cena: 'ready_chickpea', snacks: 'ready_yogurt' };
const BIG_PROFILE = { ...DEFAULT_PROFILE, sex: 'male', age: 20, weight: 150, height: 200, activity: 1.9, goal: 'surplus' };

// The same menu on all 7 days, so weekly totals are 7 times one day.
function setWeek(mode, day) {
  state.weeklyPlan.mode = mode;
  state.weeklyPlan[mode === 'ready' ? 'readyDays' : 'days'] = Array.from({ length: 7 }, () => ({ ...day }));
  state.weeklyPlan.breakfastPreset = DEFAULT_BREAKFAST.id;
  state.weeklyPlan.readySideOverrides = {};
}

const shoppingItems = () => getShoppingSections().flatMap(section => section.items);
const findItem = name => shoppingItems().find(item => item.name === name);
const saved = () => JSON.parse(localStorage.getItem('vitta_app_state_v1'));

/* ---------------------------------------------------------------- Cálculos */

test('calculateTargets aplica Mifflin-St Jeor, el déficit y el reparto alto en proteína', () => {
  const { goalDesc, ...targets } = calculateTargets();
  // Hombre, 38 años, 74 kg, 170 cm, actividad 1.375: TMB 1617.5, TDEE 2224, meta 2224 - 450.
  assert.deepEqual(targets, {
    bmr: 1618, tdee: 2224, targetKcal: 1774, formulaKcal: 1774, adjusted: false, proteinG: 155, carbsG: 177, fatsG: 49, waterGoalMl: 2000
  });
  assert.match(goalDesc, /^Perder grasa/);
});

test('calculateTargets nunca baja de 1200 kcal y suma 300 kcal para ganar masa', () => {
  const floor = calculateTargets({ ...DEFAULT_PROFILE, sex: 'female', age: 60, weight: 45, height: 150, activity: 1.2, goal: 'deficit' });
  assert.equal(floor.targetKcal, 1200);
  assert.equal(calculateTargets({ ...DEFAULT_PROFILE, goal: 'surplus' }).targetKcal, 2524);
});

test('calculateTargets usa los porcentajes personalizados', () => {
  const targets = calculateTargets({ ...DEFAULT_PROFILE, macroSplit: 'custom', customMacros: { p: 40, c: 30, f: 30 } });
  assert.deepEqual([targets.proteinG, targets.carbsG, targets.fatsG], [177, 133, 59]);
});

test('el puntaje VITTA suma calorías, proteína, agua y hábitos', () => {
  assert.equal(calculateDailyScore(TODAY, calculateTargets()), 0);
  recordDiaryFood('almuerzo', { name: 'Plato', grams: null, kcal: 1774, p: 155, c: 177, f: 49 });
  setWaterMl(2000);
  for (const habit of state.habitsCatalog) peekDayLog(TODAY).habits[habit.id] = true;
  assert.equal(calculateDailyScore(TODAY, calculateTargets()), 100);
});

test('las fechas DD/MM/AAAA se validan de verdad', () => {
  assert.equal(parseDateDisplay('9/12/2026'), '2026-12-09');
  assert.equal(parseDateDisplay('09122026'), '2026-12-09');
  assert.equal(parseDateDisplay('31/02/2026'), '');
  assert.equal(parseDateDisplay('00/00/0000'), '');
  assert.equal(parseDateDisplay('2026-12-09'), '');
  assert.equal(formatDateDisplay('2026-12-09'), '09/12/2026');
});

test('los horarios de comida se normalizan a HH:MM', () => {
  assert.deepEqual(['7:05', '1330', '23:59', '24:00', '12:60', 'ab', null].map(normalizeMealTime),
    ['07:05', '13:30', '23:59', '', '', '', '']);
});

test('los textos de la interfaz se escapan y las listas se escriben en español', () => {
  assert.equal(escapeHtml('<a href="x">\'&'), '&lt;a href=&quot;x&quot;&gt;&#39;&amp;');
  assert.deepEqual([[], ['a'], ['a', 'b'], ['a', 'b', 'c']].map(joinSpanishList), ['', 'a', 'a y b', 'a, b y c']);
});

/* ------------------------------------------------------- getScaledDayMeals */

test('getScaledDayMeals ajusta macros con las porciones que se muestran y deja fijo el café', () => {
  setWeek('prepare', PREPARE_DAY);
  const day = getScaledDayMeals(0);
  const targets = calculateTargets();
  assert.ok(meetsMenuTarget(day.totalKcal, targets.targetKcal));
  assert.ok(meetsMenuTarget(day.totalP, targets.proteinG));
  assert.ok(meetsMenuTarget(day.totalC, targets.carbsG));
  assert.ok(meetsMenuTarget(day.totalF, targets.fatsG));
  assert.equal(day.meals.desayuno.kcal, 54);
  assert.deepEqual(day.meals.desayuno.ingredients, DEFAULT_BREAKFAST.ingredients);
  for (const key of ['almuerzo', 'cena', 'snacks']) {
    const meal = day.meals[key];
    assert.equal(meal.estimated, true);
    assert.ok(meal.ingredients.every(i => Number.isInteger(i.qty) && i.qty >= 1));
    const nutrition = meal.ingredients.map(getIngredientNutrition);
    for (const macro of ['kcal', 'p', 'c', 'f']) {
      const sum = nutrition.reduce((total, ingredient) => total + ingredient[macro], 0);
      assert.ok(Math.abs(meal[macro] - sum) < 0.051, `${meal.name} · ${macro}`);
    }
  }
});

test('getScaledDayMeals conserva límites de porción cuando una meta no es alcanzable', () => {
  setWeek('prepare', PREPARE_DAY);
  state.profile = BIG_PROFILE;
  const day = getScaledDayMeals(0);
  const lunch = day.meals.almuerzo.ingredients;
  assert.ok(lunch.find(i => i.name === 'Pechuga de pollo').qty <= 345);
  assert.ok(lunch.find(i => i.name === 'Palta / Aguacate').qty <= 80);
  assert.equal(meetsMenuTarget(day.totalKcal, calculateTargets().targetKcal), false);
});

test('getScaledDayMeals no escala los platos listos y suma sus acompañamientos sugeridos', () => {
  setWeek('ready', READY_DAY);
  state.profile = BIG_PROFILE;
  const lunch = getScaledDayMeals(0).meals.almuerzo;
  assert.equal(lunch.kcal, 531); // merluza 385 + papas 130 + ensalada 16
  assert.deepEqual(lunch.sides.map(side => side.name), ['Papas en rodajas al horno', 'Ensalada mixta lista']);
  assert.equal(lunch.servingGrams, 460);
  assert.equal(lunch.ingredients.length, 3);
});

/* ----------------------------------------------------------- Acompañamientos */

test('los acompañamientos editados cambian solo ese día y esa comida', () => {
  setWeek('ready', READY_DAY);
  saveReadySideChoice(0, 'almuerzo', 'ready_fish', { rice: 220 });
  const monday = getScaledDayMeals(0).meals.almuerzo;
  assert.deepEqual(monday.sides.map(side => [side.id, side.ingredient.qty]), [['rice', 220]]);
  assert.equal(monday.kcal, 682); // 385 + 2 porciones de arroz de 148,5 kcal
  assert.equal(getScaledDayMeals(1).meals.almuerzo.kcal, 531);
});

test('regenerar conserva el plato fijado y sus acompañamientos en el modo que corresponde', () => {
  setWeek('prepare', PREPARE_DAY);
  assert.equal(toggleMealPin(0, 'almuerzo'), true);
  generateWeeklyPlanData('vegetarian');
  assert.equal(getScaledDayMeals(0).meals.almuerzo.id, PREPARE_DAY.almuerzo);
  assert.ok(state.weeklyPlan.days.slice(1).every(day => RECIPES.almuerzo.find(recipe => recipe.id === day.almuerzo).tags.includes('vegetarian')));

  setWeek('ready', READY_DAY);
  assert.equal(toggleMealPin(0, 'almuerzo'), true, 'la marca de Para preparar no se aplica a Listos');
  saveReadySideChoice(0, 'almuerzo', READY_DAY.almuerzo, { rice: 220 });
  generateWeeklyPlanData('balanced');
  const meal = getScaledDayMeals(0).meals.almuerzo;
  assert.equal(meal.id, READY_DAY.almuerzo);
  assert.deepEqual(meal.sides.map(side => [side.id, side.ingredient.qty]), [['rice', 220]]);
});

test('los acompañamientos editados de un plato no pasan al plato que lo reemplaza', () => {
  setWeek('ready', READY_DAY);
  saveReadySideChoice(0, 'almuerzo', 'ready_fish', { rice: 220 });
  // Even if the slot changes without clearing them (for example, from an imported file).
  state.weeklyPlan.readyDays[0].almuerzo = 'ready_chickpea';
  assert.deepEqual(getScaledDayMeals(0).meals.almuerzo.sides.map(side => side.id), ['salad']);

  // Choosing from the catalog or swapping the dish forgets the slot's edited sides.
  state.weeklyPlan.readyDays[0].almuerzo = 'ready_fish';
  state.weeklyPlan.selectedDay = 0;
  assert.equal(placeReadyMeal('ready_nuggets', 'almuerzo').id, 'ready_nuggets');
  assert.equal(state.weeklyPlan.readySideOverrides[0].almuerzo, undefined);
  saveReadySideChoice(0, 'cena', 'ready_chickpea', {});
  const next = swapMeal(0, 'cena');
  assert.notEqual(next.id, 'ready_chickpea');
  assert.equal(state.weeklyPlan.readySideOverrides[0].cena, undefined);

  // A new week starts with suggested sides.
  saveReadySideChoice(2, 'cena', 'ready_fish', {});
  generateWeeklyPlanData('balanced');
  assert.deepEqual(state.weeklyPlan.readySideOverrides, {});
});

test('un plato del catálogo solo entra en la comida que le corresponde', () => {
  setWeek('ready', READY_DAY);
  assert.equal(placeReadyMeal('ready_yogurt', 'almuerzo'), null);
  assert.equal(placeReadyMeal('no-existe', 'cena'), null);
  state.weeklyPlan.mode = 'prepare';
  assert.equal(placeReadyMeal('ready_fish', 'almuerzo'), null);
});

test('los acompañamientos guardados con el formato anterior se asignan al plato que se veía', () => {
  setWeek('ready', READY_DAY);
  state.weeklyPlan.readySideOverrides = { 0: { almuerzo: { rice: 220 } }, 1: { cena: 'dañado' } };
  normalizeReadySideOverrides();
  assert.deepEqual(state.weeklyPlan.readySideOverrides, { 0: { almuerzo: { mealId: 'ready_fish', sides: { rice: 220 } } } });
  assert.equal(getScaledDayMeals(0).meals.almuerzo.kcal, 682, 'el menú visible no cambia');
});

/* ----------------------------------------------------- Lista de compras */

test('buildShoppingGroups suma los ingredientes de los 7 días', () => {
  setWeek('prepare', PREPARE_DAY);
  const groups = buildShoppingGroups();
  const chickenPerDay = getScaledDayMeals(0).meals.almuerzo.ingredients.find(i => i.name === 'Pechuga de pollo').qty;
  assert.equal(groups['Proteínas y Lácteos'].find(item => item.name === 'Pechuga de pollo').qty, chickenPerDay * 7);
  assert.equal(groups['Proteínas y Lácteos'].find(item => item.name === 'Leche descremada').qty, 700);
  assert.equal(groups['Frutas y Verduras'].find(item => item.name === 'Limón').qty, 0, 'los condimentos van sin cantidad');
  assert.ok(groups['Despensa y Grasas Saludables'].some(item => item.name === 'Orégano'));
  assert.deepEqual(Object.keys(groups), SHOPPING_CATEGORIES);
});

test('buildShoppingGroups convierte los platos listos a envases completos', () => {
  setWeek('ready', READY_DAY);
  const items = Object.values(buildShoppingGroups()).flat();
  const fish = items.find(item => item.name === 'Merluza apanada Lider (500 g)');
  assert.deepEqual([fish.plannedGrams, fish.qty, fish.unit], [1750, 4, 'envases']);
  const salad = items.find(item => item.name.startsWith('Ensalada Toscana'));
  assert.deepEqual([salad.plannedGrams, salad.qty], [1260, 5]); // 14 porciones de 90 g en bolsas de 300 g
  assert.equal(items.find(item => item.name === 'Yogur griego natural (150 g)').qty, 7);
});

test('los ítems extra tienen un id fijo, su categoría y un nombre dentro del límite del carrito', () => {
  setWeek('prepare', PREPARE_DAY);
  const lemons = addCustomShoppingItem('  Limones  ', 'Frutas y Verduras');
  const bread = addCustomShoppingItem('x'.repeat(600), 'Categoría inexistente');
  assert.equal(addCustomShoppingItem('   ', 'Frutas y Verduras'), null);
  assert.match(lemons.id, /^[A-Za-z0-9_-]+$/);
  const groups = buildShoppingGroups();
  const lemonRow = groups['Frutas y Verduras'].find(item => item.name === 'Limones');
  assert.deepEqual([lemonRow.key, lemonRow.isCustom, lemonRow.qty], [`custom__${lemons.id}`, true, null]);
  assert.equal(bread.name.length, 120);
  assert.equal(bread.cat, 'Despensa y Grasas Saludables');
  assert.match(read('index.html'), /id="custom-shop-input"[^>]*maxlength="120"/);
});

test('borrar un ítem extra no cambia la marca, el precio ni el producto de los demás', () => {
  // A list saved before the fix: keys use the item's position.
  localStorage.setItem('vitta_app_state_v1', JSON.stringify({
    shopping: {
      customItems: [{ name: 'Limones', cat: 'Frutas y Verduras' }, { name: 'Pan', cat: 'Cereales y Legumbres' }],
      checked: { custom__1__Pan: true }, prices: { custom__1__Pan: 1500 },
      products: { custom__1__Pan: { url: 'https://super.lider.cl/ip/panaderia/00780123456789' } }
    }
  }));
  loadState();
  const [lemons, bread] = state.shopping.customItems;
  const breadKey = `custom__${bread.id}`;
  assert.deepEqual([state.shopping.checked, state.shopping.prices, Object.keys(state.shopping.products)],
    [{ [breadKey]: true }, { [breadKey]: 1500 }, [breadKey]], 'las claves por posición se migran');

  removeCustomShoppingItem(lemons.id);
  const pan = findItem('Pan');
  assert.deepEqual([pan.key, pan.checked, pan.price, pan.chosen], [breadKey, true, 1500, true]);

  removeCustomShoppingItem(bread.id);
  assert.deepEqual([state.shopping.checked, state.shopping.prices, state.shopping.products], [{}, {}, {}],
    'el ítem borrado no deja datos huérfanos');
});

test('los nombres de ítems extra guardados se limpian al cargar', () => {
  state.shopping.customItems = [{ name: `  ${'x'.repeat(600)}  ` }, { name: '   ' }, { name: 42 }, null];
  normalizeCustomShoppingItems();
  assert.equal(state.shopping.customItems.length, 1);
  assert.equal(state.shopping.customItems[0].name.length, 120);
});

test('los precios usan la referencia, el precio escrito por el usuario o el producto elegido', () => {
  setWeek('prepare', PREPARE_DAY);
  const milk = findItem('Leche descremada');
  assert.deepEqual([milk.price, milk.packages, milk.subtotal, milk.isReferencePrice], [1000, 1, 1000, true]);
  const sugar = findItem('Azúcar');
  assert.deepEqual([sugar.isFree, sugar.subtotal], [true, 0]);

  saveShoppingPrice(milk.key, '$ 990');
  const typed = findItem('Leche descremada');
  assert.deepEqual([typed.price, typed.subtotal, typed.isReferencePrice], [990, 990, false]);
  saveShoppingPrice(milk.key, '');
  assert.equal(findItem('Leche descremada').price, 1000, 'un campo vacío vuelve a la referencia');

  assert.equal(chooseShoppingProduct(milk.key, 'https://evil.com/ip/1'), false);
  saveShoppingPrice(milk.key, '990');
  assert.equal(chooseShoppingProduct(milk.key, 'https://super.lider.cl/ip/lacteos/00780123456789?utm=x', 500), true);
  const chosen = findItem('Leche descremada');
  assert.equal(chosen.url, 'https://super.lider.cl/ip/lacteos/00780123456789');
  assert.deepEqual([chosen.chosen, chosen.packages, chosen.price, chosen.subtotal], [true, 2, null, null],
    'otro producto necesita su propio precio');

  resetShoppingProduct(milk.key);
  assert.deepEqual([findItem('Leche descremada').chosen, findItem('Leche descremada').price], [false, 1000]);
});

test('cada ingrediente para preparar tiene su ficha de Lider con envase y precio de referencia', () => {
  const ingredients = new Map();
  for (const recipe of Object.values(RECIPES).flat()) {
    recipe.ingredients.forEach(ing => ingredients.set(ing.name, ing.unit));
    (recipe.seasonings || []).forEach(name => ingredients.set(name, ''));
  }
  for (const free of ['Azúcar', 'Café (porción para preparar)']) ingredients.delete(free);
  for (const [name, unit] of ingredients) {
    const product = SHOPPING_REFERENCE_PRICES[name];
    assert.ok(product?.url, `${name}: falta su ficha de Lider`);
    assert.equal(cleanLiderProductUrl(product.url), product.url, `${name}: enlace no limpio`);
    assert.ok(Number.isSafeInteger(product.price) && product.price > 0, `${name}: precio`);
    assert.ok(product.pack && product.similar, `${name}: envase y búsqueda de similares`);
    if (product.size) {
      assert.ok(Number.isSafeInteger(product.size) && product.size > 0, `${name}: tamaño`);
      assert.equal(product.unit, unit, `${name}: el envase debe usar la unidad de la receta`);
    }
    if (product.perKg) assert.equal(unit, 'g', `${name}: a granel se planifica en gramos`);
  }
});

test('la lista para preparar enlaza la ficha de Lider y cuenta envases para el carrito', () => {
  setWeek('prepare', { ...PREPARE_DAY, desayuno: 'd_avena_fruta' });
  const groups = buildShoppingGroups();
  const grams = name => Object.values(groups).flat().find(item => item.name === name).qty;

  const salad = findItem('Ensalada verde mixta');
  const bags = Math.ceil(grams('Ensalada verde mixta') / 600);
  assert.deepEqual([salad.url, salad.linkLabel, salad.units, salad.subtotal, salad.referencePack],
    ['https://super.lider.cl/ip/verduras/00780461085278', 'Ver producto en Lider.cl', bags, bags * 2290, 'bolsa 600 g']);
  assert.equal(salad.similarUrl, 'https://super.lider.cl/search?q=ensalada+mix');

  const lemon = findItem('Limón');
  assert.deepEqual([lemon.quantity, lemon.units, lemon.subtotal], ['', 1, 2390], 'un condimento es un envase');

  // The rice is planned cooked: a 1 kg bag gives about 3 kg.
  const rice = findItem('Arroz integral cocido');
  assert.deepEqual([rice.units, rice.subtotal], [Math.ceil(grams('Arroz integral cocido') / 3000), 2090]);
  chooseShoppingProduct(rice.key, 'https://super.lider.cl/ip/arroz-y-legumbres/00780012073742', 100);
  assert.deepEqual([findItem('Arroz integral cocido').packages, findItem('Arroz integral cocido').units],
    [Math.ceil(grams('Arroz integral cocido') / 300), null], 'otra bolsa también rinde cocido; su cantidad se elige en Lider');

  const banana = findItem('Plátano');
  const kg = grams('Plátano') / 1000;
  assert.deepEqual([banana.kg, banana.units, banana.subtotal, banana.perPackage], [kg, null, Math.round(990 * kg), false],
    'a granel se cobra por kilo y la cantidad se elige en Lider');
});

test('el tamaño del envase se lee de lo que escribe el usuario', () => {
  assert.deepEqual(['1000', '1.000 ml', '1 L', '', '0', 'abc', '999999'].map(parsePackageSize), [1000, 1000, 1, null, null, null, null]);
});

test('los platos listos indican envases para el carrito y el precio visto en Lider', () => {
  setWeek('ready', READY_DAY);
  const fish = findItem('Merluza apanada Lider (500 g)');
  assert.deepEqual([fish.units, fish.quantity, fish.planned], [4, '4 envases', '1,75 kg']);
  const salad = shoppingItems().find(item => item.name.startsWith('Ensalada Toscana'));
  assert.deepEqual([salad.price, salad.subtotal, salad.seenOn, salad.isReferencePrice], [1590, 7950, '9 dic.', false]);
});

test('cleanLiderProductUrl conserva solo fichas https de Lider', () => {
  assert.equal(cleanLiderProductUrl(' https://www.lider.cl/ip/lacteos/00780295500779/?utm_source=x#top '),
    'https://www.lider.cl/ip/lacteos/00780295500779');
  for (const url of ['http://super.lider.cl/ip/00780295500779', 'https://evil.com/ip/00780295500779',
    'https://super.lider.cl:8443/ip/00780295500779', 'https://u:p@super.lider.cl/ip/00780295500779',
    'https://super.lider.cl/search?q=palta', 'https://super.lider.cl/ip/123', 'no es un enlace']) {
    assert.equal(cleanLiderProductUrl(url), '', url);
  }
});

test('formatShoppingQuantity pasa a kg y L desde 1000', () => {
  assert.deepEqual([
    { qty: 1500, unit: 'g' }, { qty: 2000, unit: 'ml' }, { qty: 999, unit: 'g' }, { qty: 14, unit: 'u' }, { qty: 0, unit: 'g' }
  ].map(formatShoppingQuantity), ['1,5 kg', '2 L', '999 g', '14 u', '']);
});

/* --------------------------------------------------------- Exportar Excel */

function readZip(bytes) {
  const end = bytes.length - 22;
  assert.equal(bytes.readUInt32LE(end), 0x06054b50, 'falta el fin del directorio ZIP');
  const count = bytes.readUInt16LE(end + 10);
  let offset = bytes.readUInt32LE(end + 16);
  const entries = {};
  for (let i = 0; i < count; i++) {
    assert.equal(bytes.readUInt32LE(offset), 0x02014b50);
    assert.equal(bytes.readUInt16LE(offset + 10), 0, 'sin compresión');
    const crc = bytes.readUInt32LE(offset + 16);
    const size = bytes.readUInt32LE(offset + 20);
    const nameLength = bytes.readUInt16LE(offset + 28);
    const local = bytes.readUInt32LE(offset + 42);
    const name = bytes.toString('utf8', offset + 46, offset + 46 + nameLength);
    assert.equal(bytes.readUInt32LE(local), 0x04034b50, name);
    const start = local + 30 + bytes.readUInt16LE(local + 26) + bytes.readUInt16LE(local + 28);
    const data = bytes.subarray(start, start + size);
    assert.equal(zlib.crc32(data), crc, `CRC de ${name}`);
    entries[name] = data.toString('utf8');
    offset += 46 + nameLength + bytes.readUInt16LE(offset + 30) + bytes.readUInt16LE(offset + 32);
  }
  return entries;
}

test('el Excel es un ZIP válido con texto escapado y un enlace por producto', async () => {
  setWeek('prepare', PREPARE_DAY);
  addCustomShoppingItem('Té & <limón> =1+1', 'Despensa y Grasas Saludables');
  const blob = buildVittaShoppingWorkbook(getShoppingSections(), '09/12/2026');
  const entries = readZip(Buffer.from(await blob.arrayBuffer()));
  assert.deepEqual(Object.keys(entries).sort(), ['[Content_Types].xml', '_rels/.rels', 'xl/_rels/workbook.xml.rels',
    'xl/styles.xml', 'xl/workbook.xml', 'xl/worksheets/_rels/sheet1.xml.rels', 'xl/worksheets/sheet1.xml']);
  const sheet = entries['xl/worksheets/sheet1.xml'];
  assert.ok(sheet.includes('Té &amp; &lt;limón&gt; =1+1'));
  assert.ok(!sheet.includes('<f>'), 'ningún texto se convierte en fórmula');
  assert.equal(sheet.match(/<hyperlink /g).length, shoppingItems().length);
});

/* ---------------------------------------------- Diario, pesos y respaldo */

test('un usuario nuevo empieza sin datos de ejemplo', () => {
  assert.equal(loadState(), '');
  assert.deepEqual([state.logsByDate, state.weightHistory], [{}, []]);
});

test('si los datos guardados están dañados, VITTA avisa y guarda una copia antes de sobrescribirlos', t => {
  t.mock.method(console, 'error', () => {});
  localStorage.setItem('vitta_app_state_v1', '{"logsByDate": dañado');
  assert.match(loadState(), /copia/);
  assert.equal(localStorage.getItem('vitta_app_state_v1_corrupto'), '{"logsByDate": dañado');
  assert.deepEqual([state.logsByDate, state.weightHistory], [{}, []]);
});

test('el diario siempre abre en la fecha de hoy y el historial de pesos queda ordenado', () => {
  localStorage.setItem('vitta_app_state_v1', JSON.stringify({
    selectedDate: '2020-01-01',
    weightHistory: [{ date: '2026-12-01', weight: 74 }, { date: '2026-10-01', weight: 77 }]
  }));
  loadState();
  assert.equal(state.selectedDate, TODAY);
  assert.deepEqual(state.weightHistory.map(w => w.date), ['2026-10-01', '2026-12-01']);
});

test('mirar un día no lo guarda, y un día que queda vacío tampoco', () => {
  getDayConsumed('2020-02-02');
  calculateDailyScore('2020-02-02', calculateTargets());
  assert.equal('2020-02-02' in state.logsByDate, false);
  state.selectedDate = '2020-03-03';
  recordDiaryFood('almuerzo', { name: 'Pan', grams: 50, kcal: 130, p: 4, c: 26, f: 1 });
  persistState();
  assert.equal('2020-03-03' in saved().logsByDate, true);
  removeDiaryItem('almuerzo', 0);
  persistState();
  assert.equal('2020-03-03' in state.logsByDate, false);
  assert.equal('2020-03-03' in saved().logsByDate, false);
});

test('marcar «No comí» quita lo registrado y desmarcarlo no lo recupera', () => {
  recordDiaryFood('cena', { name: 'Sopa', grams: 300, kcal: 200, p: 8, c: 20, f: 6 });
  setMealSkipped('cena', true);
  assert.deepEqual([peekDayLog(TODAY).meals.cena, peekDayLog(TODAY).skippedMeals.cena], [[], true]);
  setMealSkipped('cena', false);
  assert.equal(peekDayLog(TODAY).skippedMeals.cena, undefined);
  recordDiaryFood('cena', { name: 'Sopa', grams: 300, kcal: 200, p: 8, c: 20, f: 6 });
  setMealSkipped('cena', true);
  recordDiaryFood('cena', { name: 'Pan', grams: 50, kcal: 130, p: 4, c: 26, f: 1 });
  assert.equal(peekDayLog(TODAY).skippedMeals.cena, undefined, 'registrar algo desmarca la comida omitida');
});

test('el hábito de agua sigue a la meta diaria y el agua nunca es negativa', () => {
  setWaterMl(1750);
  assert.equal(peekDayLog(TODAY).habits.water, false);
  setWaterMl(2000);
  assert.equal(peekDayLog(TODAY).habits.water, true);
  setWaterMl(-500);
  assert.equal(peekDayLog(TODAY).waterMl, 0);
});

test('aplicar el menú reemplaza solo comidas no omitidas y avisa qué registró el usuario a mano', () => {
  setWeek('prepare', PREPARE_DAY);
  assert.deepEqual(mealsReplacedByMenu(0), [], 'un día vacío no tiene nada que reemplazar');
  applyMenuDay(0);
  assert.deepEqual(mealsReplacedByMenu(0), [], 'aplicar el mismo menú otra vez no es un cambio');
  const log = peekDayLog(TODAY);
  log.meals.almuerzo = [{ name: 'Mi almuerzo real', grams: 300, kcal: 700, p: 30, c: 80, f: 20 }];
  log.meals.cena = [{ name: 'Sopa', grams: 300, kcal: 200, p: 8, c: 20, f: 6 }];
  log.skippedMeals = { snacks: true };
  log.meals.snacks = [];
  assert.deepEqual(mealsReplacedByMenu(0).map(meal => meal.key), ['almuerzo', 'cena']);
  applyMenuDay(0);
  assert.match(peekDayLog(TODAY).meals.almuerzo[0].name, /^Pollo a la plancha/);
  assert.deepEqual(peekDayLog(TODAY).meals.snacks, [], 'una comida omitida sigue omitida');
});

test('limpiar las comidas del día conserva el agua y los hábitos', () => {
  assert.equal(dayHasMeals(), false);
  recordDiaryFood('desayuno', { name: 'Pan', grams: 50, kcal: 130, p: 4, c: 26, f: 1 });
  setWaterMl(500);
  peekDayLog(TODAY).habits.protein = true;
  assert.equal(dayHasMeals(), true);
  clearDayMeals();
  const log = peekDayLog(TODAY);
  assert.deepEqual([log.meals.desayuno.length, log.waterMl, log.habits.protein], [0, 500, true]);
});

test('los pesos: uno por fecha, borrar usa la posición real y el perfil sigue al más reciente', () => {
  saveWeight('2026-11-01', 76);
  saveWeight('2026-12-01', 74);
  saveWeight('2026-11-01', 75.5);
  assert.deepEqual(state.weightHistory, [{ date: '2026-11-01', weight: 75.5 }, { date: '2026-12-01', weight: 74 }]);
  assert.equal(state.profile.weight, 74);

  // Unsorted, as after migrating legacy data.
  state.weightHistory = [{ date: '2026-12-01', weight: 74 }, { date: '2026-11-01', weight: 76 }, { date: '2026-10-01', weight: 77 }];
  assert.equal(deleteWeight(0), true);
  assert.deepEqual(state.weightHistory.map(w => w.date), ['2026-11-01', '2026-10-01']);
  assert.equal(state.profile.weight, 76);
  state.profile.weight = 73;
  deleteWeight(1);
  assert.equal(state.profile.weight, 73, 'un peso del perfil escrito a mano se mantiene');
  assert.equal(deleteWeight(5), false);
});

test('empezar de cero borra el historial y conserva perfil, menú y lista; los ejemplos lo reemplazan', () => {
  setWeek('prepare', PREPARE_DAY);
  state.logsByDate['2020-01-01'] = { ...createEmptyDayLog(), waterMl: 500 };
  state.weightHistory = [{ date: '2020-01-01', weight: 90 }];
  state.profile.age = 50;
  addCustomShoppingItem('Limones', 'Frutas y Verduras');
  clearHistory();
  assert.deepEqual([state.logsByDate, state.weightHistory], [{}, []]);
  assert.deepEqual([state.profile.age, state.shopping.customItems.length, state.weeklyPlan.days[0].almuerzo], [50, 1, 'a_pollo_quinoa']);
  loadDemoHistory();
  assert.deepEqual([Object.keys(state.logsByDate).length, state.weightHistory.length], [7, 4]);
});

test('importar un respaldo lo normaliza, y uno inválido deja el estado intacto', () => {
  state.profile.age = 40;
  const before = state;
  assert.throws(() => importBackupData({ logsByDate: {} }), /Perfil inválido/);
  assert.throws(() => importBackupData({ profile: { age: 30 }, weightHistory: 'no' }), /Datos inválidos/);
  assert.equal(state, before);
  assert.equal(state.profile.age, 40);

  importBackupData({
    profile: { age: 30 }, selectedDate: '2020-01-01',
    weightHistory: [{ date: '2026-12-01', weight: 74 }, { date: '2026-10-01', weight: 77 }],
    shopping: { customItems: [{ name: 'Pan', cat: 'Cereales y Legumbres' }], checked: {} }
  });
  assert.notEqual(state, before);
  assert.equal(state.profile.age, 30);
  assert.equal(state.selectedDate, TODAY);
  assert.deepEqual(state.weightHistory.map(w => w.date), ['2026-10-01', '2026-12-01']);
  assert.match(state.shopping.customItems[0].id, /^[A-Za-z0-9_-]+$/);
});

/* -------------------------------------------------------- Integridad datos */

const allRecipes = () => [...Object.values(RECIPES).flat(), ...READY_MAIN_MEALS, ...READY_SNACKS];

// General Atwater factors (4/4/9) overestimate fiber-rich foods: cooked corn is 96 kcal in USDA tables,
// 111 by this rule. The margin still catches typos such as a missing or extra digit.
function assertEnergyMatchesMacros(item) {
  const atwater = 4 * item.p + 4 * item.c + 9 * item.f;
  assert.ok(Math.abs(item.kcal - atwater) <= Math.max(item.kcal * 0.2, 12),
    `${item.id}: ${item.kcal} kcal declaradas vs ${atwater.toFixed(0)} según macros`);
}

test('las recetas tienen ids únicos, etiquetas válidas e ingredientes completos', () => {
  const recipes = allRecipes();
  const categories = new Set(SHOPPING_CATEGORIES);
  const tags = new Set(['balanced', 'high_protein', 'vegetarian', 'mediterranean']);
  assert.equal(new Set(recipes.map(recipe => recipe.id)).size, recipes.length, 'ids repetidos');
  for (const recipe of recipes) {
    assert.ok(recipe.tags.length && recipe.tags.every(tag => tags.has(tag)), recipe.id);
    assert.ok(recipe.steps.length, `${recipe.id} sin pasos`);
    assertEnergyMatchesMacros(recipe);
    for (const ingredient of recipe.ingredients) {
      assert.ok(Number.isFinite(ingredient.qty) && ingredient.qty > 0, `${recipe.id}: ${ingredient.name}`);
      assert.ok(['g', 'ml', 'u'].includes(ingredient.unit), `${recipe.id}: ${ingredient.name}`);
      assert.ok(categories.has(ingredient.cat), `${recipe.id}: ${ingredient.name} (${ingredient.cat})`);
    }
  }
});

test('la base del diario conserva el catálogo y contiene entradas coherentes', () => {
  assert.equal(FOOD_DB.length, 64);
  assert.ok(FOOD_DB.every(food => DIARY_FOODS.includes(food)));
  assert.equal(new Set(DIARY_FOODS.map(food => food.id)).size, DIARY_FOODS.length);
  for (const food of DIARY_FOODS) {
    assert.ok(food.defaultG > 0, food.id);
    assertEnergyMatchesMacros(food);
  }
});

test('cada receta tiene su imagen y cada imagen existe', () => {
  assert.deepEqual(Object.keys(MEAL_MEDIA).sort(), allRecipes().map(recipe => recipe.id).sort());
  for (const [id, entry] of Object.entries(MEAL_MEDIA)) {
    assert.ok(fs.existsSync(path.join(ROOT, entry.image)), `${id}: falta ${entry.image}`);
    assert.ok(entry.column < entry.columns && entry.row < entry.rows, id);
  }
});

test('los enlaces de producto del catálogo ya están en su forma limpia', () => {
  const urls = [...READY_MAIN_MEALS, ...READY_SNACKS, ...READY_SIDE_OPTIONS]
    .flatMap(meal => meal.ingredients || [meal.ingredient]).map(item => item.url).filter(Boolean);
  assert.ok(urls.length >= 10);
  for (const url of urls) assert.equal(cleanLiderProductUrl(url), url);
});

// Catches a misplaced decimal or a per-100 g value entered as per portion. The lower bound allows
// stews whose first ingredient is water: the chickpea jar (agua, garbanzos, zapallo...) has 56 kcal/100 g.
test('los platos listos declaran una energía plausible por cada 100 g', () => {
  for (const meal of READY_MAIN_MEALS) {
    const per100 = meal.mainNutrition.kcal / meal.mainIngredient.qty * 100;
    assert.ok(per100 >= 40 && per100 <= 450, `${meal.id}: ${per100.toFixed(0)} kcal/100 g`);
  }
  assert.equal(findRecipe('almuerzo', 'no-existe').id, findRecipe('almuerzo', RECIPES.almuerzo[0].id).id);
});

/* ------------------------------------------------- Página y política CSP */

test('index.html carga un solo módulo y nada de JavaScript en línea', () => {
  const html = read('index.html');
  assert.deepEqual([...html.matchAll(/<script\b[^>]*>/g)].map(m => m[0]), ['<script type="module" src="assets/js/main.js">']);
  assert.ok(!/<script>/.test(html), 'sin <script> en línea');
  assert.deepEqual(html.match(/\son[a-z]+=/g), null, 'sin manejadores on*=');
  assert.ok(!/javascript:/i.test(html));
  for (const [, file] of html.matchAll(/(?:src|href)="(assets\/[^"]+)"/g)) {
    assert.ok(fs.existsSync(path.join(ROOT, file)), `falta ${file}`);
  }
  const docx = /const DOCX_LIBRARY_SRC = '([^']+)'/.exec(read('assets/js/view-shopping.js'));
  assert.ok(docx && fs.existsSync(path.join(ROOT, docx[1])), 'la librería docx debe existir');
});

test('ningún módulo crea manejadores en línea ni usa eval', () => {
  for (const file of fs.readdirSync(path.join(ROOT, 'assets/js'))) {
    const code = read(`assets/js/${file}`);
    assert.deepEqual(code.match(/\son(?:click|input|change|submit|mouseover)="/g), null, file);
    assert.ok(!/\beval\(|new Function\(/.test(code), file);
  }
});

test('cada acción declarada en la página tiene su manejador', () => {
  const sources = [read('index.html'), ...fs.readdirSync(path.join(ROOT, 'assets/js')).map(f => read(`assets/js/${f}`))].join('\n');
  const types = { action: 'click', input: 'input', change: 'change', submit: 'submit', hover: 'hover' };
  const used = [];
  for (const [attribute, type] of Object.entries(types)) {
    for (const [, name] of sources.matchAll(new RegExp(`data-${attribute}="([A-Za-z]+)"`, 'g'))) used.push([type, name]);
    // Set from JavaScript: btn.dataset.action = 'setWaterGlasses'
    for (const [, name] of sources.matchAll(new RegExp(`dataset\\.${attribute} = '([A-Za-z]+)'`, 'g'))) used.push([type, name]);
  }
  assert.ok(used.length > 80, `solo ${used.length} acciones encontradas`);
  assert.deepEqual(used.filter(([type, name]) => typeof ACTIONS[type][name] !== 'function'), []);
  const declared = new Set(used.map(([type, name]) => `${type}:${name}`));
  const unused = Object.entries(ACTIONS).flatMap(([type, handlers]) => Object.keys(handlers).map(name => `${type}:${name}`))
    .filter(key => !declared.has(key));
  assert.deepEqual(unused, [], 'manejadores que ningún elemento usa');
});

// vitta.css is a prebuilt subset of Tailwind: a class missing from it silently does nothing.
test('cada clase de Tailwind que usa la app existe en vitta.css', () => {
  const css = read('assets/css/vitta.css');
  const source = [read('index.html'), ...fs.readdirSync(path.join(ROOT, 'assets/js')).map(f => read(`assets/js/${f}`))].join('\n');
  const strings = [/class="([^"]*)"/g, /'([^'\n]*)'/g, /`([^`]*)`/g].flatMap(pattern => [...source.matchAll(pattern)].map(m => m[1]));
  const tokens = new Set();
  for (const text of strings) {
    for (const token of text.replace(/\$\{[^}]*\}/g, ' ').split(/\s+/)) {
      if (token.includes('-') && /^-?[a-z][a-z0-9-]*(?::[a-z0-9-]+)*(?:-\[[^\]]+\]|\/[0-9]+|\.[0-9]+|-[0-9]+\/[0-9]+)?$/.test(token)) tokens.add(token);
    }
  }
  const utility = /^(?:[a-z]+:)*-?(?:bg|text|border|p[xytrbl]?|m[xytrbl]?|w|h|min-w|max-w|max-h|gap|grid-cols|col-span|space-[xy]|rounded(?:-[a-z]+)?|shadow|font|leading|tracking|from|via|to|flex|items|justify|inset|top|left|right|bottom|z|translate-[xy]|divide-[xy]|overflow(?:-[xy])?|line|list|cursor|backdrop|opacity|whitespace|place|self)(?:-|$)/;
  const selector = token => '.' + token.replace(/[:/[\].#%(),]/g, char => '\\' + char);
  const used = [...tokens].filter(token => utility.test(token));
  assert.ok(used.length > 250, `solo ${used.length} clases detectadas: revisa la extracción`);
  assert.deepEqual(used.filter(token => !css.includes(selector(token))), []);
});
