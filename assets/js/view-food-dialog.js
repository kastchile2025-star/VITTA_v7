// The dialog that logs a food in the diary (from VITTA's food base, favorites, recent foods or typed by
// hand) and edits a food already logged.
import { formatDateDisplay } from './dates.js';
import { escapeHtml } from './format.js';
import { peekDayLog, state } from './state.js';
import { DIARY_FOODS, editDiaryFood, getDiaryPortion, getFavoriteDiaryFoods, getRecentDiaryFoods, isFavoriteDiaryFood, normalizeFoodSearch, recordDiaryFood, toggleFavoriteDiaryFood } from './diary.js';
import { commit, showToast } from './ui.js';
import { diaryUnitNames, formatDiaryPortion } from './view-diary.js';

let foodModalDate = '';
let foodEdit = null;
let selectedDbFood = null;
let selectedDbUnit = 'g';
let diaryShortcuts = [];

function openFoodDialog(mealKey, date, edit = null) {
  foodModalDate = date;
  foodEdit = edit;
  document.getElementById('food-modal-title').textContent = edit ? 'Editar alimento' : 'Registrar alimento';
  document.getElementById('food-modal-date').textContent = formatDateDisplay(date);
  document.getElementById('food-meal-select').value = mealKey;
  document.getElementById('food-mode-switch').classList.toggle('hidden', Boolean(edit));
  document.getElementById('custom-favorite-label').hidden = Boolean(edit);
  document.getElementById('custom-food-submit').textContent = edit ? 'Guardar cambios' : 'Guardar Comida Personalizada';
  document.getElementById('modal-custom-panel').reset();
  if (edit) {
    const { original } = edit;
    const { quantity, unit } = getDiaryPortion(original);
    document.getElementById('custom-name').value = original.name;
    document.getElementById('custom-qty').value = quantity;
    document.getElementById('custom-unit').value = unit;
    document.getElementById('custom-estimated').checked = original.estimated === true;
    for (const key of ['kcal', 'p', 'c', 'f']) document.getElementById(`custom-${key}`).value = original[key];
    resetEditedPortion();
  } else {
    document.getElementById('food-search').value = '';
    clearSelectedFood();
    renderFoodSearch();
  }
  setModalMode(edit ? 'custom' : 'db');
  // A modal <dialog> closes with Esc, keeps the focus inside and hides the page from screen readers.
  const modal = document.getElementById('food-modal');
  if (!modal.open) modal.showModal();
  document.getElementById(edit ? 'custom-qty' : 'food-search').focus();
}

export function openFoodModal(mealKey = 'desayuno') {
  openFoodDialog(mealKey, state.selectedDate);
}

export function openDiaryEntryEditor(mealKey, index) {
  const date = state.selectedDate;
  const original = peekDayLog(date).meals[mealKey][index];
  if (original) openFoodDialog(mealKey, date, { mealKey, index, original: { ...original } });
}

export function closeFoodModal() {
  document.getElementById('food-modal').close();
}

export function setModalMode(mode) {
  const isDb = mode === 'db';
  document.getElementById('modal-db-panel').classList.toggle('hidden', !isDb);
  document.getElementById('modal-custom-panel').classList.toggle('hidden', isDb);
  document.getElementById('mode-db-btn').setAttribute('aria-pressed', String(isDb));
  document.getElementById('mode-custom-btn').setAttribute('aria-pressed', String(!isDb));
  document.getElementById('mode-db-btn').className = isDb ? 'py-1.5 rounded-lg text-xs font-bold bg-white text-[#065f46] shadow-sm' : 'py-1.5 rounded-lg text-xs font-bold text-slate-500';
  document.getElementById('mode-custom-btn').className = !isDb ? 'py-1.5 rounded-lg text-xs font-bold bg-white text-[#065f46] shadow-sm' : 'py-1.5 rounded-lg text-xs font-bold text-slate-500';
}

export function renderFoodSearch() {
  const q = normalizeFoodSearch(document.getElementById('food-search').value);
  const matches = DIARY_FOODS.filter(food => normalizeFoodSearch(food.name).includes(q));
  diaryShortcuts = [];
  const shortcuts = document.getElementById('food-shortcuts');
  const favorites = getFavoriteDiaryFoods().map(entry => entry.item);
  const recent = getRecentDiaryFoods();
  shortcuts.innerHTML = [renderDiaryShortcuts('Favoritos', favorites, q, true), renderDiaryShortcuts('Recientes', recent, q)].join('');
  shortcuts.hidden = diaryShortcuts.length === 0;
  const container = document.getElementById('food-search-results');
  if (matches.length === 0) {
    container.innerHTML = diaryShortcuts.length ? '' : '<p class="text-xs text-slate-600 text-center py-6">Sin resultados en la base. Puedes registrar una comida personalizada.</p>';
    return;
  }
  container.innerHTML = matches.map(f => `
    <button type="button" data-action="selectDbFood" data-food="${f.id}" class="w-full text-left p-3 rounded-2xl border border-slate-100 hover:border-emerald-300 hover:bg-emerald-50/40 flex items-center justify-between gap-2 transition">
      <div>
        <p class="text-xs sm:text-sm font-semibold text-slate-800">${f.name}</p>
        <p class="text-[11px] text-slate-600">${f.unitHint} · ${f.kcal} kcal / 100 ${f.baseUnit || 'g'}</p>
      </div>
      <span class="px-2.5 py-1 rounded-lg bg-slate-100 text-slate-700 text-xs font-bold">+</span>
    </button>
  `).join('');
}

function renderDiaryShortcuts(label, items, query, favorites = false) {
  const matches = items.filter(item => normalizeFoodSearch(item.name).includes(query));
  if (!matches.length) return '';
  const buttons = matches.map(item => {
    const index = diaryShortcuts.push(item) - 1;
    const name = escapeHtml(item.name);
    const remove = favorites ? `<button type="button" data-action="removeDiaryShortcutFavorite" data-index="${index}" aria-label="Quitar de favoritos · ${name}" title="Quitar de favoritos" class="diary-item-action"><span aria-hidden="true">★</span></button>` : '';
    return `<div class="diary-shortcut-row"><button type="button" data-action="addDiaryShortcut" data-index="${index}" class="diary-shortcut" aria-label="Registrar ${name}, ${escapeHtml(formatDiaryPortion(item))}"><strong>${name}</strong><span>${formatDiaryPortion(item)} · ${Math.round(item.kcal)} kcal</span></button>${remove}</div>`;
  }).join('');
  return `<details class="diary-shortcut-group"${query ? ' open' : ''}><summary>${label}</summary><div>${buttons}</div></details>`;
}

export function registerDiaryShortcut(index) {
  const item = diaryShortcuts[index];
  if (!item) return;
  finishFoodEntry(item);
}

export function removeDiaryShortcutFavorite(index) {
  const item = diaryShortcuts[index];
  if (!item || !isFavoriteDiaryFood(item)) return;
  toggleFavoriteDiaryFood(item);
  commit();
  renderFoodSearch();
  document.getElementById('food-search').focus();
}

export function selectDbFood(id) {
  selectedDbFood = DIARY_FOODS.find(f => f.id === id);
  if (!selectedDbFood) return;
  document.getElementById('sel-food-name').textContent = selectedDbFood.name;
  document.getElementById('sel-food-hint').textContent = selectedDbFood.unitHint;
  const base = selectedDbFood.baseUnit || 'g';
  const units = [base, 'porción'];
  if (catalogUnitSize()) units.push('unidad');
  selectedDbUnit = selectedDbFood.unitSize ? 'unidad' : base;
  const select = document.getElementById('sel-food-unit');
  select.replaceChildren(...units.map(unit => new Option(diaryUnitNames[unit], unit)));
  select.value = selectedDbUnit;
  document.getElementById('sel-food-grams').value = selectedDbFood.defaultG / catalogPortionFactor(selectedDbUnit);
  document.getElementById('selected-food-box').classList.remove('hidden');
  updateSelectedFoodPreview();
}

export function applyMultiplier(mult) {
  if (!selectedDbFood) return;
  const quantity = selectedDbFood.defaultG * mult / catalogPortionFactor(selectedDbUnit);
  document.getElementById('sel-food-grams').value = Math.round(quantity * 10) / 10;
  updateSelectedFoodPreview();
}

function catalogUnitSize() {
  return selectedDbFood.unitSize || (selectedDbFood.id === 'huevo' ? 50 : 0);
}

function catalogPortionFactor(unit) {
  if (unit === 'porción') return selectedDbFood.defaultG;
  if (unit === 'unidad') return catalogUnitSize();
  return 1;
}

export function changeDbFoodUnit(select) {
  if (!selectedDbFood) return;
  const amount = document.getElementById('sel-food-grams');
  const baseQuantity = amount.valueAsNumber > 0 ? amount.valueAsNumber * catalogPortionFactor(selectedDbUnit) : selectedDbFood.defaultG;
  selectedDbUnit = select.value;
  const quantity = baseQuantity / catalogPortionFactor(selectedDbUnit);
  amount.value = Math.max(0.1, Math.round(quantity * 10) / 10);
  updateSelectedFoodPreview();
}

export function clearSelectedFood() {
  selectedDbFood = null;
  document.getElementById('selected-food-box').classList.add('hidden');
}

export function updateSelectedFoodPreview() {
  if (!selectedDbFood) return;
  const quantity = document.getElementById('sel-food-grams').valueAsNumber || 0;
  const r = quantity * catalogPortionFactor(selectedDbUnit) / 100;
  document.getElementById('sel-food-kcal').textContent = `≈ ${Math.round(selectedDbFood.kcal * r)} kcal`;
  document.getElementById('sel-food-macros').textContent = `P: ${(selectedDbFood.p * r).toFixed(1)}g · C: ${(selectedDbFood.c * r).toFixed(1)}g · G: ${(selectedDbFood.f * r).toFixed(1)}g`;
}

export function confirmAddDbFood() {
  if (!selectedDbFood) return;
  const amount = document.getElementById('sel-food-grams');
  if (!amount.reportValidity()) return;
  const quantity = amount.valueAsNumber;
  const baseQuantity = quantity * catalogPortionFactor(selectedDbUnit);
  const r = baseQuantity / 100;
  finishFoodEntry({
    name: selectedDbFood.name, quantity, unit: selectedDbUnit, grams: selectedDbFood.baseUnit === 'ml' ? null : baseQuantity,
    foodId: selectedDbFood.id, source: selectedDbFood.source || 'Base de alimentos de VITTA', estimated: true,
    kcal: selectedDbFood.kcal * r, p: selectedDbFood.p * r, c: selectedDbFood.c * r, f: selectedDbFood.f * r
  });
}

const customNutrientKeys = ['kcal', 'p', 'c', 'f'];

function readCustomNutrition() {
  return Object.fromEntries(customNutrientKeys.map(key => [key, document.getElementById(`custom-${key}`).valueAsNumber]));
}

export function scaleEditedFood() {
  if (!foodEdit) return;
  const quantity = document.getElementById('custom-qty').valueAsNumber;
  if (!(quantity > 0) || !foodEdit.baseline) return;
  const ratio = quantity / foodEdit.baseline.quantity;
  for (const [key, value] of Object.entries(foodEdit.baseline.nutrients)) {
    if (Number.isFinite(value)) document.getElementById(`custom-${key}`).value = Math.round(value * ratio * 100) / 100;
  }
}

export function resetEditedPortion() {
  if (!foodEdit) return;
  const quantity = document.getElementById('custom-qty').valueAsNumber;
  if (quantity > 0) foodEdit.baseline = { quantity, nutrients: readCustomNutrition() };
}

export function confirmAddCustomFood() {
  const name = document.getElementById('custom-name').value.trim();
  if (!name) return;
  const quantity = document.getElementById('custom-qty').valueAsNumber;
  const unit = document.getElementById('custom-unit').value;
  const fields = readCustomNutrition();
  const item = { name, quantity, unit, grams: unit === 'g' ? quantity : null, ...fields, source: 'Registro manual', estimated: document.getElementById('custom-estimated').checked };
  finishFoodEntry(item, document.getElementById('custom-favorite').checked);
}

function finishFoodEntry(item, favorite = false) {
  const mealKey = document.getElementById('food-meal-select').value;
  if (foodEdit) {
    const { mealKey: source, index, original } = foodEdit;
    if (!editDiaryFood(foodModalDate, source, index, original, mealKey, item)) {
      closeFoodModal();
      showToast('El registro cambió. Abre el alimento de nuevo.');
      return;
    }
  } else {
    recordDiaryFood(mealKey, item, foodModalDate);
    if (favorite && !isFavoriteDiaryFood(item)) toggleFavoriteDiaryFood(item);
  }
  closeFoodModal();
  commit();
  showToast(foodEdit ? 'Alimento actualizado' : `${item.name} añadido`);
}
