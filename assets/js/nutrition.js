// Calorie and macro targets (Mifflin-St Jeor), daily totals, the VITTA score and habit streaks.
import { MEAL_TYPES, WATER_GOAL_ML } from './data.js';
import { getOffsetDateISO } from './dates.js';
import { peekDayLog, state } from './state.js';

export function calculateTargets(overrideProfile = null) {
  const prof = overrideProfile || state.profile;
  const { sex, age, weight, height, activity, goal, macroSplit, customMacros } = prof;
  const bmr = sex === 'male'
    ? (10 * weight) + (6.25 * height) - (5 * age) + 5
    : (10 * weight) + (6.25 * height) - (5 * age) - 161;
  const tdee = bmr * Number(activity);

  let targetKcal = tdee;
  let goalDesc = 'Mantener peso (Equilibrio)';
  if (goal === 'deficit') {
    targetKcal = Math.max(1200, tdee - 450);
    goalDesc = 'Perder grasa (−450 kcal)';
  } else if (goal === 'surplus') {
    targetKcal = tdee + 300;
    goalDesc = 'Ganar masa muscular (+300 kcal)';
  }
  const formulaKcal = Math.max(1200, Math.round(targetKcal));
  // A target adjusted to the real expenditure (Progreso) applies while the goal stays the same.
  const adjusted = prof.adjustedTarget;
  const adjustedKcal = adjusted && adjusted.goal === goal && Number.isSafeInteger(adjusted.kcal)
    && adjusted.kcal >= 1200 && adjusted.kcal <= 6000 ? adjusted.kcal : null;
  if (adjustedKcal) goalDesc = `${goalDesc.replace(/ \([^)]*\)$/, '')} · ajustada a tu gasto real`;
  targetKcal = adjustedKcal ?? formulaKcal;

  let pPct = 0.25, cPct = 0.45, fPct = 0.30;
  if (macroSplit === 'high_protein') { pPct = 0.35; cPct = 0.40; fPct = 0.25; }
  else if (macroSplit === 'low_carb') { pPct = 0.30; cPct = 0.25; fPct = 0.45; }
  else if (macroSplit === 'custom' && customMacros) {
    pPct = (Number(customMacros.p) || 25) / 100;
    cPct = (Number(customMacros.c) || 45) / 100;
    fPct = (Number(customMacros.f) || 30) / 100;
  }

  const proteinG = Math.round((targetKcal * pPct) / 4);
  const carbsG = Math.round((targetKcal * cPct) / 4);
  const fatsG = Math.round((targetKcal * fPct) / 9);
  return {
    bmr: Math.round(bmr), tdee: Math.round(tdee), targetKcal, formulaKcal, adjusted: adjustedKcal !== null,
    proteinG, carbsG, fatsG, waterGoalMl: WATER_GOAL_ML, goalDesc
  };
}

export function getDayConsumed(dateISO) {
  const log = peekDayLog(dateISO);
  let kcal = 0, p = 0, c = 0, f = 0;
  MEAL_TYPES.forEach(({ key }) => log.meals[key].forEach(item => {
    kcal += item.kcal; p += item.p; c += item.c; f += item.f;
  }));
  return { kcal: Math.round(kcal), p: Math.round(p), c: Math.round(c), f: Math.round(f) };
}

export function calculateDailyScore(dateISO, targets) {
  const log = peekDayLog(dateISO);
  const consumed = getDayConsumed(dateISO);
  // 1) Adherencia calórica (35 pts)
  let calPts = 0;
  if (consumed.kcal > 0) {
    const diffRatio = Math.abs(consumed.kcal - targets.targetKcal) / targets.targetKcal;
    calPts = Math.max(0, Math.round(35 * (1 - Math.min(1, diffRatio * 1.4))));
  }
  // 2) Cumplimiento proteico (20 pts)
  const protRatio = targets.proteinG > 0 ? Math.min(1, consumed.p / targets.proteinG) : 0;
  const protPts = Math.round(protRatio * 20);
  // 3) Hidratación (20 pts)
  const waterPts = Math.min(20, Math.round((log.waterMl / targets.waterGoalMl) * 20));
  // 4) Hábitos cumplidos (25 pts)
  const catalog = state.habitsCatalog;
  const doneHabits = catalog.filter(h => log.habits[h.id]).length;
  const habitPts = catalog.length > 0 ? Math.round((doneHabits / catalog.length) * 25) : 0;
  return Math.min(100, calPts + protPts + waterPts + habitPts);
}

export function calculateStreaks() {
  const catalog = state.habitsCatalog;
  const minDone = Math.max(1, Math.ceil(catalog.length * 0.8));
  let currentStreak = 0;
  for (let i = 0; i < 90; i++) {
    const iso = getOffsetDateISO(-i);
    const log = state.logsByDate[iso];
    if (!log) { if (i === 0) continue; break; }
    const done = catalog.filter(h => log.habits[h.id]).length;
    if (done >= minDone) currentStreak++;
    else if (i > 0) break;
  }

  // Best streak across stored dates
  const sortedDates = Object.keys(state.logsByDate).sort();
  let best = currentStreak, run = 0, prevTime = null;
  sortedDates.forEach(iso => {
    const log = state.logsByDate[iso];
    const done = catalog.filter(h => log.habits[h.id]).length;
    const t = new Date(iso + 'T12:00:00').getTime();
    if (done >= minDone) {
      if (prevTime !== null && Math.round((t - prevTime) / 86400000) === 1) run++;
      else run = 1;
      if (run > best) best = run;
    } else {
      run = 0;
    }
    prevTime = t;
  });
  return { currentStreak, bestStreak: best };
}
