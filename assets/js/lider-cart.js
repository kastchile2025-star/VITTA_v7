// Panel of the Lider cart in the shopping list. The browser session belongs to the local server:
// reopening the dialog resumes its status. Call createLiderCart() once the page is loaded.
import { escapeHtml } from './format.js';

export function createLiderCart() {
  const byId = id => document.getElementById('lider-cart-' + id);
  const activeStates = new Set(['running', 'waiting', 'cancelling']);
  const rowLabels = { pending: 'Pendiente', added: 'En el carrito', skipped: 'Por revisar', failed: 'Sin confirmar' };
  let job = { status: 'idle', items: [] };
  let items = [];
  let busy = false;
  let revision = 0;
  let pollTimer;
  let requestId;
  let lastPayload;
  let overrides = new Map();
  let focusRow = null; // Row whose «Listo» was pressed: focus stays in the list after it re-renders.

  function showError(message) {
    byId('error').textContent = message;
    byId('error').hidden = !message;
  }

  function render() {
    const active = activeStates.has(job.status);
    if (active) byId('panel').open = byId('auto').open = true;
    byId('start').disabled = busy || active || !items.length;
    byId('settings').hidden = active || !items.length;
    byId('manual').hidden = active || !items.length;
    byId('controls').hidden = !active;
    byId('continue').hidden = job.status !== 'waiting';
    byId('continue').disabled = busy;
    byId('cancel').disabled = busy || job.status === 'cancelling';
    const message = job.message || (!items.length ? 'No hay productos pendientes para el carrito.' : '');
    if (byId('message').textContent !== message) byId('message').textContent = message;
    byId('message').hidden = !message;
    byId('progress').hidden = !job.items.length;
    if (!job.items.length) return;
    const added = job.items.filter(row => row.status === 'added').length;
    const review = job.items.filter(row => ['failed', 'skipped'].includes(row.status)).length;
    byId('count').textContent = 'Ver detalle · ' + added + ' de ' + job.items.length + ' en el carrito' + (review ? ' · ' + review + ' por revisar' : '');
    const rows = job.items.map(row => '<li><strong>' + escapeHtml(row.name) + '</strong> · ' +
      escapeHtml(rowLabels[row.status] || row.status) + (row.detail ? '<br>' + escapeHtml(row.detail) : '') + '</li>').join('');
    if (byId('rows').innerHTML !== rows) byId('rows').innerHTML = rows;
  }

  function updateList(sections) {
    // Free items (coffee, sugar) are not bought in Lider.
    items = sections.flatMap(section => section.items).filter(item => !item.checked && !item.isFree && !item.covered);
    // An edited menu quantity invalidates the previous pack choice for that row.
    overrides = new Map(items.filter(item => overrides.get(item.key)?.quantity === item.quantity)
      .map(item => [item.key, overrides.get(item.key)]));
    byId('options').innerHTML = items.map((item, index) => {
      const value = overrides.get(item.key)?.value ?? item.units ?? '';
      return '<label><span>' + escapeHtml(item.name) + (item.quantity ? ' · ' + escapeHtml(item.quantity) : '') +
        '</span><input class="rounded-xl border border-slate-200 bg-white" type="number" min="1" max="99" step="1" ' +
        'inputmode="numeric" placeholder="Elegir" data-row="' + index + '" value="' + escapeHtml(value) + '"></label>';
    }).join('');
    renderManual();
    render();
  }

  // The same products, to add by hand in the user's own browser, where Lider's human check works as usual.
  function renderManual() {
    byId('manual-count').textContent = 'Comprar desde tu navegador · ' + items.length + (items.length === 1 ? ' producto' : ' productos');
    byId('manual-rows').innerHTML = items.map(item => {
      const value = String(overrides.get(item.key)?.value ?? item.units ?? '');
      const count = /^\d{1,2}$/.test(value) && Number(value) >= 1 ? Number(value) : null;
      const amount = count === null ? item.quantity || 'Cantidad a elección'
        : item.units !== null && item.referencePack ? count + ' × ' + item.referencePack
        : count + (count === 1 ? ' envase' : ' envases');
      const name = escapeHtml(item.name);
      return '<li><span><strong>' + name + '</strong><br>' + escapeHtml(amount) + '</span>' +
        '<a href="' + escapeHtml(item.url) + '" target="_blank" rel="noopener noreferrer" aria-label="Abrir ' + name + ' en Lider">Abrir en Lider</a>' +
        '<button type="button" data-action="toggleShopItem" data-key="' + escapeHtml(item.key) + '" aria-label="Marcar ' + name + ' como comprado">Listo</button></li>';
    }).join('');
    if (focusRow === null) return;
    const buttons = byId('manual-rows').querySelectorAll('button');
    (buttons[Math.min(focusRow, buttons.length - 1)] || byId('manual-count')).focus();
    focusRow = null;
  }

  async function api(path, payload) {
    const init = { cache: 'no-store', signal: AbortSignal.timeout(8000) };
    if (payload) Object.assign(init, {
      method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(payload)
    });
    let reply;
    try {
      reply = await fetch('/api/lider/cart' + path, init);
    } catch {
      throw new Error('No se pudo conectar con el servidor local de VITTA. Ábrelo en el puerto 8001.');
    }
    if (!reply.headers.get('content-type')?.includes('application/json')) {
      throw new Error('Inicia la tarea «VITTA · Iniciar servidor local» en VS Code para usar el carrito.');
    }
    const data = await reply.json();
    if (!reply.ok) throw new Error(data.error || 'No se pudo actualizar la compra.');
    return data;
  }

  function schedulePoll() {
    clearTimeout(pollTimer);
    if (activeStates.has(job.status) && document.getElementById('shopping-list-panel').open) {
      pollTimer = setTimeout(refresh, 900);
    }
  }

  async function refresh() {
    if (busy) return;
    const current = ++revision;
    try {
      const snapshot = await api('');
      if (current !== revision) return;
      job = snapshot;
      showError('');
      render();
    } catch (error) {
      if (current === revision) showError(error.message);
    } finally {
      if (current === revision) schedulePoll();
    }
  }

  async function submit(path, payload) {
    if (busy) return;
    busy = true;
    ++revision;
    clearTimeout(pollTimer);
    showError('');
    render();
    try {
      job = await api(path, payload);
      requestId = null;
    } catch (error) {
      // A lost response may follow a successful start. Recover that job before offering another.
      try { job = await api(''); } catch { /* Keep the last known session. */ }
      showError(error.message);
    } finally {
      busy = false;
      render();
      schedulePoll();
    }
  }

  function start() {
    if (busy || activeStates.has(job.status) || !items.length) return;
    const fields = [...byId('options').querySelectorAll('input')];
    const invalid = fields.find(input => !input.validity.valid);
    if (invalid) {
      byId('settings').open = true;
      invalid.reportValidity();
      return;
    }
    const rows = items.map(({ name, quantity, url, sku }, index) => ({
      name, quantity, url, sku, units: fields[index].value === '' ? null : fields[index].valueAsNumber
    }));
    const serialized = JSON.stringify(rows);
    if (!requestId || lastPayload !== serialized) requestId = crypto.randomUUID();
    lastPayload = serialized;
    submit('', { requestId, items: rows });
  }

  byId('options').addEventListener('input', event => {
    const item = items[event.target.dataset.row];
    if (item) overrides.set(item.key, { quantity: item.quantity, value: event.target.value });
    renderManual();
  });
  // Runs before the page's toggleShopItem handler on document, which re-renders this list.
  byId('manual-rows').addEventListener('click', event => {
    const button = event.target.closest('button');
    if (!button) return;
    focusRow = [...byId('manual-rows').querySelectorAll('button')].indexOf(button);
    setTimeout(() => { focusRow = null; }); // After the whole click, even if nothing re-rendered.
  });
  byId('start').addEventListener('click', start);
  byId('continue').addEventListener('click', () => submit('/continue', { id: job.id, step: job.step }));
  byId('cancel').addEventListener('click', () => submit('/cancel', { id: job.id }));
  document.getElementById('shopping-list-panel').addEventListener('close', () => clearTimeout(pollTimer));
  return { refresh, updateList };
}
