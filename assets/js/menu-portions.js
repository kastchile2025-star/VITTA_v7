import { DEFAULT_BREAKFAST, FOOD_DB } from './data.js';

const foodByName = new Map(FOOD_DB.map(food => [food.name, food]));
const foodById = new Map(FOOD_DB.map(food => [food.id, food]));
const aliases = new Map([
  ['Atún al agua (lata)', 'atun'],
  ['Frutillas', 'frutillas'],
  ['Granola sin azúcar', 'granola'],
  ['Huevos', 'huevo'],
  ['Plátano', 'platano'],
  ['Ricotta', 'ricotta']
]);

// Raw and cooked weights have different concentrations. Use raw composition for ingredients
// weighed before preparation, and the food catalog for the rest.
const rawFoods = new Map([
  // USDA FoodData Central, SR Legacy.
  ['Pechuga de pollo', { kcal: 120, p: 22.5, c: 0, f: 2.62 }],
  ['Salmón fresco', { kcal: 208, p: 20.42, c: 0, f: 13.42 }],
  ['Papa', { kcal: 77, p: 2.05, c: 17.5, f: 0.09 }],
  ['Camote / Batata', { kcal: 86, p: 1.57, c: 20.12, f: 0.05 }],
  ['Brócoli', { kcal: 34, p: 2.82, c: 6.64, f: 0.37 }],
  // NOAA Fisheries, White Hake. Pontificia Universidad Católica de Chile, tabla de posta negra.
  ['Merluza / Pescado blanco', { kcal: 90, p: 18.31, c: 0, f: 1.31 }],
  ['Carne vacuno magra', { kcal: 105.9, p: 22.3, c: 0, f: 1.85 }],
  // Label of Lider's 300 g dry soy protein, SKU 00780963720092.
  ['Soya texturizada (seca)', { kcal: 277, p: 49, c: 14, f: 3 }]
]);

const nutrientKeys = ['kcal', 'p', 'c', 'f'];
export const MENU_TARGET_TOLERANCE = 0.10;
const fats = new Set(['Palta / Aguacate', 'Aceite de oliva extra virgen', 'Almendras naturales', 'Semillas de chía']);
const legumes = new Set(['Lentejas cocidas', 'Garbanzos cocidos']);
const vegetables = new Set(['Ensalada verde mixta', 'Tomate fresco', 'Espinaca fresca', 'Brócoli', 'Zanahoria', 'Pepino fresco']);

export function getIngredientNutrition({ name, unit, qty }) {
  const food = rawFoods.get(name) ?? foodByName.get(name) ?? foodById.get(aliases.get(name));
  if (!food) return null;
  let grams = qty;
  if (unit === 'u') {
    if (name !== 'Huevos') return null;
    grams = qty * 50; // Edible portion of a large egg.
  } else if (unit === 'ml' && name === 'Aceite de oliva extra virgen') {
    grams = qty * 0.915; // FAO/INFOODS density in g/ml.
  }
  return Object.fromEntries(nutrientKeys.map(key => [key, food[key] * grams / 100]));
}

// The bounds keep every ingredient present and servings within a practical range for its group.
function getPortionRange({ name, qty, cat, unit }) {
  if (unit === 'u') return { min: 1, max: Math.min(5, Math.max(qty, Math.floor(qty * 2.15))), step: 1 };
  if (fats.has(name)) return { min: qty * 0.20, max: qty * 1.65, step: unit === 'ml' ? 1 : 5 };
  if (legumes.has(name)) return { min: qty * 0.65, max: qty * 1.65, step: 5 };
  if (name === 'Soya texturizada (seca)') return { min: qty * 0.65, max: 115, step: 5 };
  if (cat === 'Proteínas y Lácteos') return { min: qty * 0.65, max: qty * 2.15, step: 5 };
  if (vegetables.has(name)) return { min: qty * 0.75, max: qty * 1.50, step: 5 };
  return { min: qty * 0.55, max: qty * 2.20, step: 5 };
}

export function fitMenuPortions(recipes, targets) {
  const limits = [targets.targetKcal, targets.proteinG, targets.carbsG, targets.fatsG];
  // Compare proportional errors, since daily calories and grams have different magnitudes.
  const weights = [3, 1.8, 1, 1.25].map((weight, index) => Math.sqrt(weight) / Math.max(1, limits[index]));
  const remaining = limits.map((limit, index) => limit * weights[index]);
  const adjustable = new Map();
  for (const [meal, recipe] of Object.entries(recipes)) {
    const nutrients = recipe.ingredients.map(ingredient => getIngredientNutrition({ ...ingredient, qty: 1 }));
    if (recipe.id === DEFAULT_BREAKFAST.id || nutrients.some(value => value === null)) {
      // Fixed breakfast, or a recipe with an ingredient absent from the nutrition catalog.
      nutrientKeys.forEach((key, index) => { remaining[index] -= recipe[key] * weights[index]; });
      continue;
    }
    const portions = recipe.ingredients.map((ingredient, ingredientIndex) => {
      const { min, max, step } = getPortionRange(ingredient);
      const lower = Math.ceil(min / step) * step;
      const upper = Math.max(lower, Math.floor(max / step) * step);
      const effects = nutrientKeys.map((key, index) => nutrients[ingredientIndex][key] * weights[index]);
      const regularization = 0.004 / ingredient.qty ** 2;
      effects.forEach((effect, index) => { remaining[index] -= effect * ingredient.qty; });
      const squaredEffects = effects.reduce((sum, effect) => sum + effect ** 2, 0);
      return { ingredient, lower, upper, step, effects, regularization, squaredEffects, quantity: ingredient.qty };
    });
    adjustable.set(meal, portions);
  }

  // Exact best rounded quantity for each ingredient given the current rest of the day.
  // Iterate until no quantity moves, with a hard limit for more difficult combinations.
  const portions = [...adjustable.values()].flat();
  for (let pass = 0; pass < 45; pass++) {
    let changed = false;
    for (const portion of portions) {
      const { ingredient, lower, upper, step, effects, regularization, squaredEffects, quantity } = portion;
      const nutrientGain = effects.reduce((sum, effect, index) => sum + effect * remaining[index], 0);
      const offset = (nutrientGain + regularization * (ingredient.qty - quantity)) / (squaredEffects + regularization);
      const next = Math.min(upper, Math.max(lower, Math.round((quantity + offset) / step) * step));
      if (next === quantity) continue;
      changed = true;
      effects.forEach((effect, index) => { remaining[index] -= effect * (next - quantity); });
      portion.quantity = next;
    }
    if (!changed) break;
  }

  const adjusted = { ...recipes };
  for (const [meal, amounts] of adjustable) {
    const ingredients = amounts.map(({ ingredient, quantity }) => ({ ...ingredient, qty: quantity }));
    const nutrients = ingredients.map(getIngredientNutrition);
    const totals = Object.fromEntries(nutrientKeys.map(key => [key,
      Math.round(nutrients.reduce((sum, values) => sum + values[key], 0) * 10) / 10]));
    adjusted[meal] = { ...recipes[meal], ...totals, ingredients, estimated: true };
  }
  return adjusted;
}

export function meetsMenuTarget(value, target) {
  return Math.abs(value - target) <= target * MENU_TARGET_TOLERANCE;
}
