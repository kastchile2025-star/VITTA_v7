// What every view shares: the open tab, saving (in this browser, its daily copy and the computer's copy),
// changes made in other tabs and browsers, notices, date fields and downloads. Each tab's view lives in its
// own module (view-*.js) and registers here with setViews(); this module imports none of them.
import { formatDateDisplay, formatDateISO, parseDateDisplay } from './dates.js';
import { adoptSavedChanges, persistState, state, STORAGE_KEY } from './state.js';
import { keepDailyBackup } from './daily-backups.js';
import { calculateTargets } from './nutrition.js';
import { queueServerSave } from './server-sync.js';

/* ----------------------------------------------------------- Date fields */

export function setDateField(id, iso) {
  const input = document.getElementById(id);
  input.value = formatDateDisplay(iso);
  input.setCustomValidity('');
  input.parentElement.querySelector('input[type="date"]').value = iso;
}

export function readDateField(input) {
  const iso = parseDateDisplay(input.value);
  input.setCustomValidity(iso ? '' : 'Ingresa una fecha válida en formato DD/MM/AAAA.');
  return iso;
}

export function bindDateField(id, onChange) {
  const input = document.getElementById(id);
  const picker = input.parentElement.querySelector('input[type="date"]');
  const button = input.parentElement.querySelector('button');
  const applyDate = iso => {
    setDateField(id, iso);
    onChange?.(iso);
  };
  const commitDate = () => {
    const iso = readDateField(input);
    if (iso) applyDate(iso);
    else input.reportValidity();
  };

  input.addEventListener('input', () => input.setCustomValidity(''));
  input.addEventListener('change', commitDate);
  if (onChange) {
    input.addEventListener('keydown', event => {
      if (event.key !== 'Enter') return;
      event.preventDefault();
      commitDate();
    });
  }
  picker.addEventListener('change', () => {
    if (picker.value) applyDate(picker.value);
  });
  button.hidden = typeof picker.showPicker !== 'function';
  button.addEventListener('click', () => picker.showPicker());
}

/* --------------------------------------------------------- Tabs and views */

// Tab id → { render(targets), refresh() }. refresh, when a view has one, reloads what is kept outside the
// state (the daily copies): when its tab opens and after each new copy.
const views = {};
let activeTab = 'dashboard';

export function setViews(entries) {
  Object.assign(views, entries);
}

export function getActiveTab() {
  return activeTab;
}

export function switchTab(tabId) {
  activeTab = tabId;
  document.querySelectorAll('.tab-section').forEach(s => s.classList.add('hidden'));
  const active = document.getElementById(`tab-${tabId}`);
  if (active) active.classList.remove('hidden');

  document.querySelectorAll('.nav-btn').forEach(btn => {
    const isAct = btn.dataset.tab === tabId;
    btn.className = isAct
      ? 'nav-btn px-3.5 py-1.5 rounded-xl text-xs lg:text-sm font-bold bg-white text-[#065f46] shadow-sm transition-all'
      : 'nav-btn px-3.5 py-1.5 rounded-xl text-xs lg:text-sm font-semibold text-slate-500 hover:text-slate-800 transition-all';
  });
  document.querySelectorAll('.mobile-nav-btn').forEach(btn => {
    const isAct = btn.dataset.tab === tabId;
    btn.className = isAct
      ? 'mobile-nav-btn flex flex-col items-center py-1.5 rounded-xl text-[10px] font-extrabold text-[#065f46] bg-emerald-50 transition'
      : 'mobile-nav-btn flex flex-col items-center py-1.5 rounded-xl text-[10px] font-semibold text-slate-400 transition';
  });

  renderActiveView();
  views[tabId]?.refresh?.();
  window.scrollTo({ top: 0, behavior: 'smooth' });
}

export function renderActiveView() {
  const targets = calculateTargets();
  document.getElementById('header-goal-badge').textContent = `${targets.targetKcal} kcal`;
  views[activeTab]?.render(targets);
}

/* ---------------------------------------------------------------- Saving */

let saveQueued = false;
let lastBackup = '';
let pendingExternalRender = false;

export function commit() {
  renderActiveView();
  saveState();
}

function showSaveError(message = '') {
  const notices = [['save-notice', 'save-notice-text'], ['shopping-save-notice', 'shopping-save-notice-text']];
  for (const [id, textId] of notices) {
    document.getElementById(textId).textContent = message;
    document.getElementById(id).hidden = !message;
  }
}

export function saveState() {
  if (saveQueued) return;
  saveQueued = true;
  const save = async () => {
    saveQueued = false;
    const result = persistState();
    // The computer's copy is kept even when this browser's storage fails.
    queueServerSave(result.ok ? result.snapshot : JSON.stringify(state));
    if (!result.ok) {
      showSaveError('No se pudieron guardar los cambios en este navegador. Reintenta o exporta un respaldo desde Progreso.');
      return;
    }
    showSaveError();
    if (result.merged) showExternalChanges();
    const today = formatDateISO(new Date());
    if (lastBackup === `${today}${result.snapshot}`) return;
    try {
      await keepDailyBackup(today, result.snapshot);
      lastBackup = `${today}${result.snapshot}`;
      views[activeTab]?.refresh?.();
    } catch {
      document.getElementById('daily-backup-status').textContent = 'Los cambios se guardaron, pero no se pudo actualizar la copia automática.';
    }
  };
  if (navigator.locks?.request) {
    navigator.locks.request(STORAGE_KEY, save).catch(() => {
      saveQueued = false;
      showSaveError('No se pudo iniciar el guardado. Reintenta o exporta un respaldo desde Progreso.');
    });
  } else {
    void save();
  }
}

function refreshExternalChanges() {
  if (document.querySelector('dialog[open]') || document.activeElement?.matches('input, select, textarea')) return;
  try {
    if (adoptSavedChanges(localStorage.getItem(STORAGE_KEY)) || pendingExternalRender) {
      pendingExternalRender = false;
      renderActiveView();
    }
  } catch {
    showSaveError('No se pudieron cargar los cambios de la otra pestaña. Tus cambios siguen disponibles en esta vista.');
  }
}

// Data saved in another tab, or by another browser through the local server. It shows at once, or when the
// open dialog closes or the field being edited loses the focus (see showPendingChanges).
export function showExternalChanges() {
  pendingExternalRender = true;
  refreshExternalChanges();
}

export function showPendingChanges() {
  if (pendingExternalRender) queueMicrotask(refreshExternalChanges);
}

export function showServerStatus(connected) {
  document.getElementById('server-sync-status').textContent = connected
    ? 'Tus datos se comparten con cualquier navegador que abra VITTA en este equipo.'
    : 'Sin conexión con el servidor de VITTA: los cambios se guardan solo en este navegador hasta que vuelva.';
}

/* ----------------------------------------------------------------- Toast */

let toastTimer;

export function showToast(msg) {
  if (document.getElementById('shopping-list-panel').open) {
    document.getElementById('shopping-status').textContent = msg;
    return;
  }
  const el = document.getElementById('toast');
  el.textContent = msg;
  el.classList.remove('hidden'); el.classList.add('toast-anim');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => el.classList.add('hidden'), 2600);
}

/* -------------------------------------------------------------- Downloads */

// The link goes inside `container` because a modal dialog makes the rest of the page inert. The URL is
// revoked later: revoking it right after the click can cancel the download in some browsers.
export function downloadBlob(blob, filename, container = document.body) {
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  container.appendChild(link);
  try {
    link.click();
  } finally {
    link.remove();
    setTimeout(() => URL.revokeObjectURL(url), 30000);
  }
}
