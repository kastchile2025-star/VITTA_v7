// Menú: the weekly plan (to prepare or ready-made), meal times, the sides of ready dishes, the catalog of
// ready dishes, the recipe dialog and printing.
import { DAYS_OF_WEEK, DEFAULT_BREAKFAST, MEAL_TYPES } from './data.js';
import { READY_MAIN_MEALS, READY_METHODS, READY_SIDE_OPTIONS, READY_SNACKS } from './ready-menu.js';
import { formatDateDisplay } from './dates.js';
import { escapeHtml, joinSpanishList } from './format.js';
import { state } from './state.js';
import { calculateTargets } from './nutrition.js';
import { changeMenuMode, ensureWeeklyPlan, findRecipe, generateWeeklyPlanData, getEditedReadySides, getMealTime, getMenuStyle, getScaledDayMeals, getScheduledMeals, getSideNames, getWeeklyDays, isMealPinned, makeDiaryMeal, normalizeMealTime, placeReadyMeal, replaceExcludedMeals, saveReadySideChoice, setMealTimes, swapMeal, toggleMealPin } from './menu.js';
import { meetsMenuTarget } from './menu-portions.js';
import { applyMenuDay, mealsReplacedByMenu, recordDiaryFood } from './diary.js';
import { getLiderItemLink } from './shopping.js';
import { renderMealMedia } from './meal-media.js';
import { commit, saveState, showToast, switchTab } from './ui.js';
import { renderShoppingList } from './view-shopping.js';

let activeRecipeContext = null;

export function setupMenu() {
  document.getElementById('ready-target-day').innerHTML = DAYS_OF_WEEK.map((day, i) => `<option value="${i}">${day}</option>`).join('');
  // Esc also closes the recipe dialog: its close event forgets the recipe.
  document.getElementById('recipe-modal').addEventListener('close', () => { activeRecipeContext = null; });
}

export function renderMenuTab(targets) {
  document.getElementById('menu-target-kcal').textContent = `${targets.targetKcal} kcal`;
  renderWeeklyMenu();
}

// Menu changes redraw only the menu (and the shopping list when it is open).
function commitMenu() {
  renderWeeklyMenu();
  saveState();
}

// Each mode keeps its own week, which may still have dishes with a food excluded while the other mode was open.
export function setMenuMode(mode) {
  if (!changeMenuMode(mode)) return;
  const replaced = replaceExcludedMeals();
  commitMenu();
  if (replaced) showToast(`${replaced === 1 ? 'Cambió 1 plato' : `Cambiaron ${replaced} platos`} que usaban alimentos que no comes`);
}

export function regenerateWeeklyMenu() { setDietStyle(getMenuStyle()); }

export function setDietStyle(style) {
  generateWeeklyPlanData(style);
  commitMenu();
  showToast('Menú semanal VITTA regenerado');
}

export function setWeeklyView(mode) {
  state.weeklyPlan.viewMode = mode;
  commitMenu();
}

export function selectWeekDay(idx) {
  if (!Number.isInteger(idx) || idx < 0 || idx >= DAYS_OF_WEEK.length) return;
  if (state.weeklyPlan.selectedDay !== idx) closeMealTimesEditor();
  state.weeklyPlan.selectedDay = idx;
  commitMenu();
}

export function toggleMealTimesEditor() {
  const editor = document.getElementById('meal-times-editor');
  if (!editor.classList.contains('hidden')) {
    closeMealTimesEditor();
    return;
  }
  const day = state.weeklyPlan.selectedDay;
  document.getElementById('meal-times-day').textContent = DAYS_OF_WEEK[day].toLowerCase();
  MEAL_TYPES.forEach(({ key }) => {
    const input = editor.elements.namedItem(key);
    input.value = getMealTime(day, key);
    input.setCustomValidity('');
  });
  editor.classList.remove('hidden');
  document.getElementById('meal-times-toggle').setAttribute('aria-expanded', 'true');
  editor.elements.namedItem('desayuno').focus();
}

export function closeMealTimesEditor() {
  document.getElementById('meal-times-editor').classList.add('hidden');
  document.getElementById('meal-times-toggle').setAttribute('aria-expanded', 'false');
}

export function saveMealTimes(form) {
  const day = state.weeklyPlan.selectedDay;
  const times = {};
  for (const { key } of MEAL_TYPES) {
    const input = form.elements.namedItem(key);
    const time = normalizeMealTime(input.value);
    if (!time) {
      input.setCustomValidity('Ingresa una hora entre 00:00 y 23:59.');
      input.reportValidity();
      return;
    }
    times[key] = time;
  }
  setMealTimes(day, times);
  closeMealTimesEditor();
  commitMenu();
  document.getElementById('meal-times-toggle').focus();
  showToast(`Horarios del ${DAYS_OF_WEEK[day].toLowerCase()} guardados`);
}

function renderReadySideFields(selected) {
  document.getElementById('ready-sides-fields').innerHTML = READY_SIDE_OPTIONS.map(side => {
    const current = selected.find(entry => entry.id === side.id);
    return `
      <div class="flex items-start justify-between gap-2 rounded-xl bg-slate-50 p-2.5">
        <label class="flex items-start gap-2 text-xs font-semibold text-slate-800">
          <input name="side" type="checkbox" value="${side.id}" ${current ? 'checked' : ''} data-change="toggleSideGrams" />
          <span>${side.name}<span class="block font-medium text-slate-500">${side.prep}</span></span>
        </label>
        <label class="text-[11px] font-bold text-slate-600">
          Gramos
          <input name="grams-${side.id}" type="number" min="1" step="1" required value="${current?.ingredient.qty ?? side.ingredient.qty}" ${current ? '' : 'disabled'}
            aria-label="Gramos de ${side.name.toLowerCase()}" class="ready-side-grams block px-2 py-1 rounded-lg border border-slate-200 bg-white text-xs" />
        </label>
      </div>`;
  }).join('');
}

export function openReadySideEditor(dayIdx, mealKey) {
  if (state.weeklyPlan.mode !== 'ready' || !['almuerzo', 'cena'].includes(mealKey)) return;
  ensureWeeklyPlan();
  const meal = findRecipe(mealKey, getWeeklyDays()[dayIdx][mealKey]);
  const form = document.getElementById('ready-sides-form');
  form.dataset.day = dayIdx;
  form.dataset.meal = mealKey;
  form.dataset.recipe = meal.id;
  document.getElementById('ready-sides-subtitle').textContent = `${DAYS_OF_WEEK[dayIdx]} · ${meal.name}`;
  renderReadySideFields(getEditedReadySides(meal, dayIdx, mealKey));
  document.getElementById('ready-sides-dialog').showModal();
}

export function restoreSuggestedSides() {
  const { day, meal } = document.getElementById('ready-sides-form').dataset;
  renderReadySideFields(findRecipe(meal, getWeeklyDays()[day][meal]).sides);
}

// The grams of a side can be edited only while the side is selected.
export function toggleSideGrams(checkbox) {
  checkbox.closest('div').querySelector('input[type=number]').disabled = !checkbox.checked;
}

export function saveReadySides(form) {
  const { day, meal, recipe } = form.dataset;
  const data = new FormData(form);
  const sides = Object.fromEntries(data.getAll('side').map(id => [id, Number(data.get(`grams-${id}`))]));
  saveReadySideChoice(day, meal, recipe, sides);
  document.getElementById('ready-sides-dialog').close();
  commitMenu();
  showToast('Minuta y lista de compras actualizadas');
}

export function renderReadyCatalog() {
  const normalize = value => value.normalize('NFD').replace(/\p{Diacritic}/gu, '').toLowerCase().trim();
  const terms = normalize(document.getElementById('ready-search').value).split(/\s+/).filter(Boolean);
  const method = document.getElementById('ready-method').value;
  const vegetarian = getMenuStyle() === 'vegetarian';
  document.getElementById('ready-target-day').value = state.weeklyPlan.selectedDay;
  const results = [...READY_MAIN_MEALS, ...READY_SNACKS].filter(meal => {
    const searchable = normalize([meal.name, ...meal.ingredients.map(item => item.name), ...meal.methods.map(key => READY_METHODS[key])].join(' '));
    return (!vegetarian || meal.tags.includes('vegetarian'))
      && (!method || meal.methods.includes(method))
      && terms.every(term => searchable.includes(term));
  });
  document.getElementById('ready-results').innerHTML = results.map(meal => {
    const choices = READY_SNACKS.includes(meal) ? ['snacks'] : ['almuerzo', 'cena'];
    const sides = getSideNames(meal);
    const liderLink = getLiderItemLink(meal.ingredients[0]);
    return `
      <article class="bg-slate-50 rounded-2xl border border-slate-200 p-4 flex flex-col justify-between gap-3">
        <div>
          <p class="text-[11px] font-bold text-emerald-700">${meal.prep} · ${meal.methods.map(key => READY_METHODS[key]).join(' / ')}</p>
          <h4 class="text-sm font-extrabold text-slate-900 mt-1">${meal.name}</h4>
          ${sides ? `<p class="text-xs text-slate-700 mt-1">Con ${sides}</p>` : ''}
          <p class="text-xs text-slate-600 mt-1">1 porción · ${meal.servingGrams} g · ≈ ${Math.round(meal.kcal)} kcal</p>
        </div>
        <div class="flex flex-wrap items-center gap-2">
          ${choices.map(key => `<button type="button" data-action="useReadyMeal" data-recipe="${meal.id}" data-meal="${key}" class="px-2.5 py-1.5 rounded-xl bg-emerald-50 hover:bg-emerald-100 text-[#065f46] text-xs font-bold">+ ${key === 'snacks' ? 'Colación' : MEAL_TYPES.find(type => type.key === key).label}</button>`).join('')}
          <a href="${escapeHtml(liderLink.url)}" target="_blank" rel="noopener noreferrer" aria-label="${liderLink.label} (${escapeHtml(meal.name)})" class="text-xs font-bold text-[#065f46] underline">${liderLink.label}</a>
        </div>
      </article>`;
  }).join('') || '<p class="text-sm text-slate-600">Sin resultados. Prueba otro nombre o equipo.</p>';
}

export function useReadyMeal(id, mealKey) {
  const meal = placeReadyMeal(id, mealKey);
  if (!meal) return;
  commitMenu();
  showToast(`${meal.name} en el menú del ${DAYS_OF_WEEK[state.weeklyPlan.selectedDay]}`);
}

export function swapSingleMeal(dayIdx, mealKey) {
  const next = swapMeal(dayIdx, mealKey);
  commitMenu();
  showToast(`Plato cambiado a: ${next.name}`);
}

export function setMealPin(dayIdx, mealKey) {
  const pinned = toggleMealPin(dayIdx, mealKey);
  if (pinned === null) return;
  commitMenu();
  document.querySelector(`[data-action="setMealPin"][data-day="${dayIdx}"][data-meal="${mealKey}"]`)?.focus();
  showToast(pinned ? 'Plato fijado para la próxima regeneración' : 'Plato liberado');
}

/* --------------------------------------------------------- Recipe dialog */

export function openRecipeModal(dayIdx, mealKey) {
  const meal = getScaledDayMeals(dayIdx).meals[mealKey];
  renderRecipeModal(meal, mealKey, `${DAYS_OF_WEEK[dayIdx]} · ${getMealTime(dayIdx, mealKey)}`);
}

export function openHabitualBreakfast() {
  renderRecipeModal(DEFAULT_BREAKFAST, 'desayuno', 'Habitual');
}

function renderRecipeModal(meal, mealKey, label) {
  const meta = MEAL_TYPES.find(m => m.key === mealKey);
  const isReady = !!meal.methods;
  const sides = meal.sides || [];
  const hasSides = sides.length > 0;
  activeRecipeContext = { mealKey, meal, date: state.selectedDate };
  document.getElementById('recipe-modal-badge').textContent = `${label} · ${meta.label}`;
  document.getElementById('recipe-modal-title').textContent = meal.name;
  document.getElementById('recipe-modal-prep').textContent = isReady
    ? `${meal.prep} · ${meal.methods.map(method => READY_METHODS[method]).join(' / ')} · ${meal.servingGrams} g`
    : `⏱ ${meal.prep}`;
  document.getElementById('recipe-modal-kcal').textContent = `${isReady || meal.estimated || meal.id === DEFAULT_BREAKFAST.id ? '≈ ' : ''}${Math.round(meal.kcal)} kcal${hasSides ? ' en total' : ''}`;
  document.getElementById('recipe-modal-macros').textContent = `P: ${meal.p}g · C: ${meal.c}g · G: ${meal.f}g`;
  document.getElementById('recipe-add-meal-lbl').textContent = meta.label;
  document.getElementById('recipe-modal-ingredients-label').textContent = hasSides ? 'Producto principal' : isReady ? 'Producto y porción' : 'Ingredientes';
  document.getElementById('recipe-modal-photo-caption').textContent = hasSides ? 'Imagen ilustrativa del producto principal' : 'Imagen ilustrativa';
  renderMealMedia(meal);
  const mainIngredients = hasSides ? meal.ingredients.slice(0, 1) : meal.ingredients;
  document.getElementById('recipe-modal-ingredients').innerHTML = [
    ...mainIngredients.map(i => `<li class="flex justify-between"><span>• ${i.name}</span><strong class="text-slate-900">${i.qty} ${i.unit}</strong></li>`),
    ...(meal.seasonings || []).map(name => `<li class="flex justify-between"><span>• ${name}</span><span>Al gusto</span></li>`)
  ].join('');
  document.getElementById('recipe-modal-sides').classList.toggle('hidden', !hasSides);
  document.getElementById('recipe-modal-sides-list').innerHTML = sides.map(side => {
    const liderLink = getLiderItemLink(side.ingredient);
    return `
      <li>
        <div class="flex justify-between gap-2 font-bold text-slate-900"><span>${side.name}</span><span>${side.ingredient.qty} ${side.ingredient.unit}</span></div>
        <p class="mt-1">${side.prep}</p>
        <a href="${escapeHtml(liderLink.url)}" target="_blank" rel="noopener noreferrer" aria-label="${liderLink.label} (${escapeHtml(side.name)})" class="text-xs font-bold text-[#065f46] underline">${liderLink.label}</a>
      </li>`;
  }).join('');
  document.getElementById('recipe-modal-steps').innerHTML = (meal.steps || []).map(s => `<li>${s}</li>`).join('');
  const modal = document.getElementById('recipe-modal');
  if (!modal.open) modal.showModal();
  modal.querySelector('.vitta-modal-body').scrollTop = 0;
}

// Esc also closes the dialog; its close event (registered at startup) clears activeRecipeContext.
export function closeRecipeModal() {
  document.getElementById('recipe-modal').close();
}

export function addActiveRecipeToDiary() {
  if (!activeRecipeContext) return;
  const { mealKey, meal, date } = activeRecipeContext;
  const item = makeDiaryMeal(meal);
  recordDiaryFood(mealKey, { ...item, quantity: 1, unit: 'porción', estimated: item.estimated ?? true }, date);
  commit();
  closeRecipeModal();
  showToast(`"${meal.name}" añadido al diario`);
}

// Meals already logged by hand are replaced only after confirmation.
export function applySelectedDayToDiary() {
  const idx = state.weeklyPlan.selectedDay || 0;
  const replaced = mealsReplacedByMenu(idx);
  if (replaced.length) {
    const names = joinSpanishList(replaced.map(m => m.label.toLowerCase()));
    const message = `El ${formatDateDisplay(state.selectedDate)} ya registraste ${names}. `
      + `El menú del ${DAYS_OF_WEEK[idx].toLowerCase()} reemplazará lo registrado. ¿Continuar?`;
    if (!window.confirm(message)) return;
  }
  applyMenuDay(idx);
  commit();
  switchTab('dashboard');
  showToast(`Menú del ${DAYS_OF_WEEK[idx]} aplicado al diario`);
}

function renderWeeklyMenu() {
  ensureWeeklyPlan();
  const { mode, selectedDay, viewMode } = state.weeklyPlan;
  const style = getMenuStyle();
  const isReady = mode === 'ready';
  document.querySelectorAll('.menu-mode-btn').forEach(btn => {
    const active = btn.dataset.menuMode === (isReady ? 'ready' : 'prepare');
    btn.setAttribute('aria-pressed', String(active));
    btn.classList.toggle('bg-white', active);
    btn.classList.toggle('text-emerald-700', active);
    btn.classList.toggle('shadow-sm', active);
  });
  document.getElementById('menu-prepare-note').classList.toggle('hidden', isReady);
  document.getElementById('menu-ready-note').classList.toggle('hidden', !isReady);
  document.getElementById('ready-catalog').classList.toggle('hidden', !isReady);
  if (isReady) renderReadyCatalog();
  document.querySelectorAll('.style-btn').forEach(btn => {
    const act = btn.dataset.style === style;
    btn.className = act
      ? 'style-btn px-3 py-1.5 rounded-xl text-xs font-bold bg-emerald-600 text-white shadow-sm transition'
      : 'style-btn px-3 py-1.5 rounded-xl text-xs font-bold bg-slate-100 text-slate-600 hover:bg-slate-200 transition';
  });
  const isDay = viewMode === 'day';
  document.getElementById('view-btn-week').textContent = isReady ? 'Minuta semanal' : 'Semana Completa';
  document.getElementById('view-btn-day').className = isDay ? 'px-3.5 py-1.5 rounded-lg text-xs font-bold bg-white text-[#065f46] shadow-sm' : 'px-3.5 py-1.5 rounded-lg text-xs font-bold text-slate-500';
  document.getElementById('view-btn-week').className = !isDay ? 'px-3.5 py-1.5 rounded-lg text-xs font-bold bg-white text-[#065f46] shadow-sm' : 'px-3.5 py-1.5 rounded-lg text-xs font-bold text-slate-500';
  document.getElementById('weekly-view-day').classList.toggle('hidden', !isDay);
  document.getElementById('weekly-view-week').classList.toggle('hidden', isDay);

  if (isDay) renderDayView(selectedDay);
  else {
    closeMealTimesEditor();
    renderFullWeekView();
  }

  if (document.getElementById('shopping-list-panel').open) renderShoppingList();
}

function renderMenuMacroTargets(menuDay, targets) {
  const macros = [
    ['Proteína', 'p', menuDay.totalP, targets.proteinG],
    ['Carbohidratos', 'c', menuDay.totalC, targets.carbsG],
    ['Grasa', 'f', menuDay.totalF, targets.fatsG]
  ];
  return macros.map(([label, key, total, goal]) => {
    const meets = meetsMenuTarget(total, goal);
    return `
      <li data-menu-macro="${key}" class="flex flex-wrap items-center gap-1.5 text-xs text-slate-700">
        <span>${label} <strong>${total}/${goal} g</strong></span>
        <span class="px-2 py-0.5 rounded-full font-semibold ${meets ? 'bg-emerald-50 text-[#065f46]' : 'bg-amber-50 text-amber-700'}">${meets ? 'Cumple' : 'No cumple'}</span>
      </li>`;
  }).join('');
}

function renderDayView(dayIdx) {
  document.getElementById('day-tabs-bar').innerHTML = DAYS_OF_WEEK.map((d, i) => `
    <button type="button" data-action="selectWeekDay" data-day="${i}" aria-pressed="${i === dayIdx}" class="flex-shrink-0 px-4 py-2 rounded-2xl text-xs font-bold border transition ${
      i === dayIdx ? 'bg-emerald-600 border-emerald-600 text-white shadow-sm' : 'bg-white border-slate-200 text-slate-600 hover:border-emerald-300'
    }">${d}</button>
  `).join('');

  const d = getScaledDayMeals(dayIdx);
  document.getElementById('selected-day-title').textContent = DAYS_OF_WEEK[dayIdx];
  document.getElementById('day-summary-kcal').textContent = `≈ ${d.totalKcal} kcal`;
  document.getElementById('day-summary-macros').innerHTML = renderMenuMacroTargets(d, calculateTargets());

  document.getElementById('day-meals-grid').innerHTML = getScheduledMeals(dayIdx).map(m => {
    const meal = d.meals[m.key];
    const sides = getSideNames(meal);
    const canEditSides = state.weeklyPlan.mode === 'ready' && ['almuerzo', 'cena'].includes(m.key);
    const canChange = state.weeklyPlan.mode !== 'ready' || m.key !== 'desayuno';
    const pinned = isMealPinned(dayIdx, m.key);
    return `
      <div class="bg-white rounded-3xl p-5 shadow-sm border border-slate-200/70 flex flex-col justify-between print-card">
        <div>
          <div class="flex items-center justify-between gap-2 pb-3 mb-3 border-b border-slate-100">
            <div class="flex items-center gap-2">
              <span class="text-xl">${m.icon}</span>
              <div>
                <div class="flex flex-wrap items-center gap-1.5">
                  <span class="text-[11px] font-bold uppercase text-slate-500">${m.label}</span>
                  <time datetime="${m.time}" class="px-2 py-0.5 rounded-full bg-emerald-50 text-[#065f46] text-xs font-extrabold">${m.time}</time>
                </div>
                <span class="text-[11px] text-slate-400">${meal.methods ? meal.methods.map(method => READY_METHODS[method]).join(' / ') : `⏱ ${meal.prep}`}</span>
              </div>
            </div>
            <div class="flex flex-wrap items-center justify-end gap-1.5 no-print">
              <button type="button" data-action="openRecipeModal" data-day="${dayIdx}" data-meal="${m.key}" class="px-2.5 py-1.5 rounded-xl bg-emerald-50 hover:bg-emerald-100 text-[#065f46] text-xs font-bold transition">${meal.methods ? 'Ver producto' : '📖 Ver Receta'}</button>
              ${canChange ? `<button type="button" data-action="swapSingleMeal" data-day="${dayIdx}" data-meal="${m.key}" class="px-2.5 py-1.5 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-600 text-xs font-bold transition" title="Cambiar plato">🔄 Cambiar</button>
              <button type="button" data-action="setMealPin" data-day="${dayIdx}" data-meal="${m.key}" aria-pressed="${pinned}" aria-label="Fijar ${m.label.toLowerCase()} del ${DAYS_OF_WEEK[dayIdx]}" title="Conservar al regenerar el menú" class="px-2.5 py-1.5 rounded-xl text-xs font-bold ${pinned ? 'bg-emerald-50 text-[#065f46]' : 'bg-slate-100 text-slate-700'}">${pinned ? 'Fijado' : 'Fijar'}</button>` : ''}
            </div>
          </div>
          <button type="button" data-action="openRecipeModal" data-day="${dayIdx}" data-meal="${m.key}" class="text-left text-base font-bold text-slate-900 hover:text-emerald-700 leading-snug mb-2.5 transition">${meal.name}</button>
          ${sides ? `<p class="text-sm text-slate-700 mb-2.5"><strong>Acompañamientos</strong> · ${sides}</p>` : ''}
          ${canEditSides ? `<button type="button" data-action="openReadySideEditor" data-day="${dayIdx}" data-meal="${m.key}" class="no-print text-xs font-bold text-[#065f46] underline mb-2.5 block">Editar acompañamientos</button>` : ''}
          <div class="flex flex-wrap items-center gap-2 text-xs font-semibold">
            <span class="px-2.5 py-0.5 rounded-full bg-emerald-50 text-[#065f46] font-bold">≈ ${Math.round(meal.kcal)} kcal</span>
            <span class="text-sky-600">P: ${meal.p}g</span>
            <span class="text-amber-600">C: ${meal.c}g</span>
            <span class="text-rose-600">G: ${meal.f}g</span>
          </div>
        </div>
      </div>
    `;
  }).join('');
}

function renderFullWeekView() {
  let sK = 0, sP = 0, sC = 0, sF = 0;
  const targets = calculateTargets();
  const html = DAYS_OF_WEEK.map((name, idx) => {
    const d = getScaledDayMeals(idx);
    sK += d.totalKcal; sP += d.totalP; sC += d.totalC; sF += d.totalF;
    return `
      <div class="bg-white rounded-3xl p-4 shadow-sm border border-slate-200/70 flex flex-col justify-between print-card">
        <div>
          <div class="flex items-center justify-between pb-2 mb-2 border-b border-slate-100">
            <h4 class="font-extrabold text-slate-900 text-sm">${name}</h4>
            <span class="px-2 py-0.5 rounded-full bg-emerald-50 text-[#065f46] text-[11px] font-bold">≈ ${d.totalKcal} kcal</span>
          </div>
          <div class="space-y-2">
            ${getScheduledMeals(idx).map(m => {
              const meal = d.meals[m.key];
              const sides = getSideNames(meal);
              const canEditSides = state.weeklyPlan.mode === 'ready' && ['almuerzo', 'cena'].includes(m.key);
              return `
                <div>
                  <p class="text-xs font-bold text-slate-500">${m.icon} ${m.label} · <time datetime="${m.time}" class="text-emerald-700">${m.time}</time>${isMealPinned(idx, m.key) ? ' · Fijado' : ''}</p>
                  <button type="button" data-action="openRecipeModal" data-day="${idx}" data-meal="${m.key}" class="text-left text-xs font-semibold text-slate-700 hover:text-emerald-700 leading-snug">${meal.name}</button>
                  ${sides ? `<p class="text-xs text-slate-500">Con ${sides}</p>` : ''}
                  ${canEditSides ? `<button type="button" data-action="openReadySideEditor" data-day="${idx}" data-meal="${m.key}" class="no-print text-[11px] font-semibold text-[#065f46] underline">Editar acompañamientos</button>` : ''}
                </div>
              `;
            }).join('')}
          </div>
        </div>
        <div class="mt-3 pt-2 border-t border-slate-100 space-y-2">
          <ul class="space-y-1.5" aria-label="Metas del ${name}">${renderMenuMacroTargets(d, targets)}</ul>
          <button type="button" data-action="showDayDetail" data-day="${idx}" class="no-print text-xs font-bold text-emerald-600">Detalle →</button>
        </div>
      </div>
    `;
  }).join('');
  document.getElementById('week-avg-kcal').textContent = `${Math.round(sK / 7)} kcal / día`;
  document.getElementById('week-avg-p').textContent = `${Math.round(sP / 7)}g`;
  document.getElementById('week-avg-c').textContent = `${Math.round(sC / 7)}g`;
  document.getElementById('week-avg-f').textContent = `${Math.round(sF / 7)}g`;
  document.getElementById('full-week-grid').innerHTML = html;
}

export function showDayDetail(dayIdx) {
  selectWeekDay(dayIdx);
  setWeeklyView('day');
}

export function printWeeklyPlan() {
  renderFullWeekView();
  renderShoppingList();
  window.print();
}
