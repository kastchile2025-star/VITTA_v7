// Changes to the food diary, the weight history and backups. They act on the selected date and never
// touch the page: the views ask for confirmation, save and redraw.
import { FOOD_DB, MEAL_TYPES } from './data.js';
import { formatDateISO } from './dates.js';
import { createEmptyDayLog, getDayLog, newItemId, normalizeLoadedState, peekDayLog, replaceState, seedInitialDemoData, state } from './state.js';
import { calculateTargets } from './nutrition.js';
import { getScaledDayMeals, getScheduledMeals, makeDiaryMeal } from './menu.js';

export const GLASS_ML = 250;

export const DIARY_FOODS = [
  ...FOOD_DB,
  { id: 'pure_papas', name: 'Puré de papas con leche y mantequilla', defaultG: 200, unitHint: '1 porción ≈ 200 g', kcal: 113, p: 1.9, c: 16.8, f: 4.2, source: 'USDA FoodData Central 168555' },
  { id: 'jalea_regular', name: 'Jalea regular', defaultG: 100, unitHint: '1 unidad ≈ 100 ml', baseUnit: 'ml', unitSize: 100, kcal: 39, p: 1.2, c: 8.4, f: 0, source: 'Jalea Caricia, referencia por 100 ml' }
];

export function normalizeFoodSearch(text) {
  return text.normalize('NFD').replace(/\p{Diacritic}/gu, '').toLocaleLowerCase('es-CL').trim();
}

function newDiaryEntry(item) {
  return { ...item, id: newItemId(), recordedAt: new Date().toISOString() };
}

export function recordDiaryFood(mealKey, item, date = state.selectedDate) {
  const log = getDayLog(date);
  delete log.skippedMeals[mealKey];
  const entry = newDiaryEntry(item);
  log.meals[mealKey].push(entry);
  return entry;
}

export function editDiaryFood(date, sourceMeal, index, original, targetMeal, updates) {
  const log = getDayLog(date);
  const items = log.meals[sourceMeal];
  const position = original.id ? items.findIndex(item => item.id === original.id) : index;
  const entry = items[position];
  if (!entry || JSON.stringify(entry) !== JSON.stringify(original)) return false;

  const edited = { ...entry, ...updates, id: entry.id || newItemId() };
  if (sourceMeal === targetMeal) {
    items[position] = edited;
  } else {
    items.splice(position, 1);
    delete log.skippedMeals[targetMeal];
    log.meals[targetMeal].push(edited);
  }
  return true;
}

export function getDiaryPortion(item) {
  if (Number.isFinite(item.quantity) && item.quantity > 0 && ['g', 'ml', 'unidad', 'porción'].includes(item.unit)) {
    return { quantity: item.quantity, unit: item.unit };
  }
  return Number.isFinite(item.grams) && item.grams > 0
    ? { quantity: item.grams, unit: 'g' }
    : { quantity: 1, unit: 'porción' };
}

function foodIdentity(item) {
  return item.foodId || normalizeFoodSearch(String(item.name ?? ''));
}

export function getFavoriteDiaryFoods() {
  return Array.isArray(state.foodFavorites) ? state.foodFavorites.filter(entry => entry?.id && typeof entry.item?.name === 'string') : [];
}

export function isFavoriteDiaryFood(item) {
  return getFavoriteDiaryFoods().some(entry => foodIdentity(entry.item) === foodIdentity(item));
}

export function toggleFavoriteDiaryFood(item) {
  const favorites = getFavoriteDiaryFoods();
  const identity = foodIdentity(item);
  if (favorites.some(entry => foodIdentity(entry.item) === identity)) {
    state.foodFavorites = favorites.filter(entry => foodIdentity(entry.item) !== identity);
    return false;
  }
  const { id, recordedAt, ...portion } = item;
  state.foodFavorites = [{ id: newItemId(), item: portion }, ...favorites];
  return true;
}

export function getRecentDiaryFoods(limit = 6) {
  const recent = [];
  const known = new Set();
  for (const date of Object.keys(state.logsByDate).sort().reverse()) {
    const logs = Object.values(peekDayLog(date).meals).flat().filter(item => typeof item?.name === 'string').reverse();
    logs.sort((a, b) => String(b.recordedAt ?? '').localeCompare(String(a.recordedAt ?? '')));
    for (const item of logs) {
      const identity = foodIdentity(item);
      if (known.has(identity)) continue;
      recent.push(item);
      known.add(identity);
      if (recent.length === limit) return recent;
    }
  }
  return recent;
}

function repeatableMeals(date) {
  const yesterday = new Date(`${date}T12:00:00`);
  yesterday.setDate(yesterday.getDate() - 1);
  const previous = peekDayLog(formatDateISO(yesterday));
  const current = peekDayLog(date);
  return MEAL_TYPES.filter(({ key }) => previous.meals[key].length && !current.meals[key].length && !current.skippedMeals[key])
    .map(({ key }) => [key, previous.meals[key]]);
}

export function canRepeatYesterday() {
  return repeatableMeals(state.selectedDate).length > 0;
}

export function repeatYesterday() {
  let count = 0;
  for (const [key, foods] of repeatableMeals(state.selectedDate)) {
    for (const food of foods) recordDiaryFood(key, food);
    count += foods.length;
  }
  return count;
}

export function getUpcomingDiaryMeal(now = new Date()) {
  const today = formatDateISO(now);
  if (state.selectedDate !== today) return null;
  const todayLog = peekDayLog(today);
  if (todayLog.closed) return null;
  const dayIdx = (now.getDay() + 6) % 7;
  const currentTime = `${String(now.getHours()).padStart(2, '0')}:${String(now.getMinutes()).padStart(2, '0')}`;
  const next = getScheduledMeals(dayIdx).find(({ time, key }) => time >= currentTime && !todayLog.meals[key].length && !todayLog.skippedMeals[key]);
  if (!next) return null;
  return { ...next, dayIdx, date: today, meal: getScaledDayMeals(dayIdx).meals[next.key] };
}

export function removeDiaryItem(mealKey, index) {
  getDayLog(state.selectedDate).meals[mealKey].splice(index, 1);
}

export function hasLoggedFood(mealKey) {
  return peekDayLog(state.selectedDate).meals[mealKey].length > 0;
}

// Marking a meal as skipped removes the foods logged for it.
export function setMealSkipped(mealKey, skipped) {
  const log = getDayLog(state.selectedDate);
  if (skipped) {
    log.meals[mealKey] = [];
    log.skippedMeals[mealKey] = true;
  } else {
    delete log.skippedMeals[mealKey];
  }
}

// The water habit follows the daily goal.
export function setWaterMl(ml) {
  const log = getDayLog(state.selectedDate);
  log.waterMl = Math.max(0, ml);
  log.waterRecorded = true;
  log.habits.water = log.waterMl >= calculateTargets().waterGoalMl;
}

export function toggleHabitDone(id) {
  const log = getDayLog(state.selectedDate);
  log.habits[id] = !log.habits[id];
}

export function addHabit(text) {
  const habit = { id: `hab_${Date.now()}`, text, custom: true };
  state.habitsCatalog.push(habit);
  return habit;
}

export function deleteHabit(id) {
  state.habitsCatalog = state.habitsCatalog.filter(habit => habit.id !== id);
}

export function dayHasMeals() {
  const log = peekDayLog(state.selectedDate);
  return MEAL_TYPES.some(({ key }) => log.meals[key].length || log.skippedMeals[key]);
}

// Water and habits stay.
export function clearDayMeals() {
  const { meals, skippedMeals } = createEmptyDayLog();
  Object.assign(getDayLog(state.selectedDate), { meals, skippedMeals });
}

// Meals logged by hand that applying a menu day would replace. The same menu applied twice is not a change.
export function mealsReplacedByMenu(dayIdx) {
  const { meals } = getScaledDayMeals(dayIdx);
  const log = peekDayLog(state.selectedDate);
  return MEAL_TYPES.filter(({ key }) => {
    const items = log.meals[key];
    if (log.skippedMeals[key] === true || !items.length) return false;
    const planned = makeDiaryMeal(meals[key]);
    return !(items.length === 1 && items[0].name === planned.name && Math.round(items[0].kcal) === Math.round(planned.kcal));
  });
}

// Meals marked as skipped stay skipped.
export function applyMenuDay(dayIdx) {
  const { meals } = getScaledDayMeals(dayIdx);
  const log = getDayLog(state.selectedDate);
  MEAL_TYPES.forEach(({ key }) => {
    if (log.skippedMeals[key] !== true) {
      const candidate = makeDiaryMeal(meals[key]);
      const [existing] = log.meals[key];
      if (log.meals[key].length === 1 && existing.name === candidate.name && Math.round(existing.kcal) === Math.round(candidate.kcal)) return;
      log.meals[key] = [newDiaryEntry({ ...candidate, quantity: 1, unit: 'porción', estimated: true })];
    }
  });
}

export function getLatestWeight(entries) {
  return entries.reduce((latest, entry) => (!latest || entry.date > latest.date ? entry : latest), null);
}

// One weigh-in per date. The profile follows the latest one.
export function saveWeight(date, weight) {
  const existing = state.weightHistory.find(entry => entry.date === date);
  if (existing) existing.weight = weight;
  else state.weightHistory.push({ date, weight });
  state.weightHistory.sort((a, b) => a.date.localeCompare(b.date));
  state.profile.weight = getLatestWeight(state.weightHistory).weight;
}

// index is the entry's position in state.weightHistory. A profile weight typed by hand stays when an older
// entry is deleted; deleting the latest one moves the profile to the new latest weigh-in.
export function deleteWeight(index) {
  const entry = state.weightHistory[index];
  if (!entry) return false;
  const wasLatest = entry === getLatestWeight(state.weightHistory);
  state.weightHistory.splice(index, 1);
  const latest = getLatestWeight(state.weightHistory);
  if (wasLatest && latest) state.profile.weight = latest.weight;
  return true;
}

// Profile, habits, menu and shopping list stay.
export function clearHistory() {
  state.logsByDate = {};
  state.weightHistory = [];
  state.selectedDate = formatDateISO(new Date());
}

export function loadDemoHistory() {
  state.logsByDate = {};
  state.weightHistory = [];
  seedInitialDemoData();
}

// Replaces the state with a backup merged over the current one. Throws, leaving the state unchanged, when
// the file is not a VITTA backup. The menu of ready dishes starts again because older backups lack it.
export function importBackupData(parsed) {
  if (!parsed?.profile || typeof parsed.profile !== 'object' || Array.isArray(parsed.profile)) {
    throw new Error('Perfil inválido');
  }
  const previous = state;
  // A deep copy, so repairing the imported data never changes the state that is restored on failure.
  const next = structuredClone({
    ...previous, foodFavorites: [], ...parsed,
    profile: { ...previous.profile, ...parsed.profile },
    weeklyPlan: { ...previous.weeklyPlan, mode: 'prepare', readyDays: null, readyStyle: undefined, mealTimes: {}, readySideOverrides: {}, pinnedMeals: {}, ...parsed.weeklyPlan },
    shopping: { ...previous.shopping, ...parsed.shopping }
  });
  replaceState(next);
  try {
    if (!next.logsByDate || Array.isArray(next.logsByDate) || typeof next.logsByDate !== 'object'
      || !Array.isArray(next.weightHistory) || !Array.isArray(next.habitsCatalog)
      || !Array.isArray(next.shopping.customItems) || !next.shopping.checked
      || !Number.isInteger(next.weeklyPlan.selectedDay) || next.weeklyPlan.selectedDay < 0 || next.weeklyPlan.selectedDay > 6
      || !Number.isFinite(calculateTargets().targetKcal)) {
      throw new Error('Datos inválidos');
    }
    normalizeLoadedState();
  } catch (error) {
    replaceState(previous);
    throw error;
  }
}
