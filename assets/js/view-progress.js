// Progreso: averages and charts for the period, weekly spending, weight with its trend and goal, the real
// daily expenditure, and backups.
import { formatDateDisplay, formatDateISO } from './dates.js';
import { escapeHtml } from './format.js';
import { replaceState, state } from './state.js';
import { listDailyBackupDates, readDailyBackup } from './daily-backups.js';
import { estimateRealExpenditure, getProgressSummary, getWeightTrend, targetFromExpenditure } from './progress.js';
import { calculateStreaks, calculateTargets } from './nutrition.js';
import { ensureWeeklyPlan } from './menu.js';
import { clearHistory, deleteWeight, GLASS_ML, importBackupData, loadDemoHistory, saveWeight } from './diary.js';
import { CLP, getWeeklySpending } from './shopping.js';
import { bindDateField, commit, downloadBlob, getActiveTab, readDateField, renderActiveView, saveState, setDateField, showToast } from './ui.js';

let progressPeriod = 7;

export function setupProgress() {
  bindDateField('weight-date-input');
  setDateField('weight-date-input', formatDateISO(new Date()));
  const chart = document.getElementById('calories-bar-chart');
  chart.addEventListener('focusin', event => {
    if (event.target.matches('.progress-chart-day')) showBarTooltip(event.target);
  });
  chart.addEventListener('keydown', event => {
    if (!event.target.matches('.progress-chart-day') || !['Enter', ' '].includes(event.key)) return;
    event.preventDefault();
    showBarTooltip(event.target);
  });
  let resizeFrame = 0;
  window.addEventListener('resize', () => {
    cancelAnimationFrame(resizeFrame);
    resizeFrame = requestAnimationFrame(() => { if (getActiveTab() === 'progress') renderProgressTab(calculateTargets()); });
  });
}

const progressNumber = new Intl.NumberFormat('es-CL', { maximumFractionDigits: 2 });

export function setProgressPeriod(select) {
  progressPeriod = select.value === '30' ? 30 : 7;
  renderProgressTab(calculateTargets());
}

export function renderProgressTab(targets) {
  const { days, foodDays, waterDays, habitDays, averages, waterAverage } = getProgressSummary(progressPeriod);
  const { bestStreak } = calculateStreaks();
  const goal = targets.targetKcal;
  const format = value => progressNumber.format(Math.round(value));
  const proteinPercent = foodDays && targets.proteinG > 0 ? Math.round((averages.p / targets.proteinG) * 100) : 0;
  document.getElementById('chart-kcal-goal-lbl').textContent = `${format(goal * 0.9)}–${format(goal * 1.1)} kcal (±10 %)`;
  document.getElementById('progress-coverage').textContent = `${foodDays} de ${days.length} días con comidas · ${waterDays} con agua${days.at(-1).inProgress ? ' · Hoy en curso queda fuera de los promedios' : ''}`;
  document.getElementById('stat-avg-kcal').textContent = foodDays ? `${format(averages.kcal)} kcal` : 'Sin registro';
  document.getElementById('stat-avg-macros-sub').textContent = foodDays ? `P: ${format(averages.p)} g · C: ${format(averages.c)} g · G: ${format(averages.f)} g` : '';
  document.getElementById('stat-protein-adherence').textContent = foodDays ? `${proteinPercent}%` : 'Sin registro';
  document.getElementById('stat-avg-protein-g').textContent = foodDays ? `${format(averages.p)} g de ${targets.proteinG} g diarios` : '';
  document.getElementById('stat-avg-water').textContent = waterDays ? `${progressNumber.format(waterAverage / 1000)} L` : 'Sin registro';
  document.getElementById('stat-avg-water-l').textContent = waterDays ? `${progressNumber.format(waterAverage / GLASS_ML)} vasos al día` : '';
  document.getElementById('stat-best-streak').textContent = `${bestStreak} días`;
  document.getElementById('stat-habit-days').textContent = `${habitDays} de ${days.length} días en el período`;

  renderCaloriesBarChart(days, goal);
  renderWeeklySpending();
  renderWeightSection();
  renderEnergyEstimate(targets);
}

// Charts are drawn at their container's width, so their text keeps its size on narrow screens.
function measureChartWidth(container) {
  return container.clientWidth ? Math.max(280, Math.round(container.clientWidth)) : 420;
}

function renderCaloriesBarChart(data, goalKcal) {
  const width = measureChartWidth(document.getElementById('calories-bar-chart'));
  const height = Math.round(Math.min(280, Math.max(188, width * 0.28)));
  const left = 12;
  const bottom = height - 26;
  const chartWidth = width - 2 * left;
  const top = 16;
  const max = Math.max(goalKcal * 1.25, ...data.map(day => day.kcal ?? 0));
  const yAt = value => bottom - (value / max) * (bottom - top);
  const barStep = chartWidth / data.length;
  const barWidth = barStep * 0.62;
  const goalTop = yAt(goalKcal * 1.1);
  const goalBottom = yAt(goalKcal * 0.9);
  const weekly = data.length === 7;
  const bars = data.map((day, index) => {
    const x = left + index * barStep;
    const cx = x + barStep / 2;
    const y = Math.min(bottom - 3, yAt(day.kcal ?? 0));
    const fill = day.inProgress ? 'url(#progress-in-course)' : '#365779';
    const missing = day.kcal === null;
    const label = weekly ? day.label : (index % 5 === 0 || index === data.length - 1 ? day.day : '');
    const title = `${formatDateDisplay(day.iso)} · ${missing ? 'Sin registro' : `${day.kcal} kcal`}${day.inProgress ? ' · En curso' : ''}`;
    return `<g class="progress-chart-day" tabindex="0" role="button" aria-label="${escapeHtml(title)}" data-action="showBarTooltip" data-hover="showBarTooltip">
      <rect class="progress-chart-hit" x="${x}" y="${top}" width="${barStep}" height="${height - top}" fill="transparent" />
      ${missing ? `<line x1="${cx - barWidth / 2}" y1="${bottom - 3}" x2="${cx + barWidth / 2}" y2="${bottom - 3}" stroke="#64748b" stroke-dasharray="2 2" />`
        : `<rect x="${cx - barWidth / 2}" y="${y}" width="${barWidth}" height="${bottom - y}" rx="2" fill="${fill}" />`}
      ${weekly && !missing ? `<text x="${cx}" y="${y - 5}" text-anchor="middle" font-size="12" fill="#334155">${day.kcal}</text>` : ''}
      <text x="${cx}" y="${height - 7}" text-anchor="middle" font-size="13" fill="#475569">${label}</text>
    </g>`;
  }).join('');
  document.getElementById('bar-chart-tooltip').textContent = 'Selecciona un día para ver su registro';
  document.getElementById('calories-bar-chart').innerHTML = `
    <svg viewBox="0 0 ${width} ${height}" class="progress-calories-svg" role="group" aria-label="Calorías por día y franja de meta">
      <defs><pattern id="progress-in-course" width="6" height="6" patternUnits="userSpaceOnUse" patternTransform="rotate(35)">
        <rect width="6" height="6" fill="#d6e1ec" />
        <path d="M 0 0 V 6" stroke="#365779" stroke-width="3" />
      </pattern></defs>
      <rect x="${left}" y="${goalTop}" width="${chartWidth}" height="${goalBottom - goalTop}" fill="#e2e8f0" />
      <line x1="${left}" y1="${yAt(goalKcal)}" x2="${width - left}" y2="${yAt(goalKcal)}" stroke="#64748b" stroke-dasharray="4 4" />
      <line x1="${left}" y1="${bottom}" x2="${width - left}" y2="${bottom}" stroke="#cbd5e1" />
      ${bars}
    </svg>`;
}

function renderWeeklySpending() {
  const history = getWeeklySpending().slice(-8);
  const chart = document.getElementById('weekly-spend-chart');
  if (!history.length) {
    chart.textContent = 'Cuando registres un gasto en Compras, aparecerá aquí.';
    return;
  }
  const max = Math.max(1, ...history.map(entry => entry.amount));
  chart.innerHTML = `<ol class="progress-spending">${history.map(({ week, amount }) => `<li>
    <time datetime="${escapeHtml(week)}">${escapeHtml(formatDateDisplay(week))}</time>
    <progress value="${amount}" max="${max}" aria-hidden="true"></progress>
    <strong>${CLP.format(amount)}</strong>
  </li>`).join('')}</ol>`;
}

export function addWeightEntry() {
  const dateField = document.getElementById('weight-date-input');
  const date = readDateField(dateField);
  if (!date) { dateField.reportValidity(); return; }
  const weight = Number(document.getElementById('weight-val-input').value);
  if (!weight) return;
  saveWeight(date, weight);
  document.getElementById('weight-val-input').value = '';
  setDateField('weight-date-input', formatDateISO(new Date()));
  commit();
  showToast('Peso registrado en VITTA');
}

// index is the entry's position in state.weightHistory, which the history list keeps even when it sorts.
export function deleteWeightEntry(index) {
  if (!deleteWeight(index)) return;
  commit();
  showToast('Registro eliminado');
}

export function saveWeightGoal() {
  const field = document.getElementById('weight-goal-input');
  state.profile.weightGoal = field.value === '' ? null : Number(field.value);
  commit();
  showToast(state.profile.weightGoal ? 'Meta de peso guardada' : 'Meta de peso eliminada');
}

/* ------------------------------------------------------ Real expenditure */

const kcalText = value => `${progressNumber.format(value)} kcal`;
const countText = (count, one, many) => `${count} ${count === 1 ? one : many}`;

// What the logged meals and the weight change show you really spend, and a daily target built from it.
function renderEnergyEstimate(targets) {
  const estimate = estimateRealExpenditure();
  const adjusted = targets.adjusted ? state.profile.adjustedTarget : null;
  const notes = [];
  const buttons = [];
  if (estimate.ready) {
    const week = estimate.weeklyChange;
    const trend = Math.abs(week) < 0.05 ? 'tu peso se mantuvo'
      : `tu peso ${week < 0 ? 'bajó' : 'subió'} ${progressNumber.format(Math.abs(week))} kg por semana`;
    notes.push(`Gasto real estimado: ${kcalText(estimate.kcal)} al día. En las últimas 4 semanas comiste en promedio ${kcalText(estimate.intake)} y ${trend}. La fórmula del perfil calcula ${kcalText(targets.tdee)}.`);
    const suggested = targetFromExpenditure(estimate.kcal, state.profile.goal);
    if (adjusted?.kcal !== suggested) buttons.push(`<button type="button" data-action="useAdjustedTarget">Usar ${kcalText(suggested)} como meta diaria</button>`);
  } else if (estimate.implausible) {
    notes.push('Gasto real: las comidas y los pesos de las últimas 4 semanas dan un valor imposible. Revisa si hay días con comidas sin registrar o un peso mal escrito.');
  } else {
    notes.push(`Gasto real: con 14 días de comidas registradas y 3 pesos que abarquen 2 semanas, VITTA calcula cuánto gastas de verdad. En las últimas 4 semanas llevas ${countText(estimate.foodDays, 'día', 'días')} con comidas y ${countText(estimate.weights, 'peso', 'pesos')}.`);
  }
  if (adjusted) {
    notes.push(`Tu meta diaria usa tu gasto real: ${kcalText(adjusted.kcal)} desde el ${formatDateDisplay(adjusted.date)}.`);
    buttons.push('<button type="button" data-action="clearAdjustedTarget">Volver a la fórmula del perfil</button>');
  }
  document.getElementById('energy-estimate').innerHTML = notes.map(note => `<p>${escapeHtml(note)}</p>`).join('')
    + (buttons.length ? `<div>${buttons.join('')}</div>` : '');
}

export function useAdjustedTarget() {
  const estimate = estimateRealExpenditure();
  if (!estimate.ready) return;
  const { goal } = state.profile;
  const kcal = targetFromExpenditure(estimate.kcal, goal);
  state.profile.adjustedTarget = { kcal, goal, date: formatDateISO(new Date()) };
  commit();
  showToast(`Meta diaria: ${kcalText(kcal)}, según tu gasto real`);
}

export function clearAdjustedTarget() {
  state.profile.adjustedTarget = null;
  commit();
  showToast('La meta diaria vuelve a la fórmula del perfil');
}

function renderWeightForecast(trend, goal) {
  const estimate = document.getElementById('weight-forecast');
  if (!goal) {
    estimate.textContent = 'Fija una meta para estimar cuándo podrías llegar.';
    return;
  }
  if (trend.reached) {
    estimate.textContent = `Meta de ${progressNumber.format(goal)} kg alcanzada.`;
    return;
  }
  if (trend.weeklyChange === null) {
    estimate.textContent = 'La estimación requiere 3 mediciones recientes que abarquen al menos una semana.';
    return;
  }
  const change = `${trend.weeklyChange > 0 ? '+' : ''}${progressNumber.format(trend.weeklyChange)} kg por semana`;
  estimate.textContent = trend.estimatedDate
    ? `Ritmo reciente: ${change}. Fecha estimada: ${formatDateDisplay(trend.estimatedDate)}.`
    : `Ritmo reciente: ${change}. Aún no hay una fecha estimable hacia la meta.`;
}

function renderWeightSection() {
  const list = state.weightHistory.map((entry, index) => ({ ...entry, index }))
    .sort((a, b) => a.date.localeCompare(b.date));
  const histEl = document.getElementById('weight-history-list');
  const goal = Number(state.profile.weightGoal) || null;
  const goalInput = document.getElementById('weight-goal-input');
  if (document.activeElement !== goalInput) goalInput.value = goal ?? '';
  const trend = getWeightTrend(list, goal);
  renderWeightForecast(trend, goal);
  if (list.length === 0) {
    histEl.innerHTML = `<p class="text-xs text-slate-400 py-4 text-center">Sin registros de peso aún.</p>`;
    document.getElementById('weight-variation-lbl').textContent = '0.0 kg';
    document.getElementById('weight-latest-badge').textContent = '-- kg';
    document.getElementById('weight-line-chart').innerHTML = `<p class="text-xs text-slate-400 py-10 text-center">Agrega al menos 2 registros para ver tu curva de tendencia.</p>`;
    return;
  }
  const first = list[0].weight, last = list[list.length - 1].weight;
  const diff = (last - first).toFixed(1);
  document.getElementById('weight-variation-lbl').textContent = `${diff > 0 ? '+' : ''}${diff} kg`;
  document.getElementById('weight-latest-badge').textContent = `${last.toFixed(1)} kg`;

  histEl.innerHTML = list.map(w => `
    <div class="py-2 flex items-center justify-between text-xs">
      <span class="font-semibold text-slate-600">${escapeHtml(formatDateDisplay(w.date))}</span>
      <div class="flex items-center gap-3">
        <span class="font-extrabold text-slate-900">${w.weight.toFixed(1)} kg</span>
        <button type="button" data-action="deleteWeightEntry" data-index="${w.index}" aria-label="Eliminar el peso del ${escapeHtml(formatDateDisplay(w.date))}" class="weight-delete">✕</button>
      </div>
    </div>
  `).reverse().join('');

  const chart = document.getElementById('weight-line-chart');
  const points = trend.points.slice(-60);
  if (points.length < 2) {
    chart.textContent = 'Agrega al menos 2 mediciones para ver la evolución.';
    return;
  }
  const values = points.flatMap(point => [point.weight, point.average ?? point.weight]);
  const min = Math.min(...values) - 0.3;
  const max = Math.max(...values) + 0.3;
  const limit = points.at(-1).day - points[0].day || 1;
  const width = measureChartWidth(chart);
  const xAt = point => 24 + (point.day - points[0].day) / limit * (width - 48);
  const yAt = value => 142 - (value - min) / (max - min) * 120;
  const raw = points.map(point => `${xAt(point)},${yAt(point.weight)}`).join(' ');
  const average = points.filter(point => point.average !== null);
  const smoothed = average.map(point => `${xAt(point)},${yAt(point.average)}`).join(' ');
  chart.innerHTML = `<svg viewBox="0 0 ${width} 169" class="progress-calories-svg" role="img" aria-label="Peso medido y promedio móvil, últimas ${points.length} mediciones">
    <path d="M 24 142 H ${width - 24}" stroke="#cbd5e1" />
    <polyline points="${raw}" fill="none" stroke="#64748b" stroke-width="2" />
    ${points.map(point => `<circle cx="${xAt(point)}" cy="${yAt(point.weight)}" r="2.5" fill="#475569"><title>${escapeHtml(formatDateDisplay(point.date))}: ${progressNumber.format(point.weight)} kg</title></circle>`).join('')}
    ${average.length ? `<polyline points="${smoothed}" fill="none" stroke="#365779" stroke-width="3" stroke-dasharray="6 3" />` : ''}
    <text x="24" y="161" fill="#475569" font-size="13">${escapeHtml(formatDateDisplay(points[0].date).slice(0, 5))}</text>
    <text x="${width - 24}" y="161" text-anchor="end" fill="#475569" font-size="13">${escapeHtml(formatDateDisplay(points.at(-1).date).slice(0, 5))}</text>
  </svg>
  ${average.length ? `<p class="progress-weight-legend">Línea discontinua: promedio móvil · ${progressNumber.format(average.at(-1).average)} kg</p>` : ''}`;
}

export function exportBackupJSON() {
  const blob = new Blob([JSON.stringify(state, null, 2)], { type: 'application/json' });
  downloadBlob(blob, `vitta-respaldo-${formatDateISO(new Date())}.json`);
  showToast('Respaldo JSON de VITTA descargado');
}

export async function refreshDailyBackups() {
  const dateSelect = document.getElementById('daily-backup-date');
  const selected = dateSelect.value;
  const status = document.getElementById('daily-backup-status');
  let dates = [];
  try {
    dates = await listDailyBackupDates();
    status.textContent = dates.length ? 'Hasta 7 fechas con una copia disponible.' : 'Aún no hay copias automáticas.';
  } catch {
    status.textContent = 'No se pudo abrir el archivo de copias automáticas.';
  }
  dateSelect.replaceChildren(...dates.map(date => new Option(formatDateDisplay(date), date, false, date === selected)));
  dateSelect.disabled = dates.length === 0;
  document.querySelectorAll('[data-action="downloadDailyBackup"], [data-action="restoreDailyBackup"]').forEach(button => {
    button.disabled = dateSelect.disabled;
  });
}

export async function downloadDailyBackup() {
  const date = document.getElementById('daily-backup-date').value;
  try {
    const snapshot = await readDailyBackup(date);
    if (!snapshot) throw new Error('Copia no disponible');
    downloadBlob(new Blob([snapshot], { type: 'application/json' }), `vitta-respaldo-${date}.json`);
  } catch {
    showToast('No se pudo descargar la copia');
  }
}

export async function restoreDailyBackup() {
  const date = document.getElementById('daily-backup-date').value;
  try {
    const snapshot = await readDailyBackup(date);
    if (!snapshot) throw new Error('Copia no disponible');
    if (!window.confirm(`Restaurar la copia del ${formatDateDisplay(date)} reemplaza los datos del diario, menú y compras. ${KEEP_BACKUP_HINT}`)) return;
    restoreBackupSnapshot(snapshot);
  } catch {
    showToast('No se pudo restaurar la copia');
  }
}

function restoreBackupSnapshot(snapshot) {
  const previous = state;
  try {
    importBackupData(JSON.parse(snapshot));
    ensureWeeklyPlan();
    renderActiveView();
    saveState();
    showToast('Respaldo restaurado');
  } catch {
    replaceState(previous);
    renderActiveView();
    showToast('Archivo JSON inválido');
  }
}

export function importBackupJSON(fileInput) {
  const file = fileInput.files[0];
  if (!file) return;
  const reader = new FileReader();
  reader.onload = () => restoreBackupSnapshot(reader.result);
  reader.onerror = () => showToast('No se pudo leer el respaldo');
  reader.readAsText(file);
  fileInput.value = '';
}

const KEEP_BACKUP_HINT = 'Si quieres conservarlo, cancela y usa «Exportar JSON» primero.';

export function startFromScratch() {
  if (!window.confirm('Se borrará todo tu historial: comidas, agua, hábitos cumplidos y pesos. '
    + 'Tu perfil, tus hábitos, el menú y la lista de compras se mantienen. ' + KEEP_BACKUP_HINT)) return;
  clearHistory();
  commit();
  showToast('Historial borrado. VITTA empieza de cero.');
}

export function resetDemoData() {
  if (!window.confirm('Los datos de ejemplo reemplazan todo tu historial de comidas, agua, hábitos y pesos. ' + KEEP_BACKUP_HINT)) return;
  loadDemoHistory();
  commit();
  showToast('Datos de ejemplo cargados');
}

export function showBarTooltip(bar) {
  document.getElementById('bar-chart-tooltip').textContent = bar.getAttribute('aria-label');
}
