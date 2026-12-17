// Dates as ISO strings (YYYY-MM-DD) in local time, and their DD/MM/YYYY display form.
export function formatDateISO(dateObj) {
  const y = String(dateObj.getFullYear()).padStart(4, '0');
  const m = String(dateObj.getMonth() + 1).padStart(2, '0');
  const d = String(dateObj.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function formatDateDisplay(iso) {
  const [year, month, day] = iso.split('-');
  return `${day}/${month}/${year}`;
}

export function parseDateDisplay(value) {
  const text = value.trim();
  const match = /^(\d{1,2})\/(\d{1,2})\/(\d{4})$/.exec(text) || /^(\d{2})(\d{2})(\d{4})$/.exec(text);
  if (!match || match[3] === '0000') return '';
  const [, day, month, year] = match;
  const iso = `${year}-${month.padStart(2, '0')}-${day.padStart(2, '0')}`;
  const date = new Date(`${iso}T12:00:00`);
  return formatDateISO(date) === iso ? iso : '';
}

export function getOffsetDateISO(offsetDays) {
  const d = new Date();
  d.setDate(d.getDate() + offsetDays);
  return formatDateISO(d);
}
