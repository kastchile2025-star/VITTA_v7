// Diario: the selected day's calories, macros, water, habits and meals.
import { MEAL_TYPES } from './data.js';
import { formatDateDisplay, formatDateISO } from './dates.js';
import { escapeHtml } from './format.js';
import { getDayLog, peekDayLog, state } from './state.js';
import { calculateDailyScore, calculateStreaks, getDayConsumed } from './nutrition.js';
import { makeDiaryMeal } from './menu.js';
import { addHabit, canRepeatYesterday, clearDayMeals, dayHasMeals, deleteHabit, getDiaryPortion, getUpcomingDiaryMeal, GLASS_ML, hasLoggedFood, isFavoriteDiaryFood, recordDiaryFood, removeDiaryItem, repeatYesterday, setMealSkipped, setWaterMl, toggleFavoriteDiaryFood, toggleHabitDone } from './diary.js';
import { bindDateField, commit, renderActiveView, setDateField, showToast } from './ui.js';

let upcomingMealTimer;

export function setupDiary() {
  bindDateField('diary-date-input', setSelectedDate);
}

function setSelectedDate(iso) {
  if (!iso) return;
  state.selectedDate = iso;
  renderActiveView();
}

export function shiftSelectedDate(delta) {
  const d = new Date(state.selectedDate + 'T12:00:00');
  d.setDate(d.getDate() + delta);
  setSelectedDate(formatDateISO(d));
}

export function goToToday() {
  setSelectedDate(formatDateISO(new Date()));
}

export function toggleDiaryDay() {
  if (state.selectedDate > formatDateISO(new Date())) return;
  const log = getDayLog(state.selectedDate);
  log.closed = log.closed !== true;
  commit();
}

function renderDiaryDayStatus(iso, closed) {
  const today = formatDateISO(new Date());
  const status = document.getElementById('diary-day-status');
  status.textContent = closed ? 'Día cerrado' : iso === today ? 'En curso' : '';
  const toggle = document.getElementById('diary-day-toggle');
  toggle.hidden = iso > today;
  toggle.textContent = closed ? 'Reabrir día' : 'Cerrar día';
}

export function renderDashboard(targets) {
  const iso = state.selectedDate;
  const log = peekDayLog(iso);
  renderDiaryDayStatus(iso, log.closed === true);
  const consumed = getDayConsumed(iso);
  const score = calculateDailyScore(iso, targets);

  setDateField('diary-date-input', iso);
  const dObj = new Date(iso + 'T12:00:00');
  const pretty = dObj.toLocaleDateString('es-CL', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' });
  document.getElementById('selected-date-pretty').textContent = pretty.charAt(0).toLocaleUpperCase('es-CL') + pretty.slice(1);
  document.getElementById('apply-target-date-label').textContent = iso === formatDateISO(new Date()) ? 'Hoy' : formatDateDisplay(iso);

  // Ring
  const pct = Math.min(100, Math.round((consumed.kcal / targets.targetKcal) * 100)) || 0;
  const remaining = targets.targetKcal - consumed.kcal;
  const circ = 2 * Math.PI * 76;
  const ring = document.getElementById('cal-ring');
  ring.style.strokeDashoffset = circ - (pct / 100) * circ;
  ring.style.stroke = remaining < 0 ? '#f43f5e' : '#10b981';

  document.getElementById('cal-status-label').textContent = remaining < 0 ? 'Excedidas' : 'Restantes';
  document.getElementById('cal-remaining').textContent = Math.abs(remaining);
  document.getElementById('cal-percent').textContent = `${pct}%`;
  document.getElementById('cal-consumed').textContent = consumed.kcal;
  document.getElementById('cal-target').textContent = targets.targetKcal;
  document.getElementById('dashboard-goal-text').textContent = targets.goalDesc;
  document.getElementById('daily-score-val').textContent = score;

  // Macros (grams + %)
  const pPct = targets.proteinG > 0 ? Math.min(100, Math.round((consumed.p / targets.proteinG) * 100)) : 0;
  const cPct = targets.carbsG > 0 ? Math.min(100, Math.round((consumed.c / targets.carbsG) * 100)) : 0;
  const fPct = targets.fatsG > 0 ? Math.min(100, Math.round((consumed.f / targets.fatsG) * 100)) : 0;

  document.getElementById('macro-p-val').textContent = consumed.p;
  document.getElementById('macro-p-target').textContent = targets.proteinG;
  document.getElementById('macro-p-pct').textContent = pPct;
  document.getElementById('macro-p-bar').style.width = `${pPct}%`;

  document.getElementById('macro-c-val').textContent = consumed.c;
  document.getElementById('macro-c-target').textContent = targets.carbsG;
  document.getElementById('macro-c-pct').textContent = cPct;
  document.getElementById('macro-c-bar').style.width = `${cPct}%`;

  document.getElementById('macro-f-val').textContent = consumed.f;
  document.getElementById('macro-f-target').textContent = targets.fatsG;
  document.getElementById('macro-f-pct').textContent = fPct;
  document.getElementById('macro-f-bar').style.width = `${fPct}%`;

  // Hydration
  const totalGlasses = Math.ceil(targets.waterGoalMl / GLASS_ML);
  const filledGlasses = Math.floor(log.waterMl / GLASS_ML);
  document.getElementById('water-goal-liters').textContent = `${targets.waterGoalMl / 1000} L`;
  document.getElementById('water-goal-glasses').textContent = totalGlasses;
  document.getElementById('water-goal-ml').textContent = targets.waterGoalMl;
  document.getElementById('water-current-ml').textContent = log.waterMl;
  document.getElementById('water-bar').style.width = `${Math.min(100, (log.waterMl / targets.waterGoalMl) * 100)}%`;

  const glassesEl = document.getElementById('water-glasses');
  glassesEl.innerHTML = '';
  for (let i = 1; i <= totalGlasses; i++) {
    const filled = i <= filledGlasses;
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.dataset.action = 'setWaterGlasses';
    btn.dataset.glasses = i;
    btn.setAttribute('aria-label', `${i} ${i === 1 ? 'vaso' : 'vasos'} de agua`);
    btn.setAttribute('aria-pressed', String(filled));
    btn.className = `h-11 rounded-2xl border flex items-center justify-center transition ${
      filled ? 'bg-cyan-50 border-cyan-300 text-cyan-600' : 'bg-slate-50 border-slate-200 text-slate-300 hover:border-cyan-200'
    }`;
    btn.innerHTML = `<svg class="w-5 h-5" fill="${filled ? 'currentColor' : 'none'}" stroke="currentColor" stroke-width="1.8" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" d="M12 3.25C12 3.25 6 10.1 6 14.5a6 6 0 1012 0c0-4.4-6-11.25-6-11.25z"/></svg>`;
    glassesEl.appendChild(btn);
  }

  // Habits
  const habitsEl = document.getElementById('habits-list');
  habitsEl.innerHTML = '';
  let doneCount = 0;
  state.habitsCatalog.forEach(h => {
    const checked = !!log.habits[h.id];
    if (checked) doneCount++;
    const row = document.createElement('div');
    row.className = `w-full p-2.5 rounded-2xl border flex items-center justify-between gap-2 transition ${
      checked ? 'bg-emerald-50/70 border-emerald-200 text-emerald-900' : 'bg-slate-50/70 border-slate-100 text-slate-700'
    }`;
    const habitId = escapeHtml(h.id);
    row.innerHTML = `
      <button type="button" data-action="toggleHabit" data-habit="${habitId}" class="flex-1 text-left flex items-center gap-3" aria-pressed="${checked}">
        <span class="w-5 h-5 rounded-md flex items-center justify-center flex-shrink-0 border ${checked ? 'bg-emerald-500 border-emerald-500 text-white' : 'bg-white border-slate-300'}">${checked ? '✓' : ''}</span>
        <span class="text-xs sm:text-sm font-medium ${checked ? 'line-through text-emerald-700/80' : ''}">${escapeHtml(h.text)}</span>
      </button>
      ${h.custom ? `<button type="button" data-action="deleteCustomHabit" data-habit="${habitId}" class="text-slate-400 hover:text-rose-500 text-xs px-1.5" aria-label="Eliminar el hábito ${escapeHtml(h.text)}">✕</button>` : ''}
    `;
    habitsEl.appendChild(row);
  });
  document.getElementById('habits-counter').textContent = `${doneCount} / ${state.habitsCatalog.length}`;
  const { currentStreak } = calculateStreaks();
  document.getElementById('habits-streak-badge').textContent = `🔥 ${currentStreak} días`;

  // Meals Container (Desayuno, Almuerzo, Cena, Snacks)
  document.getElementById('repeat-yesterday').disabled = !canRepeatYesterday();
  renderUpcomingMeal();
  const mealsEl = document.getElementById('meals-container');
  mealsEl.innerHTML = '';
  MEAL_TYPES.forEach(m => {
    const items = log.meals[m.key] || [];
    const skipped = log.skippedMeals[m.key] === true;
    const subKcal = Math.round(items.reduce((a, i) => a + i.kcal, 0));
    const subP = Math.round(items.reduce((a, i) => a + i.p, 0));
    const subC = Math.round(items.reduce((a, i) => a + i.c, 0));
    const subF = Math.round(items.reduce((a, i) => a + i.f, 0));

    const card = document.createElement('div');
    card.className = 'diary-meal-card bg-white rounded-3xl p-5 shadow-sm border border-slate-200/70';
    card.innerHTML = `
      <div class="diary-meal-header flex items-center justify-between gap-2 pb-2.5 border-b border-slate-100">
        <div class="diary-meal-title flex items-center gap-2.5">
          <span class="text-xl" aria-hidden="true">${m.icon}</span>
          <div>
            <h4 class="text-sm font-extrabold text-slate-900">${m.label}</h4>
            <p class="text-[11px] text-slate-600 font-medium">${subKcal} kcal <span class="diary-meal-macros">· P:${subP}g · C:${subC}g · G:${subF}g</span></p>
          </div>
        </div>
        <div class="diary-meal-actions">
          <button type="button" data-action="toggleSkippedMeal" data-meal="${m.key}" aria-label="${skipped ? `Desmarcar ${m.label} como omitida` : `No comí · ${m.label}`}" aria-pressed="${skipped}" title="${skipped ? 'Desmarcar como omitida' : 'No comí'}" class="diary-icon-action"><span aria-hidden="true">${skipped ? '↶' : '⊘'}</span><span class="diary-action-text">${skipped ? 'Desmarcar' : 'No comí'}</span></button>
          ${m.key === 'desayuno' ? `<button type="button" data-action="openHabitualBreakfast" aria-label="Café habitual" title="Café habitual" class="diary-icon-action"><span aria-hidden="true">☕</span><span class="diary-action-text">Café habitual</span></button>` : ''}
          <button type="button" data-action="openFoodModal" data-meal="${m.key}" aria-label="Añadir alimento · ${m.label}" title="Añadir alimento" class="diary-icon-action diary-icon-add"><span aria-hidden="true">+</span><span class="diary-action-text">Añadir</span></button>
        </div>
      </div>
      ${items.length === 0
        ? skipped
          ? '<p class="text-xs text-slate-600 font-semibold pt-3">Comida omitida.</p>'
          : '<p class="text-xs text-slate-600 pt-3">Sin alimentos registrados.</p>'
        : `<div class="divide-y divide-slate-100 mt-2">` + items.map((item, idx) => `
            <div class="diary-food-row py-2.5">
              <div>
                <p class="text-xs sm:text-sm font-semibold text-slate-800">${escapeHtml(item.name)}</p>
                <p class="text-[11px] text-slate-600">${formatDiaryPortion(item)} · P:${Math.round(item.p)}g · C:${Math.round(item.c)}g · G:${Math.round(item.f)}g</p>
              </div>
              <span class="diary-food-kcal text-xs sm:text-sm font-bold text-slate-700"${item.estimated ? ' title="Valor estimado"' : ''}>${item.estimated ? '≈ ' : ''}${Math.round(item.kcal)} kcal</span>
              <div class="diary-food-actions">
                <button type="button" data-action="toggleDiaryFavorite" data-meal="${m.key}" data-index="${idx}" aria-label="Favorito · ${escapeHtml(item.name)}" aria-pressed="${isFavoriteDiaryFood(item)}" title="Favorito" class="diary-item-action"><span aria-hidden="true">${isFavoriteDiaryFood(item) ? '★' : '☆'}</span></button>
                <button type="button" data-action="editDiaryEntry" data-meal="${m.key}" data-index="${idx}" aria-label="Editar ${escapeHtml(item.name)}" title="Editar" class="diary-item-action"><span aria-hidden="true">✎</span></button>
                <button type="button" data-action="removeMealItem" data-meal="${m.key}" data-index="${idx}" aria-label="Quitar ${escapeHtml(item.name)}" title="Quitar" class="diary-item-action diary-item-remove"><span aria-hidden="true">✕</span></button>
              </div>
            </div>`).join('') + `</div>`
      }
    `;
    mealsEl.appendChild(card);
  });
}

export function adjustWater(delta) {
  setWaterMl(peekDayLog(state.selectedDate).waterMl + delta);
  commit();
}

export function setWaterGlasses(glasses) {
  setWaterMl(glasses * GLASS_ML);
  commit();
}

export function toggleHabit(id) {
  toggleHabitDone(id);
  commit();
}

export function addCustomHabit() {
  const input = document.getElementById('new-habit-input');
  const text = input.value.trim();
  if (!text) return;
  addHabit(text);
  input.value = '';
  commit();
  showToast('Hábito añadido a VITTA');
}

export function deleteCustomHabit(id) {
  deleteHabit(id);
  commit();
  showToast('Hábito eliminado');
}

export function removeMealItem(mealKey, index) {
  removeDiaryItem(mealKey, index);
  commit();
  showToast('Alimento eliminado');
}

export function toggleSkippedMeal(mealKey) {
  const wasSkipped = peekDayLog(state.selectedDate).skippedMeals[mealKey] === true;
  if (!wasSkipped && hasLoggedFood(mealKey)
    && !window.confirm('¿Quieres quitar los alimentos registrados de esta comida y marcar «No comí»?')) return;
  setMealSkipped(mealKey, !wasSkipped);
  commit();
  showToast(wasSkipped ? 'Comida desmarcada' : 'Comida marcada como omitida');
}

export function clearSelectedDayMeals() {
  if (!dayHasMeals()) {
    showToast('No hay comidas registradas este día');
    return;
  }
  if (!window.confirm(`¿Borrar todas las comidas registradas el ${formatDateDisplay(state.selectedDate)}? El agua y los hábitos se mantienen.`)) return;
  clearDayMeals();
  commit();
  showToast('Comidas del día limpiadas');
}

const diaryQuantityFormat = new Intl.NumberFormat('es-CL', { maximumFractionDigits: 2 });
export const diaryUnitNames = { g: 'g', ml: 'ml', unidad: 'unidades', porción: 'porciones' };

export function formatDiaryPortion(item) {
  const { quantity, unit } = getDiaryPortion(item);
  const label = quantity === 1 ? unit : diaryUnitNames[unit];
  return `${diaryQuantityFormat.format(quantity)} ${label}`;
}

function renderUpcomingMeal() {
  clearTimeout(upcomingMealTimer);
  const now = new Date();
  const next = getUpcomingDiaryMeal(now);
  const panel = document.getElementById('diary-upcoming');
  panel.hidden = !next;
  if (next) {
    document.getElementById('diary-upcoming-name').textContent = `${next.time} · ${next.meal.name}`;
    const action = document.getElementById('diary-upcoming-register');
    action.dataset.date = next.date;
    action.dataset.meal = next.key;
    action.dataset.recipe = next.meal.id;
  }
  if (state.selectedDate === formatDateISO(now)) {
    upcomingMealTimer = setTimeout(() => {
      if (!document.getElementById('tab-dashboard').classList.contains('hidden')) renderUpcomingMeal();
    }, (60 - now.getSeconds()) * 1000 - now.getMilliseconds());
  }
}

export function registerUpcomingMeal(button) {
  const next = getUpcomingDiaryMeal();
  if (!next || next.date !== button.dataset.date || next.key !== button.dataset.meal || next.meal.id !== button.dataset.recipe) {
    renderUpcomingMeal();
    showToast('La próxima comida cambió. Revisa el diario.');
    return;
  }
  recordDiaryFood(next.key, { ...makeDiaryMeal(next.meal), quantity: 1, unit: 'porción', estimated: true }, next.date);
  commit();
  showToast(`${next.meal.name} añadido al diario`);
}

export function repeatPreviousDayFoods() {
  const count = repeatYesterday();
  if (!count) return;
  commit();
  showToast(count === 1 ? 'Se agregó 1 alimento del día anterior' : `Se agregaron ${count} alimentos del día anterior`);
}

export function toggleFavoriteFromDiary(mealKey, index) {
  const item = peekDayLog(state.selectedDate).meals[mealKey][index];
  if (!item) return;
  const added = toggleFavoriteDiaryFood(item);
  commit();
  document.querySelector(`[data-action="toggleDiaryFavorite"][data-meal="${mealKey}"][data-index="${index}"]`)?.focus();
  showToast(added ? 'Guardado en favoritos' : 'Quitado de favoritos');
}
