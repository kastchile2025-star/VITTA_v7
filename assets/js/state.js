// The app state, its storage in localStorage and the migration of older saves. No DOM access.
import { DEFAULT_HABITS, MEAL_TYPES, SHOPPING_CATEGORIES, WATER_GOAL_ML } from './data.js';
import { formatDateISO, getOffsetDateISO } from './dates.js';
import { mergeSavedState } from './state-merge.js';

export const STORAGE_KEY = 'vitta_app_state_v1';

export const LEGACY_KEYS = ['nutriplan_state_v2', 'nutriplan_state_v1', 'nutriplan'];

export const DEFAULT_PROFILE = {
  sex: 'male', age: 38, weight: 74, height: 170,
  activity: 1.375, goal: 'deficit', macroSplit: 'high_protein',
  weightGoal: null,
  customMacros: { p: 30, c: 40, f: 30 },
  excludedFoods: [],
  adjustedTarget: null
};

export function createEmptyDayLog() {
  return {
    meals: { desayuno: [], almuerzo: [], cena: [], snacks: [] },
    skippedMeals: {},
    waterMl: 0,
    waterRecorded: false,
    closed: false,
    habits: {}
  };
}

export function createDefaultState() {
  return {
    profile: { ...DEFAULT_PROFILE },
    habitsCatalog: [...DEFAULT_HABITS],
    selectedDate: formatDateISO(new Date()),
    logsByDate: {},
    foodFavorites: [],
    weightHistory: [],
    weeklyPlan: { mode: 'prepare', style: 'balanced', selectedDay: 0, viewMode: 'day', days: null, readyDays: null, mealTimes: {}, readySideOverrides: {} },
    shopping: { checked: {}, customItems: [], prices: {}, products: {} }
  };
}

// Other modules read and change `state` through this live binding; only this module replaces it.
export let state = createDefaultState();
let lastStoredText = null;
let lastStoredState = structuredClone(state);

// For restoring a previous state, for example when an imported backup cannot be shown.
export function replaceState(next) {
  state = next;
}

// A fresh, unsaved state (used by the tests).
export function resetState() {
  state = createDefaultState();
  lastStoredText = null;
  lastStoredState = structuredClone(state);
}

export function normalizeDayLogMeals(log) {
  if (!log.meals) log.meals = {};
  if (!log.skippedMeals || typeof log.skippedMeals !== 'object' || Array.isArray(log.skippedMeals)) log.skippedMeals = {};
  // Support migration of 'once' from legacy data into 'snacks'
  if (Array.isArray(log.meals.once) && !Array.isArray(log.meals.snacks)) {
    log.meals.snacks = log.meals.once;
  }
  delete log.meals.once;
  MEAL_TYPES.forEach(m => {
    if (!Array.isArray(log.meals[m.key])) log.meals[m.key] = [];
    if (log.meals[m.key].length) delete log.skippedMeals[m.key];
  });
  if (!log.habits) log.habits = {};
  if (typeof log.waterMl !== 'number') log.waterMl = 0;
}

export function seedInitialDemoData() {
  const today = formatDateISO(new Date());
  const demoCalories = [1940, 2120, 2030, 1910, 2180, 2060];
  const demoWaters = [2000, 2250, 2500, 2000, 2500, 2250];
  for (let i = 6; i >= 1; i--) {
    const iso = getOffsetDateISO(-i);
    const kcal = demoCalories[6 - i];
    state.logsByDate[iso] = {
      meals: {
        desayuno: [{ name: 'Avena cremosa con plátano y yogur', grams: 250, kcal: Math.round(kcal * 0.24), p: 25, c: 58, f: 11 }],
        almuerzo: [{ name: 'Pollo a la plancha con arroz integral y ensalada', grams: 400, kcal: Math.round(kcal * 0.36), p: 52, c: 60, f: 18 }],
        cena: [{ name: 'Merluza al horno con verduras', grams: 350, kcal: Math.round(kcal * 0.26), p: 38, c: 36, f: 14 }],
        snacks: [{ name: 'Manzana con almendras', grams: 175, kcal: Math.round(kcal * 0.14), p: 8, c: 28, f: 12 }]
      },
      waterMl: demoWaters[6 - i],
      habits: { protein: true, veggies: true, water: demoWaters[6 - i] >= WATER_GOAL_ML, unprocessed: i % 2 === 0, activity: true }
    };
  }
  state.logsByDate[today] = {
    meals: {
      desayuno: [{ name: 'Huevos revueltos con palta y pan integral', grams: 230, kcal: 455, p: 23, c: 32, f: 25 }],
      almuerzo: [], cena: [], snacks: []
    },
    waterMl: 750,
    habits: { protein: true, veggies: false, water: false, unprocessed: true, activity: false }
  };
  state.weightHistory = [
    { date: getOffsetDateISO(-21), weight: 75.4 },
    { date: getOffsetDateISO(-14), weight: 74.9 },
    { date: getOffsetDateISO(-7), weight: 74.4 },
    { date: today, weight: 74.0 }
  ];
}

export function migrateFromLegacyNutriplan() {
  for (const oldKey of LEGACY_KEYS) {
    try {
      const raw = localStorage.getItem(oldKey);
      if (raw) {
        const parsed = JSON.parse(raw);
        if (parsed && typeof parsed === 'object') {
          if (parsed.profile) state.profile = { ...state.profile, ...parsed.profile };
          if (parsed.logsByDate) {
            Object.keys(parsed.logsByDate).forEach(d => {
              normalizeDayLogMeals(parsed.logsByDate[d]);
            });
            state.logsByDate = parsed.logsByDate;
          }
          if (Array.isArray(parsed.weightHistory)) state.weightHistory = parsed.weightHistory;
          if (parsed.weeklyPlan && Array.isArray(parsed.weeklyPlan.days)) {
            parsed.weeklyPlan.days.forEach(dayObj => {
              if (dayObj.once && !dayObj.snacks) {
                dayObj.snacks = dayObj.once;
                delete dayObj.once;
              }
            });
            state.weeklyPlan = { ...state.weeklyPlan, ...parsed.weeklyPlan };
          }
          if (parsed.shopping) state.shopping = { ...state.shopping, ...parsed.shopping };
          persistState();
          return true;
        }
      }
    } catch (e) {
      console.warn('Migration warning:', e);
    }
  }
  return false;
}

export const CORRUPT_STORAGE_KEY = `${STORAGE_KEY}_corrupto`;

export const CUSTOM_ITEM_NAME_MAX = 120;

export function newItemId() {
  return globalThis.crypto?.randomUUID?.() ?? `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;
}

export function customShoppingKey(id) {
  return `custom__${id}`;
}

// Extra list items keep a permanent id, so deleting one does not move the check mark, price or chosen
// product of the following ones. Older saves used the item's position in the key and are migrated.
export function normalizeCustomShoppingItems() {
  const shopping = state.shopping;
  const stores = [shopping.checked, shopping.prices, shopping.products].filter(store => store && typeof store === 'object');
  const items = Array.isArray(shopping.customItems) ? shopping.customItems : [];
  const seen = new Set();
  shopping.customItems = items.flatMap((item, idx) => {
    const name = typeof item?.name === 'string' ? item.name.trim().slice(0, CUSTOM_ITEM_NAME_MAX) : '';
    if (!name) return [];
    let id = typeof item.id === 'string' && /^[A-Za-z0-9_-]{1,64}$/.test(item.id) && !seen.has(item.id) ? item.id : '';
    if (!id) {
      id = newItemId();
      const legacyKey = `custom__${idx}__${item.name}`;
      for (const store of stores) {
        if (legacyKey in store) {
          store[customShoppingKey(id)] = store[legacyKey];
          delete store[legacyKey];
        }
      }
    }
    seen.add(id);
    return [{ id, name, cat: SHOPPING_CATEGORIES.includes(item.cat) ? item.cat : 'Despensa y Grasas Saludables' }];
  });
}

// Edited sides belong to one ready dish: { mealId, sides: { sideId: grams } }. Older saves stored only
// the sides; they are assigned to the dish shown in that slot, so the visible menu does not change.
export function normalizeReadySideOverrides() {
  const plan = state.weeklyPlan;
  const saved = plan.readySideOverrides;
  const result = {};
  if (saved && typeof saved === 'object' && !Array.isArray(saved)) {
    for (const [day, meals] of Object.entries(saved)) {
      if (!meals || typeof meals !== 'object' || Array.isArray(meals)) continue;
      for (const [mealKey, entry] of Object.entries(meals)) {
        if (!entry || typeof entry !== 'object' || Array.isArray(entry)) continue;
        const legacy = !('sides' in entry);
        const mealId = legacy ? plan.readyDays?.[day]?.[mealKey] : entry.mealId;
        const sides = legacy ? entry : entry.sides;
        if (typeof mealId !== 'string' || !sides || typeof sides !== 'object' || Array.isArray(sides)) continue;
        (result[day] ??= {})[mealKey] = { mealId, sides };
      }
    }
  }
  plan.readySideOverrides = result;
}

// Repairs and migrates a state read from storage or from a backup file.
export function normalizeLoadedState() {
  Object.values(state.logsByDate).forEach(normalizeDayLogMeals);
  state.weightHistory.sort((a, b) => String(a.date).localeCompare(String(b.date)));
  if (!Array.isArray(state.foodFavorites)) state.foodFavorites = [];
  normalizeCustomShoppingItems();
  normalizeReadySideOverrides();
  // The diary always opens on today, so nothing gets logged on a day viewed in an earlier session.
  state.selectedDate = formatDateISO(new Date());
}

function parseStoredState(text) {
  const parsed = JSON.parse(text);
  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) throw new Error('Formato inválido');
  const base = createDefaultState();
  return {
    ...base, ...parsed,
    profile: { ...base.profile, ...(parsed.profile || {}) },
    weeklyPlan: { ...base.weeklyPlan, ...(parsed.weeklyPlan || {}) },
    shopping: { ...base.shopping, ...(parsed.shopping || {}) }
  };
}

// Returns a message for the user when the saved data could not be read.
export function loadState() {
  let saved = null;
  try {
    saved = localStorage.getItem(STORAGE_KEY);
    lastStoredText = saved;
    if (saved) {
      state = parseStoredState(saved);
      if (!Array.isArray(state.habitsCatalog) || state.habitsCatalog.length === 0) {
        state.habitsCatalog = [...DEFAULT_HABITS];
      }
    } else {
      // A new user starts with an empty diary. Example data loads only from Progreso.
      migrateFromLegacyNutriplan();
    }
    normalizeLoadedState();
    lastStoredState = structuredClone(state);
    return '';
  } catch (e) {
    console.error('Error loading VITTA state:', e);
    state = createDefaultState();
    lastStoredState = structuredClone(state);
    if (saved) {
      // Keep the damaged data for recovery before saving the new state.
      try {
        localStorage.setItem(CORRUPT_STORAGE_KEY, saved);
        return 'No se pudieron leer los datos guardados. Se conservó una copia de los datos dañados.';
      } catch {
        return 'No se pudieron leer los datos guardados ni conservar una copia de recuperación.';
      }
    }
    return 'No se pudo leer el almacenamiento del navegador.';
  }
}

export function isEmptyDayLog(log) {
  return MEAL_TYPES.every(({ key }) => !log.meals[key].length)
    && !Object.keys(log.skippedMeals).length
    && !log.waterMl
    && log.waterRecorded !== true
    && log.closed !== true
    && !Object.values(log.habits).some(Boolean);
}

export function adoptSavedChanges(text) {
  if (!text || text === lastStoredText) return false;
  const remote = parseStoredState(text);
  state = mergeSavedState(lastStoredState, state, remote, createEmptyDayLog());
  lastStoredText = text;
  lastStoredState = structuredClone(remote);
  return true;
}

const recordCount = saved => Object.keys(saved.logsByDate || {}).length + (saved.weightHistory?.length || 0);

function parseBase(text) {
  try { return text ? parseStoredState(text) : null; } catch { return null; }
}

// Combines the copy kept by this computer's VITTA server (saved from any browser) with this page's data.
// baseText is the server copy this browser saw last. Without it (the first sync of this browser) both
// copies are combined, and where both changed the same value the copy with more records wins.
export function adoptServerState(remoteText, baseText) {
  const remote = parseStoredState(remoteText);
  const base = parseBase(baseText);
  const selectedDate = state.selectedDate;
  const emptyDay = createEmptyDayLog();
  if (base) state = mergeSavedState(base, state, remote, emptyDay);
  else if (recordCount(remote) >= recordCount(state)) state = mergeSavedState(createDefaultState(), remote, state, emptyDay);
  else state = mergeSavedState(createDefaultState(), state, remote, emptyDay);
  state.selectedDate = selectedDate;
  Object.values(state.logsByDate).forEach(normalizeDayLogMeals);
  state.weightHistory.sort((a, b) => String(a.date).localeCompare(String(b.date)));
}

export function persistState() {
  try {
    const current = localStorage.getItem(STORAGE_KEY);
    const merged = adoptSavedChanges(current);
    // Days that have no observations need no storage.
    for (const [iso, log] of Object.entries(state.logsByDate)) {
      normalizeDayLogMeals(log);
      if (isEmptyDayLog(log)) delete state.logsByDate[iso];
    }
    state.weightHistory.sort((a, b) => String(a.date).localeCompare(String(b.date)));
    const snapshot = JSON.stringify(state);
    if (snapshot !== current) localStorage.setItem(STORAGE_KEY, snapshot);
    lastStoredText = snapshot;
    lastStoredState = JSON.parse(snapshot);
    return { ok: true, merged, snapshot };
  } catch {
    return { ok: false };
  }
}

// For reading: a day that was never logged is not created.
export function peekDayLog(dateISO) {
  const log = state.logsByDate[dateISO];
  if (!log) return createEmptyDayLog();
  normalizeDayLogMeals(log);
  return log;
}

// For changing a day: creates its log if needed.
export function getDayLog(dateISO) {
  if (!state.logsByDate[dateISO]) {
    state.logsByDate[dateISO] = createEmptyDayLog();
  }
  normalizeDayLogMeals(state.logsByDate[dateISO]);
  return state.logsByDate[dateISO];
}
