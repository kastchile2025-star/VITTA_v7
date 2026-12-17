import assert from 'node:assert/strict';
import test from 'node:test';
import { getProgressSummary, getWeightTrend } from '../assets/js/progress.js';
import { getDayLog, loadState, persistState, resetState, state, STORAGE_KEY } from '../assets/js/state.js';

const food = (id, kcal) => ({ id, name: id, kcal, p: 20, c: 10, f: 2 });

test('guardado combina cambios independientes y conserva ambos alimentos del mismo día', () => {
  resetState();
  let data = null;
  globalThis.localStorage = { getItem: () => data, setItem: (_key, value) => { data = value; } };
  assert.equal(loadState(), '');
  const date = '2026-09-06';
  const remote = structuredClone(state);
  getDayLog(date).meals.almuerzo.push(food('Manzana', 80));
  remote.logsByDate[date] = structuredClone(getDayLog(date));
  remote.logsByDate[date].meals.almuerzo = [food('Pollo', 160)];
  remote.logsByDate[date].waterMl = 250;
  remote.logsByDate[date].waterRecorded = true;
  globalThis.localStorage.setItem(STORAGE_KEY, JSON.stringify(remote));

  assert.equal(persistState().ok, true);
  const day = JSON.parse(data).logsByDate[date];
  assert.equal(day.waterMl, 250);
  assert.deepEqual(day.meals.almuerzo.map(item => item.name).sort(), ['Manzana', 'Pollo']);
});

test('guardar informa un fallo y permite reintentar con los cambios en memoria', () => {
  resetState();
  let data;
  globalThis.localStorage = { getItem: () => data, setItem: () => { throw new Error('Cuota'); } };
  getDayLog('2026-09-06').meals.snacks.push(food('Yogur', 90));
  assert.equal(persistState().ok, false);
  globalThis.localStorage.setItem = (_key, value) => { data = value; };
  assert.equal(persistState().ok, true);
  assert.equal(JSON.parse(data).logsByDate['2026-09-06'].meals.snacks[0].kcal, 90);
});

test('Progreso promedia observaciones de cada métrica y excluye el día en curso hasta su cierre', () => {
  resetState();
  getDayLog('2026-09-03').meals.almuerzo.push(food('Almuerzo', 900));
  getDayLog('2026-09-04').waterMl = 1500;
  getDayLog('2026-09-05').waterRecorded = true;
  const today = '2026-09-06';
  const current = getDayLog(today);
  current.meals.desayuno.push(food('Desayuno', 450));
  current.waterMl = 250;
  const open = getProgressSummary(7, today);
  assert.equal(open.foodDays, 1);
  assert.equal(open.averages.kcal, 900);
  assert.equal(open.waterDays, 2);
  assert.equal(open.waterAverage, 750);
  assert.deepEqual([open.days.at(-1).kcal, open.days.at(-1).inProgress], [450, true]);
  assert.equal(open.days[0].kcal, null);

  current.closed = true;
  const closed = getProgressSummary(7, today);
  assert.equal(closed.foodDays, 2);
  assert.equal(closed.averages.kcal, 675);
  assert.equal(closed.waterDays, 3);
});

test('la proyección usa fechas reales y solo proyecta cuando el peso se mueve hacia la meta', () => {
  const history = [{ date: '2026-09-01', weight: 75 }, { date: '2026-09-04', weight: 74.7 }, { date: '2026-09-11', weight: 74 }];
  const trend = getWeightTrend(history, 73, '2026-09-13');
  assert.ok(Math.abs(trend.weeklyChange + 0.7) < 1e-6);
  assert.equal(trend.estimatedDate, '2026-09-21');
  assert.equal(trend.points.at(-1).average, (75 + 74.7 + 74) / 3);
  assert.equal(getWeightTrend(history, 76, '2026-09-13').estimatedDate, null);
  assert.equal(getWeightTrend(history, 73, '2026-09-05').estimatedDate, null);
});
