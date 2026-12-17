// The weekly menu: plan generation, portion scaling, ready-made dishes and their sides.
import { DEFAULT_BREAKFAST, DEFAULT_MEAL_TIMES, MEAL_TYPES, RECIPES, SHOPPING_CATEGORIES } from './data.js';
import { READY_MAIN_MEALS, READY_SIDE_OPTIONS, READY_SNACKS, withReadySides } from './ready-menu.js';
import { state } from './state.js';
import { calculateTargets } from './nutrition.js';
import { fitMenuPortions } from './menu-portions.js';

export function getReadyRecipes(mealKey) {
  if (mealKey === 'desayuno') return [DEFAULT_BREAKFAST];
  return mealKey === 'snacks' ? READY_SNACKS : READY_MAIN_MEALS;
}

export function getMenuRecipes(mealKey) {
  return state.weeklyPlan.mode === 'ready' ? getReadyRecipes(mealKey) : RECIPES[mealKey] || [];
}

export function getMenuStyle() {
  const { mode, style, readyStyle } = state.weeklyPlan;
  return mode === 'ready' ? readyStyle || style : style;
}

export function getWeeklyDays() {
  return state.weeklyPlan.mode === 'ready' ? state.weeklyPlan.readyDays : state.weeklyPlan.days;
}

/* Foods the user does not eat (allergies, dislikes): names of recipe ingredients, saved in the profile. */

export function getExcludedFoods() {
  const foods = state.profile.excludedFoods;
  return Array.isArray(foods) ? foods.filter(name => typeof name === 'string') : [];
}

export function hasExcludedFood(recipe, excluded = getExcludedFoods()) {
  return excluded.length > 0 && (recipe.ingredients || []).some(item => excluded.includes(item.name));
}

// The ingredients the menu can choose from, by shopping category. Breakfast stays the habitual one.
export function getExcludableFoods() {
  const byName = new Map();
  for (const key of ['almuerzo', 'cena', 'snacks']) {
    for (const recipe of RECIPES[key] || []) {
      for (const item of recipe.ingredients) if (!byName.has(item.name)) byName.set(item.name, item.cat);
    }
  }
  return SHOPPING_CATEGORIES.map(cat => ({
    cat, names: [...byName].filter(([, itemCat]) => itemCat === cat).map(([name]) => name).sort((a, b) => a.localeCompare(b, 'es'))
  })).filter(group => group.names.length);
}

// Dishes of the style without excluded foods. If every dish of a meal has one, the menu still has dishes.
export function getRecipesForStyle(mealKey, style) {
  const all = getMenuRecipes(mealKey);
  const allowed = all.filter(recipe => !hasExcludedFood(recipe));
  const pool = allowed.length ? allowed : all;
  const matching = pool.filter(r => r.tags.includes(style));
  return matching.length > 0 ? matching : pool;
}

export function findRecipe(mealKey, id) {
  const pool = getMenuRecipes(mealKey);
  return pool.find(r => r.id === id) || pool[0];
}

export function ensureWeeklyPlan() {
  const plan = state.weeklyPlan;
  const days = getWeeklyDays();
  if (!Array.isArray(days) || days.length !== 7 || !days.every(Boolean)) {
    generateWeeklyPlanData(getMenuStyle());
  } else if (plan.mode !== 'ready' && plan.breakfastPreset !== DEFAULT_BREAKFAST.id) {
    plan.days = plan.days.map(day => ({ ...day, desayuno: DEFAULT_BREAKFAST.id }));
    plan.breakfastPreset = DEFAULT_BREAKFAST.id;
  }
}

const preparedDays = new Map();
let previousTargetKey = '';

function sumDayMeals(meals) {
  const portions = Object.values(meals);
  const sum = key => Math.round(portions.reduce((total, meal) => total + meal[key], 0));
  return { meals, totalKcal: sum('kcal'), totalP: sum('p'), totalC: sum('c'), totalF: sum('f') };
}

function getPreparedDay(recipes, targets) {
  const targetKey = [targets.targetKcal, targets.proteinG, targets.carbsG, targets.fatsG].join('/');
  if (targetKey !== previousTargetKey) {
    preparedDays.clear();
    previousTargetKey = targetKey;
  }
  const recipeKey = [recipes.desayuno, recipes.almuerzo, recipes.cena, recipes.snacks].map(recipe => recipe.id).join('/');
  if (!preparedDays.has(recipeKey)) preparedDays.set(recipeKey, sumDayMeals(fitMenuPortions(recipes, targets)));
  return preparedDays.get(recipeKey);
}

function choosePreparedDay(style, pinned, previous, recipeUses, targets) {
  const pool = key => pinned[key] ? [findRecipe(key, pinned[key])] : getRecipesForStyle(key, style);
  const options = [];
  const breakfast = findRecipe('desayuno', pinned.desayuno);
  const lunches = pool('almuerzo');
  const dinners = pool('cena');
  const snacks = pool('snacks');
  const relativeError = (actual, goal) => ((actual - goal) / Math.max(1, goal)) ** 2;
  for (const lunch of lunches) {
    for (const dinner of dinners) {
      for (const snack of snacks) {
        const recipes = { desayuno: breakfast, almuerzo: lunch, cena: dinner, snacks: snack };
        const day = getPreparedDay(recipes, targets);
        let score = 2.5 * relativeError(day.totalKcal, targets.targetKcal)
          + 2 * relativeError(day.totalP, targets.proteinG)
          + relativeError(day.totalC, targets.carbsG)
          + 1.25 * relativeError(day.totalF, targets.fatsG);
        for (const [key, recipe] of Object.entries(recipes)) {
          if (key === 'desayuno' || pinned[key]) continue;
          score += 0.009 * (recipeUses.get(recipe.id) || 0);
          if (recipe.id === previous[key]) score += 0.030;
        }
        options.push({ recipes, score });
      }
    }
  }
  const best = Math.min(...options.map(option => option.score));
  const similar = options.filter(option => option.score <= best + 0.009);
  const { recipes } = similar[Math.floor(Math.random() * similar.length)];
  for (const recipe of Object.values(recipes)) recipeUses.set(recipe.id, (recipeUses.get(recipe.id) || 0) + 1);
  return Object.fromEntries(Object.entries(recipes).map(([meal, recipe]) => [meal, recipe.id]));
}

export function generateWeeklyPlanData(style) {
  const plan = state.weeklyPlan;
  const isReady = plan.mode === 'ready';
  const days = [];
  const previous = getWeeklyDays();
  const otherMeals = MEAL_TYPES.filter(m => m.key !== 'desayuno');
  const targets = isReady ? null : calculateTargets();
  const recipeUses = new Map();
  const prev = {};
  for (let d = 0; d < 7; d++) {
    const obj = { desayuno: DEFAULT_BREAKFAST.id };
    for (const { key } of isReady ? otherMeals : MEAL_TYPES) {
      const recipeId = previous?.[d]?.[key];
      if (isMealPinned(d, key) && getMenuRecipes(key).some(recipe => recipe.id === recipeId)) obj[key] = recipeId;
    }
    if (!isReady) {
      const day = choosePreparedDay(style, obj, prev, recipeUses, targets);
      days.push(day);
      Object.assign(prev, day);
      continue;
    }
    otherMeals.forEach(m => {
      if (obj[m.key]) {
        prev[m.key] = obj[m.key];
        return;
      }
      const pool = getRecipesForStyle(m.key, style);
      const otherMain = m.key === 'almuerzo' ? obj.cena : m.key === 'cena' ? obj.almuerzo : null;
      const available = otherMain && pool.length > 1 ? pool.filter(r => r.id !== otherMain) : pool;
      const cands = available.length > 1 ? available.filter(r => r.id !== prev[m.key]) : available;
      const pick = cands[Math.floor(Math.random() * cands.length)];
      obj[m.key] = pick.id;
      prev[m.key] = pick.id;
    });
    days.push(obj);
  }
  if (isReady) {
    plan.readyStyle = style;
    plan.readyDays = days;
    // Pinned dishes also retain their edited sides.
    plan.readySideOverrides = Object.fromEntries(Object.entries(plan.readySideOverrides || {}).flatMap(([day, edits]) => {
      const kept = Object.entries(edits ?? {}).filter(([key, edit]) => isMealPinned(day, key) && days[day]?.[key] === edit?.mealId);
      return kept.length ? [[day, Object.fromEntries(kept)]] : [];
    }));
  } else {
    plan.style = style;
    plan.days = days;
    plan.breakfastPreset = DEFAULT_BREAKFAST.id;
  }
}

export function isMealPinned(dayIdx, mealKey) {
  return state.weeklyPlan.pinnedMeals?.[state.weeklyPlan.mode]?.[dayIdx]?.[mealKey] === true;
}

export function toggleMealPin(dayIdx, mealKey) {
  if (!Number.isInteger(dayIdx) || dayIdx < 0 || dayIdx > 6 || (mealKey === 'desayuno' && state.weeklyPlan.mode === 'ready')
    || !MEAL_TYPES.some(meal => meal.key === mealKey)) return null;
  const plan = state.weeklyPlan;
  const pinned = !isMealPinned(dayIdx, mealKey);
  const allPins = plan.pinnedMeals ?? {};
  const modePins = allPins[plan.mode] ?? {};
  const dayPins = { ...modePins[dayIdx] };
  if (pinned) dayPins[mealKey] = true;
  else delete dayPins[mealKey];
  plan.pinnedMeals = { ...allPins, [plan.mode]: { ...modePins, [dayIdx]: dayPins } };
  return pinned;
}

export function normalizeMealTime(value) {
  if (typeof value !== 'string') return '';
  const match = /^(\d{1,2}):?(\d{2})$/.exec(value.trim());
  if (!match || Number(match[1]) > 23 || Number(match[2]) > 59) return '';
  return `${match[1].padStart(2, '0')}:${match[2]}`;
}

export function getMealTime(dayIdx, mealKey) {
  return normalizeMealTime(state.weeklyPlan.mealTimes?.[dayIdx]?.[mealKey]) || DEFAULT_MEAL_TIMES[mealKey];
}

export function getScheduledMeals(dayIdx) {
  return MEAL_TYPES.map(meal => ({ ...meal, time: getMealTime(dayIdx, meal.key) }))
    .sort((a, b) => a.time.localeCompare(b.time));
}

export function getSideNames(meal) {
  return (meal.sides || []).map(side => side.name.toLowerCase()).join(' y ');
}

export function getEditedReadySides(meal, dayIdx, mealKey) {
  const saved = state.weeklyPlan.readySideOverrides?.[dayIdx]?.[mealKey];
  // Sides edited for another dish in this slot do not apply to the current one.
  const selected = saved?.mealId === meal.id ? saved.sides : null;
  if (!selected || typeof selected !== 'object' || Array.isArray(selected)) return meal.sides;
  return READY_SIDE_OPTIONS.flatMap(side => {
    const grams = selected[side.id];
    if (!Number.isSafeInteger(grams) || grams < 1) return [];
    const fraction = grams / side.ingredient.qty;
    return [{
      ...side,
      ingredient: { ...side.ingredient, qty: grams },
      kcal: side.kcal * fraction, p: side.p * fraction, c: side.c * fraction, f: side.f * fraction
    }];
  });
}

// A dish placed in a slot starts with its own suggested sides.
export function forgetReadySides(dayIdx, mealKey) {
  const overrides = state.weeklyPlan.readySideOverrides;
  if (overrides?.[dayIdx]) delete overrides[dayIdx][mealKey];
}

export function getScaledDayMeals(dayIdx) {
  ensureWeeklyPlan();
  const isReady = state.weeklyPlan.mode === 'ready';
  const dayIds = getWeeklyDays()[dayIdx];
  const raw = {};
  MEAL_TYPES.forEach(({ key }) => {
    const recipe = findRecipe(key, dayIds[key]);
    raw[key] = isReady && ['almuerzo', 'cena'].includes(key)
      ? withReadySides(recipe, getEditedReadySides(recipe, dayIdx, key))
      : recipe;
  });
  return isReady ? sumDayMeals(raw) : getPreparedDay(raw, calculateTargets());
}

export function makeDiaryMeal(meal) {
  const { name, kcal, p, c, f } = meal;
  const sideNames = getSideNames(meal);
  return {
    name: sideNames ? `${name} con ${sideNames}` : name, grams: null, kcal, p, c, f,
    ...(meal.estimated ? { estimated: true } : {})
  };
}

// Switching mode keeps each mode's own week.
export function changeMenuMode(mode) {
  if (state.weeklyPlan.mode === mode) return false;
  state.weeklyPlan.mode = mode;
  ensureWeeklyPlan();
  return true;
}

export function setMealTimes(dayIdx, times) {
  state.weeklyPlan.mealTimes = { ...state.weeklyPlan.mealTimes, [dayIdx]: times };
}

// Puts a ready dish from the catalog in the selected day. Returns the dish, or null if it does not fit that meal.
export function placeReadyMeal(id, mealKey) {
  if (state.weeklyPlan.mode !== 'ready') return null;
  const meal = getReadyRecipes(mealKey).find(recipe => recipe.id === id);
  if (!meal) return null;
  ensureWeeklyPlan();
  const day = state.weeklyPlan.selectedDay;
  getWeeklyDays()[day][mealKey] = id;
  forgetReadySides(day, mealKey);
  return meal;
}

// Replaces one meal with another recipe of the same style. Returns the new recipe.
export function swapMeal(dayIdx, mealKey) {
  ensureWeeklyPlan();
  const day = getWeeklyDays()[dayIdx];
  const pool = getRecipesForStyle(mealKey, getMenuStyle());
  const alternatives = pool.filter(recipe => recipe.id !== day[mealKey]);
  const next = alternatives.length ? alternatives[Math.floor(Math.random() * alternatives.length)] : pool[0];
  day[mealKey] = next.id;
  if (state.weeklyPlan.mode === 'ready') forgetReadySides(dayIdx, mealKey);
  return next;
}

// Changes this week's dishes that use a food the user does not eat. Pinned dishes stay. When preparing,
// the rest of the day is kept and the new dish is the one that best fits the day's targets.
// Returns how many dishes changed.
export function replaceExcludedMeals() {
  ensureWeeklyPlan();
  const isReady = state.weeklyPlan.mode === 'ready';
  const style = getMenuStyle();
  const targets = isReady ? null : calculateTargets();
  let changed = 0;
  getWeeklyDays().forEach((day, dayIdx) => {
    const offending = MEAL_TYPES.map(meal => meal.key)
      .filter(key => key !== 'desayuno' && !isMealPinned(dayIdx, key) && hasExcludedFood(findRecipe(key, day[key])));
    if (!offending.length) return;
    let next;
    if (isReady) {
      next = Object.fromEntries(offending.map(key => {
        const pool = getRecipesForStyle(key, style);
        return [key, pool[Math.floor(Math.random() * pool.length)].id];
      }));
    } else {
      const kept = Object.fromEntries(MEAL_TYPES.map(meal => meal.key).filter(key => !offending.includes(key)).map(key => [key, day[key]]));
      next = choosePreparedDay(style, kept, {}, new Map(), targets);
    }
    for (const key of offending) {
      if (next[key] === day[key] || hasExcludedFood(findRecipe(key, next[key]))) continue;
      day[key] = next[key];
      if (isReady) forgetReadySides(dayIdx, key);
      changed++;
    }
  });
  return changed;
}

// sides: { sideId: grams } for the dish recipeId in that slot.
export function saveReadySideChoice(dayIdx, mealKey, recipeId, sides) {
  const overrides = state.weeklyPlan.readySideOverrides || {};
  state.weeklyPlan.readySideOverrides = { ...overrides, [dayIdx]: { ...overrides[dayIdx], [mealKey]: { mealId: recipeId, sides } } };
}
