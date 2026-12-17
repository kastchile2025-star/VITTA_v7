// Keep the latest successful save for each of the seven most recent saved dates.
const STORE = 'days';
let connection;

function openBackups() {
  connection ??= new Promise((resolve, reject) => {
    const request = indexedDB.open('vitta_daily_backups', 1);
    request.onupgradeneeded = () => request.result.createObjectStore(STORE, { keyPath: 'date' });
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  }).catch(error => {
    connection = undefined;
    throw error;
  });
  return connection;
}

export async function keepDailyBackup(date, snapshot) {
  const database = await openBackups();
  return new Promise((resolve, reject) => {
    const transaction = database.transaction(STORE, 'readwrite');
    const store = transaction.objectStore(STORE);
    store.put({ date, snapshot });
    const dates = store.getAllKeys();
    dates.onsuccess = () => {
      dates.result.slice(0, -7).forEach(day => store.delete(day));
    };
    transaction.oncomplete = resolve;
    transaction.onabort = () => reject(transaction.error);
  });
}

export async function listDailyBackupDates() {
  const database = await openBackups();
  return new Promise((resolve, reject) => {
    const request = database.transaction(STORE).objectStore(STORE).getAllKeys();
    request.onsuccess = () => resolve(request.result.reverse());
    request.onerror = () => reject(request.error);
  });
}

export async function readDailyBackup(date) {
  const database = await openBackups();
  return new Promise((resolve, reject) => {
    const request = database.transaction(STORE).objectStore(STORE).get(date);
    request.onsuccess = () => resolve(request.result?.snapshot);
    request.onerror = () => reject(request.error);
  });
}
