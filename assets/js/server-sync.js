// Keeps the app's data in the local VITTA server too, so every browser that opens VITTA on this computer
// sees the same diary, menu and list. Without the server API (a copy of the page served another way)
// VITTA keeps working with this browser's storage only. No DOM access: the page passes its callbacks.
import { adoptServerState, STORAGE_KEY } from './state.js';

const API = '/api/state';
export const SERVER_BASE_KEY = `${STORAGE_KEY}_servidor`;

let revision = 0; // The server revision this browser saw last.
let baseText = null; // That revision's data: the base for combining changes from both sides.
let pending = null; // The newest data waiting to be sent.
let sendScheduled = false;
let chain = Promise.resolve();
let hooks = { persist: () => null, changed: () => {}, status: () => {} };

// Reading and sending never overlap, so each answer is combined with the data it was based on.
function exclusive(task) {
  const run = chain.then(task, task);
  chain = run.catch(() => {});
  return run;
}

function remember(nextRevision, text) {
  revision = nextRevision;
  baseText = text;
  try {
    localStorage.setItem(SERVER_BASE_KEY, JSON.stringify({ revision, text }));
  } catch { /* Without the saved base, the next session combines both copies again. */ }
}

async function call(body) {
  const init = { cache: 'no-store', signal: AbortSignal.timeout(10000) };
  if (body !== undefined) Object.assign(init, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body });
  const reply = await fetch(API, init);
  if (!reply.headers.get('content-type')?.includes('application/json')) throw new Error('Sin servidor de VITTA.');
  const data = await reply.json();
  if (!reply.ok) throw new Error(data.error || 'No se pudieron compartir los datos.');
  return data;
}

// options.persist() saves this page's data in the browser and returns its text (or null).
// options.changed() shows data that arrived from another browser.
// options.status(connected, message) reports whether the data is being shared.
export function setupServerSync(options) {
  hooks = { ...hooks, ...options };
  try {
    const saved = JSON.parse(localStorage.getItem(SERVER_BASE_KEY));
    if (Number.isSafeInteger(saved?.revision) && saved.revision >= 0 && typeof saved.text === 'string') {
      revision = saved.revision;
      baseText = saved.text;
    }
  } catch { /* Start without a base: the first sync combines both copies. */ }
}

function adopt(serverRevision, serverState) {
  const text = JSON.stringify(serverState);
  adoptServerState(text, baseText);
  remember(serverRevision, text);
  hooks.changed();
}

// Brings in what other browsers saved. Returns true when this page's data changed.
export function pullServerState() {
  return exclusive(async () => {
    let data;
    try {
      data = await call();
    } catch (error) {
      hooks.status(false, error.message);
      return false;
    }
    hooks.status(true);
    const changed = Boolean(data.state) && (data.revision !== revision || baseText === null);
    if (changed) adopt(data.revision, data.state);
    // Changes made while the server was unreachable, or the first copy for this computer.
    const snapshot = hooks.persist();
    if (snapshot && snapshot !== baseText) queueServerSave(snapshot);
    return changed;
  });
}

// Sends the data just saved in this browser. Several quick saves send only the newest.
export function queueServerSave(snapshot) {
  pending = snapshot;
  if (sendScheduled) return;
  sendScheduled = true;
  void exclusive(async () => {
    sendScheduled = false;
    for (let attempt = 0; pending !== null && attempt < 5; attempt++) {
      const text = pending;
      pending = null;
      if (text === baseText) continue;
      let reply;
      try {
        reply = await call(`{"baseRevision":${revision},"state":${text}}`);
      } catch (error) {
        pending ??= text; // Sent again with the next save or when the page is shown again.
        hooks.status(false, error.message);
        return;
      }
      hooks.status(true);
      if (!reply.conflict) {
        remember(reply.revision, text);
        continue;
      }
      // Another browser saved first: combine its data with this page's and send the result.
      adopt(reply.revision, reply.state);
      pending = hooks.persist() ?? text;
    }
  });
}

// For the tests: forget the server copy this page saw.
export function resetServerSync() {
  revision = 0;
  baseText = null;
  pending = null;
  sendScheduled = false;
  chain = Promise.resolve();
  hooks = { persist: () => null, changed: () => {}, status: () => {} };
}
