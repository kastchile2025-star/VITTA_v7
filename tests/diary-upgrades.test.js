import assert from 'node:assert/strict';
import { beforeEach, test } from 'node:test';
import {
  canRepeatYesterday, DIARY_FOODS, editDiaryFood, getDiaryPortion, getFavoriteDiaryFoods,
  getRecentDiaryFoods, getUpcomingDiaryMeal, normalizeFoodSearch, recordDiaryFood, repeatYesterday,
  setMealSkipped, toggleFavoriteDiaryFood
} from '../assets/js/diary.js';
import { getDayLog, peekDayLog, resetState, state } from '../assets/js/state.js';

const TODAY = '2026-12-10';
const YESTERDAY = '2026-12-09';
const JELLY = { name: 'Jalea regular', quantity: 2, unit: 'unidad', kcal: 78, p: 2.4, c: 16.8, f: 0, estimated: true };

beforeEach(() => {
  resetState();
  state.selectedDate = TODAY;
});

test('pones 2 unidades y puedes corregir su porción y su comida sin cambiar de fecha', () => {
  const original = recordDiaryFood('snacks', JELLY, YESTERDAY);
  const reference = { ...original };
  assert.deepEqual(getDiaryPortion(original), { quantity: 2, unit: 'unidad' });
  assert.equal(editDiaryFood(YESTERDAY, 'snacks', 0, reference, 'cena', { quantity: 3, kcal: 117 }), true);
  assert.deepEqual(peekDayLog(YESTERDAY).meals.snacks, []);
  const moved = peekDayLog(YESTERDAY).meals.cena[0];
  assert.equal(moved.id, original.id);
  assert.equal(moved.estimated, true);
  assert.equal(moved.kcal, 117);
  assert.deepEqual(peekDayLog(TODAY).meals.cena, []);
  assert.equal(editDiaryFood(YESTERDAY, 'snacks', 0, reference, 'cena', { kcal: 300 }), false);
});

test('repetir ayer conserva las comidas ya registradas u omitidas e identifica cada nuevo alimento', () => {
  const yesterdaySnack = recordDiaryFood('snacks', JELLY, YESTERDAY);
  recordDiaryFood('almuerzo', { ...JELLY, name: 'Almuerzo anterior' }, YESTERDAY);
  recordDiaryFood('cena', { ...JELLY, name: 'Cena anterior' }, YESTERDAY);
  const lunch = recordDiaryFood('almuerzo', { ...JELLY, name: 'Almuerzo actual' });
  setMealSkipped('cena', true);
  assert.equal(canRepeatYesterday(), true);
  assert.equal(repeatYesterday(), 1);
  const log = peekDayLog(TODAY);
  assert.deepEqual(log.meals.almuerzo, [lunch]);
  assert.equal(log.skippedMeals.cena, true);
  assert.notEqual(log.meals.snacks[0].id, yesterdaySnack.id);
  assert.equal(log.meals.snacks[0].estimated, true);
  assert.equal(repeatYesterday(), 0);
});

test('favoritos y recientes reutilizan la porción y la búsqueda ignora acentos', () => {
  const item = recordDiaryFood('snacks', JELLY);
  assert.equal(toggleFavoriteDiaryFood(item), true);
  assert.deepEqual(getFavoriteDiaryFoods()[0].item, JELLY);
  assert.deepEqual(getRecentDiaryFoods(), [item]);
  assert.equal(toggleFavoriteDiaryFood(item), false);
  assert.deepEqual(getFavoriteDiaryFoods(), []);
  assert.ok(DIARY_FOODS.some(entry => normalizeFoodSearch(entry.name).includes('pure')));
});

test('próxima comida usa el horario de hoy y omite lo ya registrado o lo cerrado', () => {
  const now = new Date('2026-12-10T10:00:00');
  const next = getUpcomingDiaryMeal(now);
  assert.equal(next.key, 'almuerzo');
  assert.equal(next.dayIdx, 3);
  recordDiaryFood('almuerzo', JELLY);
  assert.equal(getUpcomingDiaryMeal(now).key, 'snacks');
  getDayLog(TODAY).closed = true;
  assert.equal(getUpcomingDiaryMeal(now), null);
  state.selectedDate = YESTERDAY;
  assert.equal(getUpcomingDiaryMeal(now), null);
});
