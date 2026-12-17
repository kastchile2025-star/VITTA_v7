// The shopping list dialog: what to buy this week and for how many people, prices (typed or read from the
// Lider cart), budget, pantry, downloads and the Lider cart panel.
import { formatDateDisplay, formatDateISO } from './dates.js';
import { escapeHtml } from './format.js';
import { state } from './state.js';
import { addCustomShoppingItem, buildShoppingGroups, buildShoppingListText, chooseShoppingProduct, cleanLiderProductUrl, clearShoppingChecked, CLP, formatShoppingQuantity, getChosenProduct, getShoppingPeople, getShoppingSections, getWeeklySpending, parsePackageSize, projectPantryCarryover, removeCustomShoppingItem, resetShoppingProduct, saveShoppingPrice, setShoppingPeople, toggleShoppingChecked } from './shopping.js';
import { applyPantryCarryover, getShoppingBudget, getShoppingPriceHistory, getShoppingWeek, isPantrySettled, MAX_PANTRY_QUANTITY, savePantryQuantity, saveShoppingBudget, saveWeeklySpending } from './shopping-ledger.js';
import { buildVittaShoppingWorkbook } from './shopping-excel.js';
import { buildVittaShoppingDocument } from './shopping-word.js';
import { createLiderCart } from './lider-cart.js';
import { readCartPrices } from './cart-prices.js';
import { downloadBlob, saveState, showToast } from './ui.js';

let currentShoppingGroups;
let liderCart = null; // Created by setupShopping(), once the page is loaded.

export function setupShopping() {
  liderCart = createLiderCart();
}

export function openShoppingList() {
  renderShoppingList();
  const dialog = document.getElementById('shopping-list-panel');
  document.getElementById('shopping-status').textContent = '';
  document.getElementById('shopping-budget').value = getShoppingBudget()?.toLocaleString('es-CL') ?? '';
  const spendingDate = document.getElementById('shopping-spending-date');
  spendingDate.value = spendingDate.max = formatDateISO(new Date());
  showWeeklySpending();
  dialog.showModal();
  dialog.querySelector('.shopping-content').scrollTop = 0;
  liderCart.refresh();
}

function commitShopping() {
  saveState();
  renderShoppingList();
}

// Asks for a Lider product page (and its package size) for one list item.
export function pickShoppingProduct(key) {
  const it = getShoppingSections().flatMap(section => section.items).find(row => row.key === key);
  if (!it) return;
  const current = getChosenProduct(key);
  const answer = window.prompt(`Pega el enlace de la ficha de Lider para «${it.name}» (lider.cl/ip/…).\nDéjalo vacío para volver al producto de VITTA.`, current?.url || '');
  if (answer === null) return;
  if (!answer.trim()) {
    resetShoppingProduct(key);
    commitShopping();
    showToast(`«${it.name}» vuelve al producto de VITTA.`);
    return;
  }
  if (!cleanLiderProductUrl(answer)) {
    showToast('Ese enlace no es una ficha de producto de Lider. Cópialo desde la página del producto (lider.cl/ip/…).');
    return;
  }
  let size = null;
  if (it.sizeUnit) {
    const sizeAnswer = window.prompt(`¿Cuánto trae cada envase, en ${it.sizeUnit}? Con eso calculo cuántos envases comprar. Déjalo vacío si no aplica.`, String(current?.size || it.defaultSize || ''));
    if (sizeAnswer === null) return;
    size = parsePackageSize(sizeAnswer, it.stockUnit);
  }
  chooseShoppingProduct(key, answer, size);
  commitShopping();
  showToast(`Producto elegido para «${it.name}». Escribe su precio.`);
}

function formatShoppingSubtotal(it) {
  if (it.covered) return `<strong>${CLP.format(0)}</strong>`;
  if (it.price === null) return '<span class="text-slate-400">Sin precio</span>';
  const notice = it.olderReference ? 'Referencia de más de 30 días' : 'Precio de referencia';
  const tag = it.isReferencePrice || it.olderReference ? ` <abbr title="${notice}">ref.</abbr>` : '';
  return `<strong>${CLP.format(it.subtotal)}</strong>${tag}`;
}

function renderShoppingTotal(sections) {
  const items = sections.flatMap(section => section.items).filter(item => !item.covered);
  const priced = items.filter(it => it.subtotal !== null);
  const total = priced.reduce((sum, it) => sum + it.subtotal, 0);
  const missing = items.length - priced.length;
  const stale = priced.filter(it => it.olderReference).length;
  const undated = priced.filter(it => it.referenceDate === null).length;
  const budget = getShoppingBudget();
  const notes = [];
  if (missing) notes.push(`${missing} ${missing === 1 ? 'producto por cotizar' : 'productos por cotizar'}`);
  if (stale) notes.push(`${stale} precios con más de 30 días`);
  if (undated) notes.push(`${undated} referencias sin fecha`);
  document.getElementById('shopping-total').innerHTML = `
    <div class="shop-total-row">
      <span class="text-sm font-bold text-slate-900">${missing ? 'Subtotal de productos con precio' : 'Total estimado de la semana'}</span>
      <span class="text-lg font-extrabold text-[#065f46]">${CLP.format(total)}</span>
    </div>
    ${budget === null ? '' : `<p class="text-xs text-slate-700">Presupuesto ${CLP.format(budget)} · ${total > budget ? `${CLP.format(total - budget)} sobre el presupuesto` : `${CLP.format(budget - total)} disponibles${missing ? ' antes de cotizar' : ''}`}</p>`}
    ${notes.length ? `<p class="text-xs text-slate-600">${notes.join(' · ')}</p>` : ''}`;
}

function shopPriceDetails(it) {
  const unit = it.kg !== null ? 'por kg' : it.perPackage ? 'por envase' : '';
  const context = it.confirmedDate ? `Precio ingresado el ${formatDateDisplay(it.confirmedDate)}`
    : it.seenOn ? `Visto en Lider el ${it.seenOn}`
    : it.referenceDate ? `Referencia del ${formatDateDisplay(it.referenceDate)}`
    : it.isReferencePrice ? 'Referencia de catálogo sin fecha' : '';
  const notes = [context, it.olderReference ? 'Revisar el precio' : '', it.referencePack, it.price === null ? '' : unit].filter(Boolean);
  const history = getShoppingPriceHistory(it.key);
  return `${notes.length ? `<p>${escapeHtml(notes.join(' · '))}</p>` : ''}${history.length ? `
    <details><summary>Historial de precios</summary><ul>
    ${history.map(entry => `<li>${formatDateDisplay(entry.date)} · ${CLP.format(entry.price)}</li>`).join('')}
    </ul></details>` : ''}`;
}

function showShoppingFieldError(field, message) {
  field.setCustomValidity(message);
  field.addEventListener('input', () => field.setCustomValidity(''), { once: true });
  field.reportValidity();
}

// Reuse the menu quantities and keep the edited price field in place.
export function updateShoppingPrice(field) {
  const { key } = field.dataset;
  const previous = getShoppingSections(currentShoppingGroups).flatMap(section => section.items).find(item => item.key === key);
  if (!previous) return;
  if (!saveShoppingPrice(key, field.value, previous.url)) {
    field.value = previous.price?.toLocaleString('es-CL') ?? '';
    showShoppingFieldError(field, 'Ingresa un monto válido en pesos.');
    return;
  }
  saveState();
  const sections = getShoppingSections(currentShoppingGroups);
  const item = sections.flatMap(section => section.items).find(row => row.key === key);
  field.value = item.price?.toLocaleString('es-CL') ?? '';
  const line = field.closest('li');
  line.querySelector('.shop-subtotal').innerHTML = formatShoppingSubtotal(item);
  line.querySelector('.shop-source').innerHTML = shopPriceDetails(item);
  renderShoppingTotal(sections);
}

export function showWeeklySpending() {
  const week = getShoppingWeek(document.getElementById('shopping-spending-date').value);
  const existing = getWeeklySpending().find(entry => entry.week === week);
  document.getElementById('shopping-spending-amount').value = existing?.amount.toLocaleString('es-CL') ?? '';
}

export function submitShoppingBudget() {
  const field = document.getElementById('shopping-budget');
  if (!saveShoppingBudget(field.value)) {
    showShoppingFieldError(field, 'Ingresa un presupuesto válido en pesos.');
    return;
  }
  saveState();
  field.value = getShoppingBudget()?.toLocaleString('es-CL') ?? '';
  renderShoppingTotal(getShoppingSections(currentShoppingGroups));
}

export function submitWeeklySpending() {
  const date = document.getElementById('shopping-spending-date').value;
  const field = document.getElementById('shopping-spending-amount');
  if (!saveWeeklySpending(date, field.value)) {
    showShoppingFieldError(field, 'Ingresa un gasto válido y una fecha hasta hoy.');
    return;
  }
  saveState();
  showWeeklySpending();
  document.getElementById('shopping-status').textContent = `Gasto guardado para la semana del ${formatDateDisplay(getShoppingWeek(date))}.`;
}

export function submitPantryQuantity(form) {
  if (savePantryQuantity(form.dataset.key, form.elements.quantity.valueAsNumber)) commitShopping();
}

function renderPantryPreview(sections) {
  const target = document.getElementById('shopping-pantry-preview');
  const week = getShoppingWeek();
  const rows = projectPantryCarryover(sections);
  if (isPantrySettled(week)) {
    target.textContent = 'Ya guardaste los excedentes de esta semana. Puedes ajustar las cantidades por producto.';
  } else if (rows.length) {
    target.innerHTML = `
      <ul class="shop-carryover">${rows.map(row => `<li>${escapeHtml(row.name)} · ${row.quantity ? escapeHtml(formatShoppingQuantity({ qty: row.quantity, unit: row.unit })) : 'Agotado'}</li>`).join('')}</ul>
      <button type="button" data-action="confirmPantryCarryover">Guardar excedentes estimados</button>`;
  } else {
    target.textContent = 'Sin excedentes calculables para los productos comprados.';
  }
}

export function confirmPantryCarryover() {
  const rows = projectPantryCarryover(getShoppingSections(currentShoppingGroups));
  if (rows.length && window.confirm('¿Guardar estas cantidades como saldo después de usar los ingredientes de esta semana?') && applyPantryCarryover(getShoppingWeek(), rows)) {
    commitShopping();
  }
}

export function renderShoppingList() {
  currentShoppingGroups = buildShoppingGroups();
  const sections = getShoppingSections(currentShoppingGroups);
  liderCart.updateList(sections);
  const count = sections.reduce((sum, section) => sum + section.items.length, 0);
  const mode = state.weeklyPlan.mode === 'ready' ? 'Platos listos' : 'Para preparar';
  const people = getShoppingPeople();
  document.getElementById('shopping-summary').textContent = `7 días · ${people === 1 ? '1 persona' : `${people} personas`} · ${mode} · ${count} productos`;
  const peopleField = document.getElementById('shopping-people');
  if (document.activeElement !== peopleField) peopleField.value = people;
  const list = document.getElementById('shopping-list-grid');
  const opened = new Set([...list.querySelectorAll('.shop-more[open]')].map(detail => detail.dataset.key));
  list.innerHTML = `<div class="shop-columns" aria-hidden="true"><span>Producto</span><span>Cantidad</span><span>Precio</span><span>Subtotal</span></div>` + sections.map(({ title, items }) => `
    <div class="shop-section">
      <h4>${escapeHtml(title)}</h4>
      <ul>${items.map(item => shopItemRow(item, opened.has(item.key))).join('')}</ul>
    </div>`).join('');
  renderShoppingTotal(sections);
  renderPantryPreview(sections);
}

function shopItemRow(item, opened) {
  const key = escapeHtml(item.key);
  const name = escapeHtml(item.name);
  const stockUnit = item.cooked > 1 ? 'g en seco' : { g: 'g', ml: 'ml', u: 'unidades', envase: 'envases' }[item.stockUnit] || item.stockUnit;
  const stock = item.available ? formatShoppingQuantity({ qty: item.available, unit: item.stockUnit }) : '';
  const packageCount = `${item.packages} ${item.packages === 1 ? 'envase' : 'envases'}`;
  const quantity = item.perPackage && !item.covered ? packageCount : item.quantity || '—';
  const plannedAmount = item.planned || (item.quantified ? formatShoppingQuantity({ qty: item.needed, unit: item.stockUnit }) : '');
  const planned = plannedAmount ? `<p>Usar ${escapeHtml(plannedAmount)}${item.cooked > 1 ? ' en seco' : ''}</p>` : '';
  const stockText = stock ? `<p>En casa: ${escapeHtml(stock)}${item.cooked > 1 ? ' en seco' : ''}</p>` : '';
  return `
    <li class="shop-item">
      <div class="shop-columns">
        <div class="shop-item-name">
          <button type="button" data-action="toggleShopItem" data-key="${key}" aria-pressed="${item.checked}">
            <span class="shop-check" aria-hidden="true">${item.checked ? '✓' : ''}</span>
            <span>${name}</span>
          </button>
          ${item.customId === undefined ? '' : `<button type="button" aria-label="Eliminar ${name}" data-action="removeCustomShop" data-id="${escapeHtml(item.customId)}" class="shop-delete no-print">✕</button>`}
        </div>
        <span class="shop-quantity">${escapeHtml(quantity)}</span>
        <input class="shop-price-field" type="text" inputmode="numeric" autocomplete="off" maxlength="12" data-change="updateShoppingPrice" data-key="${key}" value="${item.price?.toLocaleString('es-CL') ?? ''}" placeholder="—" aria-label="Precio ${item.kg !== null ? 'por kg ' : item.perPackage ? 'por envase ' : ''}de ${name} en pesos" />
        <span class="shop-subtotal">${formatShoppingSubtotal(item)}</span>
      </div>
      <details class="shop-more no-print" data-key="${key}" ${opened ? 'open' : ''}>
        <summary aria-label="Opciones de ${name}">⋯</summary>
        <div class="shop-detail">
          <div class="shop-links">
            <a href="${escapeHtml(item.url)}" target="_blank" rel="noopener noreferrer">${item.linkLabel}</a>
            ${item.similarUrl ? `<a href="${escapeHtml(item.similarUrl)}" target="_blank" rel="noopener noreferrer">Ver similares</a>` : ''}
            ${item.isFree ? '' : `<button type="button" data-action="pickShoppingProduct" data-key="${key}">${item.chosen ? 'Cambiar producto' : 'Elegir producto'}</button>`}
          </div>
          <div class="shop-source">${shopPriceDetails(item)}</div>
          ${planned}${stockText}
          ${item.customId !== undefined || item.isFree ? '' : `<form class="shop-setting-form" data-submit="submitPantryQuantity" data-key="${key}">
            <label>En casa (${escapeHtml(stockUnit)}) <input type="number" name="quantity" min="0" max="${MAX_PANTRY_QUANTITY}" step="1" required value="${item.available}" /></label>
            <button type="submit">Guardar cantidad</button>
          </form>`}
        </div>
      </details>
    </li>`;
}

export function toggleShopItem(key) {
  toggleShoppingChecked(key);
  commitShopping();
}

export function clearCheckedShopping() {
  clearShoppingChecked();
  commitShopping();
  showToast('Lista desmarcada');
}

export function submitCustomShoppingItem() {
  const input = document.getElementById('custom-shop-input');
  if (!addCustomShoppingItem(input.value, document.getElementById('custom-shop-cat').value)) return;
  input.value = '';
  commitShopping();
  showToast('Ítem agregado');
}

// The menu is planned for one person; the list multiplies its quantities.
export function changeShoppingPeople(field) {
  if (!field.checkValidity() || !setShoppingPeople(field.valueAsNumber)) {
    field.value = getShoppingPeople();
    showShoppingFieldError(field, 'Ingresa un número de personas entre 1 y 10.');
    return;
  }
  commitShopping();
  showToast(`Lista para ${field.valueAsNumber === 1 ? '1 persona' : `${field.valueAsNumber} personas`}`);
}

/* ------------------------------------------- Prices from the Lider cart */

let cartPriceMatches = [];

// Products sold by weight are left out: the cart shows the price of the weight chosen, not of a kilo.
export function findCartPrices() {
  const items = getShoppingSections(currentShoppingGroups).flatMap(section => section.items)
    .filter(item => !item.isFree && item.kg === null);
  cartPriceMatches = readCartPrices(document.getElementById('cart-prices-text').value, items);
  renderCartPriceMatches();
}

function renderCartPriceMatches() {
  const form = document.getElementById('cart-prices-result');
  const count = cartPriceMatches.length;
  form.hidden = false;
  if (!count) {
    form.innerHTML = '<p>No encontré productos de tu lista en ese texto. Copia la página completa del carrito, con los nombres y los precios.</p>';
    return;
  }
  const shorten = line => line.length > 120 ? `${line.slice(0, 117)}…` : line;
  form.innerHTML = `
    <p>${count === 1 ? 'Encontré 1 precio' : `Encontré ${count} precios`}. Desmarca los que no correspondan y guarda.</p>
    <ul class="cart-price-matches">${cartPriceMatches.map((match, index) => `
      <li><label>
        <input type="checkbox" name="cart-price" value="${index}" checked />
        <span><strong>${escapeHtml(match.name)}</strong> · ${CLP.format(match.price)}${match.previous === null ? '' : ` (antes ${CLP.format(match.previous)})`}
          <small>En el carrito: ${escapeHtml(shorten(match.line))}</small></span>
      </label></li>`).join('')}
    </ul>
    <button type="submit">Guardar precios marcados</button>`;
}

export function saveCartPrices(form) {
  const items = new Map(getShoppingSections(currentShoppingGroups).flatMap(section => section.items).map(item => [item.key, item]));
  let saved = 0;
  for (const input of form.querySelectorAll('input[name="cart-price"]:checked')) {
    const match = cartPriceMatches[Number(input.value)];
    const item = match && items.get(match.key);
    if (item && saveShoppingPrice(match.key, String(match.price), item.url)) saved++;
  }
  cartPriceMatches = [];
  form.hidden = true;
  form.replaceChildren();
  document.getElementById('cart-prices-text').value = '';
  if (saved) commitShopping();
  showToast(saved ? `${saved === 1 ? 'Se guardó 1 precio' : `Se guardaron ${saved} precios`} de tu carrito de Lider` : 'No se guardó ningún precio');
}

export function removeCustomShop(id) {
  removeCustomShoppingItem(id);
  commitShopping();
}

export async function copyShoppingList() {
  const text = buildShoppingListText();
  try {
    if (navigator.clipboard?.writeText) {
      await navigator.clipboard.writeText(text);
    } else {
      const field = document.createElement('textarea');
      field.value = text;
      field.style.cssText = 'position:fixed;opacity:0';
      document.getElementById('shopping-list-panel').appendChild(field);
      try {
        field.select();
        if (!document.execCommand('copy')) throw new Error('copy');
      } finally {
        field.remove();
      }
    }
    showToast('Lista con enlaces copiada al portapapeles');
  } catch {
    showToast('No se pudo copiar la lista');
  }
}

// The docx library (about 1 MB) is only needed for the Word export, so it loads on first use.
const DOCX_LIBRARY_SRC = 'assets/vendor/docx-9.16.0.iife.js';

let docxLibraryLoading = null;

function loadDocxLibrary() {
  if (window.docx) return Promise.resolve();
  docxLibraryLoading ??= new Promise((resolve, reject) => {
    const script = document.createElement('script');
    const fail = message => {
      // Allow another attempt, for example after the local server restarts.
      docxLibraryLoading = null;
      script.remove();
      reject(new Error(message));
    };
    script.src = DOCX_LIBRARY_SRC;
    script.onload = () => window.docx ? resolve() : fail('La librería de Word no se inicializó.');
    script.onerror = () => fail('No se pudo cargar la librería de Word.');
    document.head.appendChild(script);
  });
  return docxLibraryLoading;
}

export async function downloadShoppingList(button, extension) {
  button.disabled = true;
  const format = extension === 'xlsx' ? 'Excel' : 'Word';
  try {
    if (extension !== 'xlsx') await loadDocxLibrary();
    const sections = getShoppingSections();
    const date = formatDateDisplay(formatDateISO(new Date()));
    const file = extension === 'xlsx'
      ? buildVittaShoppingWorkbook(sections, date, getShoppingPeople())
      : await buildVittaShoppingDocument(sections, date, getShoppingPeople());
    downloadBlob(file, `lista-super-vitta-${date.replaceAll('/', '-')}.${extension}`, document.getElementById('shopping-list-panel'));
    showToast(`Descarga de ${format} iniciada`);
  } catch (error) {
    console.error(error);
    showToast(`No se pudo descargar el archivo de ${format}`);
  } finally {
    button.disabled = false;
  }
}
