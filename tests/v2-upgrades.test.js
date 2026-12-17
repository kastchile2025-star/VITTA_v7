// Pruebas de las mejoras de la versión 2: alimentos excluidos, gasto real, personas, precios del carrito,
// recordatorios y datos compartidos por el servidor local. Ejecutar: npm test
import { beforeEach, test } from 'node:test';
import assert from 'node:assert/strict';

import { MEAL_TYPES, RECIPES, SHOPPING_CATEGORIES, WATER_GOAL_ML } from '../assets/js/data.js';
import { formatDateISO } from '../assets/js/dates.js';
import { adoptServerState, createDefaultState, createEmptyDayLog, getDayLog, persistState, resetState, state } from '../assets/js/state.js';
import { calculateTargets } from '../assets/js/nutrition.js';
import { findRecipe, generateWeeklyPlanData, getExcludableFoods, getRecipesForStyle, getWeeklyDays, replaceExcludedMeals, setMealTimes, toggleMealPin } from '../assets/js/menu.js';
import { recordDiaryFood } from '../assets/js/diary.js';
import { estimateRealExpenditure, targetFromExpenditure } from '../assets/js/progress.js';
import { buildShoppingGroups, buildShoppingListText, getShoppingPeople, getShoppingSections, setShoppingPeople } from '../assets/js/shopping.js';
import { buildVittaShoppingWorkbook } from '../assets/js/shopping-excel.js';
import { readCartPrices } from '../assets/js/cart-prices.js';
import { dueReminders, expectedWaterBy, getReminderSettings, setReminder } from '../assets/js/reminders.js';
import { pullServerState, queueServerSave, resetServerSync, setupServerSync } from '../assets/js/server-sync.js';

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
  resetServerSync();
});

const TODAY = '2026-12-10';
const daysBefore = (iso, days) => {
  const date = new Date(`${iso}T12:00:00`);
  date.setDate(date.getDate() - days);
  return formatDateISO(date);
};
const meal = kcal => ({ name: 'Comida', grams: null, kcal, p: 100, c: 200, f: 60 });
const foodsOf = recipe => recipe.ingredients.map(item => item.name);

/* ---------------------------------------------------- Alimentos excluidos */

// An ingredient of some lunches that leaves at least 3 dishes without it in every meal.
function partlyUsedFood() {
  for (const name of RECIPES.almuerzo.flatMap(foodsOf)) {
    const users = RECIPES.almuerzo.filter(recipe => foodsOf(recipe).includes(name)).length;
    const left = ['almuerzo', 'cena', 'snacks'].every(key => RECIPES[key].filter(recipe => !foodsOf(recipe).includes(name)).length >= 3);
    if (users >= 2 && left) return name;
  }
  throw new Error('Ningún ingrediente sirve para la prueba');
}

test('los alimentos que se pueden excluir salen de los platos, por categoría y en orden', () => {
  const groups = getExcludableFoods();
  const dishes = new Set(['almuerzo', 'cena', 'snacks'].flatMap(key => RECIPES[key].flatMap(foodsOf)));
  for (const { cat, names } of groups) {
    assert.ok(SHOPPING_CATEGORIES.includes(cat));
    assert.deepEqual(names, [...names].sort((a, b) => a.localeCompare(b, 'es')));
    assert.ok(names.every(name => dishes.has(name)));
  }
  const all = groups.flatMap(group => group.names);
  assert.equal(new Set(all).size, all.length);
  assert.ok(all.includes(partlyUsedFood()));
});

test('el menú deja fuera los platos con un alimento excluido', () => {
  const food = partlyUsedFood();
  state.profile.excludedFoods = [food];
  assert.ok(getRecipesForStyle('almuerzo', 'balanced').every(recipe => !foodsOf(recipe).includes(food)));
  generateWeeklyPlanData('balanced');
  for (const day of getWeeklyDays()) {
    for (const { key } of MEAL_TYPES) {
      if (key !== 'desayuno') assert.ok(!foodsOf(findRecipe(key, day[key])).includes(food), `${key}: ${day[key]}`);
    }
  }
});

test('si todos los platos de una comida tienen alimentos excluidos, el menú igual tiene platos', () => {
  state.profile.excludedFoods = [...new Set(RECIPES.snacks.flatMap(foodsOf))];
  assert.ok(getRecipesForStyle('snacks', 'balanced').length > 0);
});

test('al excluir un alimento cambian los platos que lo usan, salvo los fijados', () => {
  const food = partlyUsedFood();
  const lunch = RECIPES.almuerzo.find(recipe => foodsOf(recipe).includes(food));
  generateWeeklyPlanData('balanced');
  getWeeklyDays().forEach(day => { day.almuerzo = lunch.id; });
  toggleMealPin(0, 'almuerzo');
  state.profile.excludedFoods = [food];
  const slots = getWeeklyDays().flatMap((day, index) => ['almuerzo', 'cena', 'snacks']
    .filter(key => !(index === 0 && key === 'almuerzo')).map(key => [index, key]));
  const offending = slots.filter(([index, key]) => foodsOf(findRecipe(key, getWeeklyDays()[index][key])).includes(food));
  assert.equal(replaceExcludedMeals(), offending.length);
  assert.equal(getWeeklyDays()[0].almuerzo, lunch.id, 'el plato fijado se mantiene');
  for (const [index, key] of slots) assert.ok(!foodsOf(findRecipe(key, getWeeklyDays()[index][key])).includes(food), `día ${index} ${key}`);
  assert.equal(replaceExcludedMeals(), 0);
});

/* ------------------------------------------------------------ Gasto real */

test('el gasto real sale de lo comido y del cambio de peso', () => {
  for (let back = 1; back <= 20; back++) recordDiaryFood('almuerzo', meal(2000), daysBefore(TODAY, back));
  // Bajó 0,5 kg por semana durante 3 semanas.
  for (const back of [21, 14, 7, 0]) state.weightHistory.push({ date: daysBefore(TODAY, back), weight: 80 - (21 - back) / 14 });
  const estimate = estimateRealExpenditure(TODAY);
  assert.equal(estimate.ready, true);
  assert.equal(estimate.intake, 2000);
  assert.ok(Math.abs(estimate.weeklyChange + 0.5) < 1e-9);
  assert.equal(estimate.kcal, 2550);
});

test('sin datos suficientes no hay gasto real, y un valor imposible tampoco se usa', () => {
  for (let back = 1; back <= 10; back++) recordDiaryFood('almuerzo', meal(2000), daysBefore(TODAY, back));
  state.weightHistory.push({ date: daysBefore(TODAY, 3), weight: 80 }, { date: daysBefore(TODAY, 1), weight: 80 });
  assert.deepEqual(estimateRealExpenditure(TODAY), { ready: false, foodDays: 10, weights: 2, span: 2 });
  resetState();
  for (let back = 1; back <= 20; back++) recordDiaryFood('almuerzo', meal(600), daysBefore(TODAY, back));
  for (const back of [20, 10, 0]) state.weightHistory.push({ date: daysBefore(TODAY, back), weight: 80 });
  assert.equal(estimateRealExpenditure(TODAY).implausible, true);
});

test('la meta desde el gasto real usa los mismos márgenes que la fórmula', () => {
  assert.equal(targetFromExpenditure(2550, 'deficit'), 2100);
  assert.equal(targetFromExpenditure(2550, 'maintain'), 2550);
  assert.equal(targetFromExpenditure(2550, 'surplus'), 2850);
  assert.equal(targetFromExpenditure(1400, 'deficit'), 1200);
});

test('la meta ajustada al gasto real se aplica mientras el objetivo sea el mismo', () => {
  state.profile.adjustedTarget = { kcal: 2100, goal: 'deficit', date: TODAY };
  const targets = calculateTargets();
  assert.deepEqual([targets.targetKcal, targets.formulaKcal, targets.adjusted], [2100, 1774, true]);
  assert.match(targets.goalDesc, /ajustada a tu gasto real$/);
  assert.equal(targets.proteinG, Math.round(2100 * 0.35 / 4));
  state.profile.goal = 'surplus';
  assert.equal(calculateTargets().adjusted, false);
  state.profile.goal = 'deficit';
  state.profile.adjustedTarget = { kcal: 800, goal: 'deficit', date: TODAY };
  assert.equal(calculateTargets().targetKcal, 1774, 'un valor fuera de rango se ignora');
});

/* ---------------------------------------------------- Personas en casa */

test('la lista multiplica las cantidades por las personas en casa', async () => {
  generateWeeklyPlanData('balanced');
  const amount = item => item.plannedGrams ?? item.qty;
  const single = buildShoppingGroups();
  assert.equal(getShoppingPeople(), 1);
  assert.equal(setShoppingPeople(3), true);
  const triple = buildShoppingGroups();
  for (const [category, items] of Object.entries(single)) {
    items.forEach((item, index) => assert.equal(amount(triple[category][index]), amount(item) * 3, item.name));
  }
  for (const wrong of [0, 11, 1.5, 'x', null]) assert.equal(setShoppingPeople(wrong), false);
  assert.equal(getShoppingPeople(), 3);
  assert.match(buildShoppingListText(), /^LISTA DEL SÚPER SEMANAL - VITTA\nPara 3 personas\n/);
  const file = Buffer.from(await buildVittaShoppingWorkbook(getShoppingSections(), '10/12/2026', 3).arrayBuffer()).toString('utf8');
  assert.ok(file.includes('7 días · 3 personas · 10/12/2026'));
});

/* ------------------------------------------------- Precios del carrito */

test('los precios del carrito de Lider se leen por producto', () => {
  const cart = [
    'Mi carrito (4 productos)',
    'Huevos blancos 12 un', 'Precio regular $3.490', '$3.290',
    'Palta hass malla 1 kg', '$4.990', '$3.817 x kg',
    'Leche descremada 1 L Colun', '$1.190', '$990'
  ].join('\n');
  const items = [
    { key: 'huevo', name: 'Huevo', price: 3000 },
    { key: 'palta', name: 'Palta / Aguacate', price: null },
    { key: 'leche', name: 'Leche descremada', price: 1100 },
    { key: 'quinoa', name: 'Quinoa cocida', price: null }
  ];
  assert.deepEqual(readCartPrices(cart, items).map(({ key, price, previous }) => [key, price, previous]),
    [['huevo', 3290, 3000], ['palta', 4990, null], ['leche', 990, 1100]]);
  assert.deepEqual(readCartPrices('Quinoa cocida 400 g: $2.590.', items).map(match => match.price), [2590]);
  assert.deepEqual(readCartPrices('Quinoa $1.9905', items), []);
});

/* ------------------------------------------------------- Recordatorios */

test('los recordatorios avisan la comida del menú a su hora si aún no se registró', () => {
  generateWeeklyPlanData('balanced');
  const now = new Date(2026, 11, 10, 13, 31);
  setMealTimes((now.getDay() + 6) % 7, { desayuno: '08:00', almuerzo: '13:30', snacks: '17:00', cena: '20:00' });
  const since = new Date(2026, 11, 10, 13, 0);
  assert.deepEqual(dueReminders(since, now), [], 'apagados por defecto');
  setReminder('meals', true);
  const reminders = dueReminders(since, now);
  assert.deepEqual(reminders.map(reminder => reminder.id), ['2026-12-10-almuerzo']);
  assert.match(reminders[0].title, /13:30/);
  assert.match(reminders[0].body, /^En tu menú: .+\.$/);
  assert.deepEqual(dueReminders(new Date(2026, 11, 10, 13, 30), now), [], 'cada aviso sale una sola vez');
  recordDiaryFood('almuerzo', meal(500), '2026-12-10');
  assert.deepEqual(dueReminders(since, now), [], 'ya registrado');
  const evening = [new Date(2026, 11, 10, 19, 55), new Date(2026, 11, 10, 20, 1)];
  getDayLog('2026-12-10').skippedMeals.cena = true;
  assert.deepEqual(dueReminders(...evening), [], 'omitida');
  delete getDayLog('2026-12-10').skippedMeals.cena;
  assert.equal(dueReminders(...evening).length, 1);
  getDayLog('2026-12-10').closed = true;
  assert.deepEqual(dueReminders(...evening), [], 'día cerrado');
});

test('el agua avisa cada 2 horas solo si vas atrasado', () => {
  assert.equal(expectedWaterBy(8), 0);
  assert.equal(expectedWaterBy(14), 750);
  assert.equal(expectedWaterBy(21), WATER_GOAL_ML);
  setReminder('water', true);
  const window = [new Date(2026, 11, 10, 11, 50), new Date(2026, 11, 10, 12, 5)];
  assert.deepEqual(dueReminders(...window).map(reminder => reminder.id), ['2026-12-10-agua-12']);
  getDayLog('2026-12-10').waterMl = expectedWaterBy(12);
  assert.deepEqual(dueReminders(...window), []);
  assert.equal(setReminder('otro', true), false);
  assert.deepEqual(getReminderSettings(), { meals: false, water: true });
});

/* ------------------------------------- Datos compartidos entre navegadores */

test('los datos de otro navegador se combinan con los de esta página', () => {
  const base = JSON.stringify(state);
  getDayLog('2026-12-01').waterMl = 500;
  const remote = JSON.parse(base);
  remote.logsByDate['2026-12-02'] = { ...createEmptyDayLog(), waterMl: 750 };
  remote.profile.age = 41;
  adoptServerState(JSON.stringify(remote), base);
  assert.deepEqual([state.logsByDate['2026-12-01'].waterMl, state.logsByDate['2026-12-02'].waterMl, state.profile.age], [500, 750, 41]);
});

test('la primera vez, donde ambos cambiaron lo mismo gana la copia con más registros', () => {
  const remote = createDefaultState();
  remote.profile.age = 50;
  for (const date of ['2026-11-01', '2026-11-02', '2026-11-03']) remote.logsByDate[date] = { ...createEmptyDayLog(), waterMl: 250 };
  state.profile.age = 30;
  getDayLog('2026-12-01').waterMl = 500;
  adoptServerState(JSON.stringify(remote), null);
  assert.equal(state.profile.age, 50);
  assert.deepEqual(Object.keys(state.logsByDate).sort(), ['2026-11-01', '2026-11-02', '2026-11-03', '2026-12-01']);

  resetState();
  for (const date of ['2026-10-01', '2026-10-02']) getDayLog(date).waterMl = 250;
  state.profile.age = 30;
  const small = createDefaultState();
  small.profile.age = 50;
  adoptServerState(JSON.stringify(small), null);
  assert.equal(state.profile.age, 30);
});

async function until(check) {
  for (let i = 0; i < 400 && !check(); i++) await new Promise(resolve => setTimeout(resolve, 5));
  assert.ok(check(), 'tiempo agotado');
}

test('si otro navegador guardó primero, se combinan ambos cambios y se vuelven a enviar', async t => {
  const server = { revision: 0, state: null };
  t.mock.method(globalThis, 'fetch', async (url, init = {}) => {
    assert.equal(url, '/api/state');
    let body = { revision: server.revision, state: server.state };
    if (init.method === 'POST') {
      const sent = JSON.parse(init.body);
      if (sent.baseRevision !== server.revision) body = { conflict: true, ...body };
      else {
        server.state = sent.state;
        body = { conflict: false, revision: ++server.revision };
      }
    }
    return new Response(JSON.stringify(body), { headers: { 'Content-Type': 'application/json' } });
  });
  const statuses = [];
  setupServerSync({
    persist: () => persistState().snapshot ?? null,
    changed: () => {},
    status: connected => statuses.push(connected)
  });
  getDayLog('2026-12-01').waterMl = 500;
  await pullServerState();
  await until(() => server.revision === 1);

  // Otro navegador guarda el 2 de diciembre; esta página, el 3, basada en la revisión 1.
  server.state = structuredClone(server.state);
  server.state.logsByDate['2026-12-02'] = { ...createEmptyDayLog(), waterMl: 750 };
  server.revision = 2;
  getDayLog('2026-12-03').waterMl = 1000;
  queueServerSave(persistState().snapshot);
  await until(() => server.revision === 3);
  assert.deepEqual(Object.keys(server.state.logsByDate).sort(), ['2026-12-01', '2026-12-02', '2026-12-03']);
  assert.equal(state.logsByDate['2026-12-02'].waterMl, 750, 'esta página también ve lo del otro navegador');
  assert.ok(statuses.length && statuses.every(Boolean));
});
