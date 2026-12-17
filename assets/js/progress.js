import { MEAL_TYPES } from './data.js';
import { formatDateISO } from './dates.js';
import { getDayConsumed } from './nutrition.js';
import { peekDayLog, state } from './state.js';

const DAY_MS = 86_400_000;
const dayNumber = iso => Date.parse(`${iso}T00:00:00Z`) / DAY_MS;

export function getProgressSummary(period, today = formatDateISO(new Date())) {
  const last = new Date(`${today}T12:00:00`);
  const days = [];
  const nutrients = { kcal: 0, p: 0, c: 0, f: 0 };
  let foodDays = 0;
  let waterDays = 0;
  let water = 0;
  let habitDays = 0;
  const minHabits = Math.max(1, Math.ceil(state.habitsCatalog.length * 0.8));

  for (let index = 0; index < period; index++) {
    const date = new Date(last);
    date.setDate(date.getDate() + index - period + 1);
    const iso = formatDateISO(date);
    const log = peekDayLog(iso);
    const inProgress = iso === today && log.closed !== true;
    const hasFood = MEAL_TYPES.some(({ key }) => log.meals[key].length > 0)
      || MEAL_TYPES.every(({ key }) => log.skippedMeals[key] === true);
    const consumed = hasFood ? getDayConsumed(iso) : null;
    days.push({ iso, day: date.getDate(), label: date.toLocaleDateString('es-CL', { weekday: 'short' }).replace('.', ''),
      kcal: consumed?.kcal ?? null, inProgress });
    if (inProgress) continue;

    if (consumed) {
      foodDays++;
      for (const key of Object.keys(nutrients)) nutrients[key] += consumed[key];
    }
    if (log.waterRecorded === true || log.waterMl > 0) {
      waterDays++;
      water += log.waterMl;
    }
    if (state.habitsCatalog.filter(habit => log.habits[habit.id]).length >= minHabits) habitDays++;
  }

  const averages = Object.fromEntries(Object.entries(nutrients).map(([key, value]) => [key, foodDays ? value / foodDays : null]));
  return { days, foodDays, waterDays, habitDays, averages, waterAverage: waterDays ? water / waterDays : null };
}

// Kilograms per day of the least-squares line through the points ({ day, weight }).
function weightSlope(points) {
  const meanDay = points.reduce((sum, point) => sum + point.day, 0) / points.length;
  const meanWeight = points.reduce((sum, point) => sum + point.weight, 0) / points.length;
  let covariance = 0;
  let variance = 0;
  points.forEach(point => {
    covariance += (point.day - meanDay) * (point.weight - meanWeight);
    variance += (point.day - meanDay) ** 2;
  });
  return covariance / variance;
}

export const KCAL_PER_KG = 7700;
export const ENERGY_DAYS = 28;
export const ENERGY_MIN_FOOD_DAYS = 14;
export const ENERGY_MIN_SPAN = 14;

// Your real daily expenditure: the average of what you ate on the complete days of the last 4 weeks, plus
// the energy your weight change shows (7,700 kcal per kg lost, minus the same per kg gained). Needs 14 days
// with food and 3 weights spread over at least 2 weeks.
export function estimateRealExpenditure(today = formatDateISO(new Date())) {
  const summary = getProgressSummary(ENERGY_DAYS, today);
  const first = dayNumber(today) - ENERGY_DAYS + 1;
  const weights = state.weightHistory
    .filter(entry => entry.date <= today && dayNumber(entry.date) >= first && Number.isFinite(entry.weight))
    .map(entry => ({ day: dayNumber(entry.date), weight: entry.weight }))
    .sort((a, b) => a.day - b.day);
  const span = weights.length ? weights.at(-1).day - weights[0].day : 0;
  const result = { ready: false, foodDays: summary.foodDays, weights: weights.length, span };
  if (summary.foodDays < ENERGY_MIN_FOOD_DAYS || weights.length < 3 || span < ENERGY_MIN_SPAN) return result;
  const slope = weightSlope(weights);
  const intake = summary.averages.kcal;
  const kcal = Math.round(intake - slope * KCAL_PER_KG);
  // Missing meals or a weight typed wrong give impossible values: better no estimate.
  if (!Number.isFinite(kcal) || kcal < 1000 || kcal > 5000) return { ...result, implausible: true };
  return { ...result, ready: true, kcal, intake: Math.round(intake), weeklyChange: slope * 7 };
}

// The daily target for the profile's goal from a real expenditure, with the same margins as the formula.
export function targetFromExpenditure(kcal, goal) {
  if (goal === 'deficit') return Math.max(1200, Math.round(kcal - 450));
  if (goal === 'surplus') return Math.round(kcal + 300);
  return Math.max(1200, Math.round(kcal));
}

export function getWeightTrend(history, goal, today = formatDateISO(new Date())) {
  const observations = history.filter(entry => entry.date <= today && Number.isFinite(dayNumber(entry.date))
      && Number.isFinite(entry.weight)).sort((a, b) => a.date.localeCompare(b.date));
  const points = observations.map((entry, index) => {
    const average = index >= 2 ? observations.slice(index - 2, index + 1)
      .reduce((sum, measure) => sum + measure.weight, 0) / 3 : null;
    return { ...entry, day: dayNumber(entry.date), average };
  });
  const latest = points.at(-1);
  const none = { points, weeklyChange: null, estimatedDate: null, reached: false };
  if (!latest) return none;
  const recent = points.filter(point => point.day >= latest.day - 42);
  const first = recent[0];
  const hasGoal = Number.isFinite(goal) && goal > 0;
  const reached = hasGoal && (Math.abs(latest.weight - goal) < 0.05
    || (first.weight - goal) * (latest.weight - goal) < 0);
  if (recent.length < 3 || latest.day - first.day < 7) return { ...none, reached };

  const slope = weightSlope(recent);
  const daysToGoal = (goal - latest.weight) / slope;
  const deadline = new Date((latest.day + Math.ceil(daysToGoal)) * DAY_MS);
  const estimatedDate = hasGoal && !reached && Math.abs(slope * 7) >= 0.01 && daysToGoal > 0
    && Number.isFinite(deadline.valueOf()) && deadline.getUTCFullYear() <= 9999 ? deadline.toISOString().slice(0, 10) : null;
  return { points, weeklyChange: slope * 7, estimatedDate, reached };
}
