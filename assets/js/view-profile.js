// Perfil: body data, goal and macros with a live preview, the foods you don't eat, and reminders.
import { escapeHtml } from './format.js';
import { DEFAULT_PROFILE, state } from './state.js';
import { calculateTargets } from './nutrition.js';
import { getExcludableFoods, getExcludedFoods, replaceExcludedMeals } from './menu.js';
import { GLASS_ML } from './diary.js';
import { dueReminders, getReminderSettings, setReminder } from './reminders.js';
import { commit, saveState, showToast, switchTab } from './ui.js';

export function toggleCustomMacrosBox() {
  const split = document.getElementById('input-macro-split').value;
  document.getElementById('custom-macros-box').classList.toggle('hidden', split !== 'custom');
  const descriptions = {
    standard: '25 % proteína · 45 % carbohidratos · 30 % grasas',
    high_protein: '35 % proteína · 40 % carbohidratos · 25 % grasas',
    low_carb: '30 % proteína · 25 % carbohidratos · 45 % grasas',
    custom: ''
  };
  document.getElementById('macro-split-description').textContent = descriptions[split] || '';
  previewProfileCalculations();
}

function getDraftProfileFromForm() {
  const sexRadio = document.querySelector('input[name="sex"]:checked');
  const goal = document.getElementById('input-goal').value;
  const adjusted = state.profile.adjustedTarget;
  return {
    sex: sexRadio ? sexRadio.value : DEFAULT_PROFILE.sex,
    age: Number(document.getElementById('input-age').value) || DEFAULT_PROFILE.age,
    weight: Number(document.getElementById('input-weight').value) || DEFAULT_PROFILE.weight,
    height: Number(document.getElementById('input-height').value) || DEFAULT_PROFILE.height,
    activity: Number(document.getElementById('input-activity').value) || DEFAULT_PROFILE.activity,
    goal,
    macroSplit: document.getElementById('input-macro-split').value,
    customMacros: {
      p: Number(document.getElementById('custom-p-pct').value) || 25,
      c: Number(document.getElementById('custom-c-pct').value) || 45,
      f: Number(document.getElementById('custom-f-pct').value) || 30
    },
    excludedFoods: readExcludedFoods(),
    // A target adjusted to the real expenditure (Progreso) belongs to the goal it was made for.
    adjustedTarget: adjusted?.goal === goal ? adjusted : null
  };
}

function updateResultsBox(targets) {
  document.getElementById('res-bmr').textContent = targets.bmr;
  document.getElementById('res-tdee').textContent = targets.tdee;
  document.getElementById('res-target').textContent = targets.targetKcal;
  document.getElementById('res-goal-desc').textContent = targets.goalDesc;
  document.getElementById('res-protein').textContent = `${targets.proteinG} g`;
  document.getElementById('res-carbs').textContent = `${targets.carbsG} g`;
  document.getElementById('res-fats').textContent = `${targets.fatsG} g`;
  document.getElementById('res-water').textContent = `${targets.waterGoalMl / 1000} L (${Math.ceil(targets.waterGoalMl / GLASS_ML)} vasos)`;
}

export function previewProfileCalculations() {
  const draft = getDraftProfileFromForm();
  if (draft.macroSplit === 'custom') {
    const sum = draft.customMacros.p + draft.customMacros.c + draft.customMacros.f;
    const badge = document.getElementById('custom-macro-sum-badge');
    badge.textContent = `Total: ${sum}%`;
    badge.className = sum === 100 ? 'text-xs font-extrabold text-emerald-600' : 'text-xs font-extrabold text-rose-600';
  }
  showExcludedCount(draft.excludedFoods.length);
  updateResultsBox(calculateTargets(draft));
}

export function renderProfileForm(targets) {
  const { sex, age, weight, height, activity, goal, macroSplit, customMacros } = state.profile;
  // Compared one by one: a value from an imported file never becomes part of a CSS selector.
  document.querySelectorAll('input[name="sex"]').forEach(radio => { radio.checked = radio.value === sex; });
  document.getElementById('input-age').value = age;
  document.getElementById('input-weight').value = weight;
  document.getElementById('input-height').value = height;
  document.getElementById('input-activity').value = activity;
  document.getElementById('input-goal').value = goal;
  document.getElementById('input-macro-split').value = macroSplit || 'standard';
  if (customMacros) {
    document.getElementById('custom-p-pct').value = customMacros.p;
    document.getElementById('custom-c-pct').value = customMacros.c;
    document.getElementById('custom-f-pct').value = customMacros.f;
  }
  renderExcludedFoods();
  toggleCustomMacrosBox();
  updateResultsBox(targets);
  renderReminderStatus();
}

export function saveProfile() {
  const draft = getDraftProfileFromForm();
  if (draft.macroSplit === 'custom') {
    const sum = draft.customMacros.p + draft.customMacros.c + draft.customMacros.f;
    if (sum !== 100) {
      showToast('Los porcentajes personalizados deben sumar 100%');
      return;
    }
  }
  const excludedBefore = getExcludedFoods();
  state.profile = { ...state.profile, ...draft };
  // Only a newly excluded food changes the menu: dishes placed by hand since then stay.
  const replaced = draft.excludedFoods.some(name => !excludedBefore.includes(name)) ? replaceExcludedMeals() : 0;
  commit();
  showToast(replaced
    ? `Metas guardadas. ${replaced === 1 ? 'Cambió 1 plato' : `Cambiaron ${replaced} platos`} del menú que usaban alimentos que no comes.`
    : 'Metas VITTA actualizadas en toda la app');
}

/* ------------------------------------------------- Foods you don't eat */

function renderExcludedFoods() {
  const excluded = new Set(getExcludedFoods());
  document.getElementById('excluded-foods-options').innerHTML = getExcludableFoods().map(({ cat, names }) => `
    <fieldset>
      <legend>${escapeHtml(cat)}</legend>
      ${names.map(name => `<label><input type="checkbox" name="excluded-food" value="${escapeHtml(name)}"${excluded.has(name) ? ' checked' : ''} /> ${escapeHtml(name)}</label>`).join('')}
    </fieldset>`).join('');
}

function readExcludedFoods() {
  return [...document.querySelectorAll('#excluded-foods-options input:checked')].map(input => input.value);
}

function showExcludedCount(count) {
  document.getElementById('excluded-foods-summary').textContent = count
    ? `Alimentos que no comes · ${count} ${count === 1 ? 'marcado' : 'marcados'}`
    : 'Alimentos que no comes';
}

/* ------------------------------------------------------------- Reminders */

// A reminder can arrive up to 15 minutes late, for example when the computer wakes up. Older ones are
// skipped, so a long sleep does not end in a burst of notices.
const REMINDER_DELAY_MS = 15 * 60_000;
let reminderCheck = new Date();

export function startReminders() {
  renderReminderStatus();
  setInterval(checkReminders, 30_000);
}

function checkReminders() {
  const now = new Date();
  const since = new Date(Math.max(reminderCheck.getTime(), now.getTime() - REMINDER_DELAY_MS));
  reminderCheck = now;
  dueReminders(since, now).forEach(showReminder);
}

function showReminder({ id, title, body }) {
  if ('Notification' in window && Notification.permission === 'granted') {
    try {
      // Several open tabs show the same reminder once: a notification replaces the one with its tag.
      const notice = new Notification(`VITTA · ${title}`, { body, tag: id });
      notice.addEventListener('click', () => {
        window.focus();
        switchTab('dashboard');
        notice.close();
      });
      return;
    } catch {
      // Some browsers show notifications only from a service worker: the notice stays in the page.
    }
  }
  showToast(`${title}: ${body}`);
}

export async function toggleReminder(input) {
  if (!setReminder(input.dataset.reminder, input.checked)) return;
  saveState();
  renderReminderStatus();
  if (input.checked && 'Notification' in window && Notification.permission === 'default') {
    try {
      await Notification.requestPermission();
    } catch {
      // Without an answer the notices stay in the page.
    }
  }
  renderReminderStatus();
}

function renderReminderStatus() {
  const settings = getReminderSettings();
  document.getElementById('reminder-meals').checked = settings.meals;
  document.getElementById('reminder-water').checked = settings.water;
  const permission = 'Notification' in window ? Notification.permission : 'unsupported';
  document.getElementById('reminders-status').textContent = !settings.meals && !settings.water ? 'Sin recordatorios activos.'
    : permission === 'granted' ? 'Los avisos llegan como notificaciones del navegador, aunque estés en otra ventana.'
    : permission === 'denied' ? 'El navegador bloqueó las notificaciones de VITTA: los avisos aparecen dentro de la página. Puedes permitirlas en la configuración del sitio.'
    : permission === 'default' ? 'Los avisos aparecen dentro de la página. Permite las notificaciones para recibirlos aunque estés en otra ventana.'
    : 'Este navegador no muestra notificaciones: los avisos aparecen dentro de la página.';
}
