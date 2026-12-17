// Local CLP price history, spending totals and pantry quantities.
import { formatDateISO } from './dates.js';
import { state } from './state.js';

export const MAX_SHOPPING_PRICE = 10000000;
export const MAX_PANTRY_QUANTITY = 1000000;

function ledgerMap(value) {
  return value && typeof value === 'object' && !Array.isArray(value) ? value : {};
}

function isPrice(value) {
  return Number.isSafeInteger(value) && value >= 0 && value <= MAX_SHOPPING_PRICE;
}

export function parseShoppingAmount(value) {
  const text = String(value ?? '').trim();
  if (!text) return null;
  if (!/^\$?\s*\d+(?:\.\d{3})*$/.test(text)) return NaN;
  const amount = Number(text.replace(/\D/g, ''));
  return isPrice(amount) ? amount : NaN;
}

function parseISODate(date) {
  if (typeof date !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(date)) return null;
  const parsed = new Date(`${date}T00:00:00Z`);
  return !Number.isNaN(parsed.getTime()) && parsed.toISOString().slice(0, 10) === date ? parsed : null;
}

export function getShoppingWeek(date = formatDateISO(new Date())) {
  const day = parseISODate(date);
  if (!day) return '';
  day.setUTCDate(day.getUTCDate() - (day.getUTCDay() + 6) % 7);
  return day.toISOString().slice(0, 10);
}

export function isOldShoppingReference(date, today = formatDateISO(new Date())) {
  const observed = parseISODate(date);
  const now = parseISODate(today);
  return Boolean(observed && now && (now - observed) / 86400000 > 30);
}

export function recordShoppingPrice(key, price, productUrl, date = formatDateISO(new Date())) {
  const history = ledgerMap(state.shopping.priceHistory);
  const entries = ledgerMap(Object.hasOwn(history, key) ? history[key] : null);
  state.shopping.priceHistory = {
    ...history, [key]: { ...entries, [`${date}|${productUrl}`]: { date, price, productUrl } }
  };
}

export function getShoppingPriceHistory(key) {
  const history = ledgerMap(state.shopping.priceHistory);
  const entries = ledgerMap(Object.hasOwn(history, key) ? history[key] : null);
  return Object.values(entries)
    .filter(entry => entry && parseISODate(entry.date) && isPrice(entry.price) && typeof entry.productUrl === 'string')
    .sort((a, b) => b.date.localeCompare(a.date));
}

export function getShoppingBudget() {
  return isPrice(state.shopping.weeklyBudget) ? state.shopping.weeklyBudget : null;
}

export function saveShoppingBudget(value) {
  const amount = parseShoppingAmount(value);
  if (Number.isNaN(amount)) return false;
  state.shopping.weeklyBudget = amount;
  return true;
}

export function getWeeklySpending() {
  return Object.entries(ledgerMap(state.shopping.spending))
    .filter(([week, amount]) => week === getShoppingWeek(week) && isPrice(amount))
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([week, amount]) => ({ week, amount }));
}

export function saveWeeklySpending(date, value, today = formatDateISO(new Date())) {
  const week = getShoppingWeek(date);
  const amount = parseShoppingAmount(value);
  if (!week || date > today || amount === null || Number.isNaN(amount)) return false;
  state.shopping.spending = { ...ledgerMap(state.shopping.spending), [week]: amount };
  return true;
}

export function getPantryQuantity(key) {
  const stock = ledgerMap(state.shopping.inventory);
  const quantity = Object.hasOwn(stock, key) ? stock[key] : 0;
  return Number.isSafeInteger(quantity) && quantity >= 0 && quantity <= MAX_PANTRY_QUANTITY ? quantity : 0;
}

export function savePantryQuantity(key, quantity) {
  if (!Number.isSafeInteger(quantity) || quantity < 0 || quantity > MAX_PANTRY_QUANTITY) return false;
  state.shopping.inventory = { ...ledgerMap(state.shopping.inventory), [key]: quantity };
  return true;
}

export function isPantrySettled(week) {
  return ledgerMap(state.shopping.pantrySettlements)[week] === true;
}

export function applyPantryCarryover(week, rows) {
  if (!week || week !== getShoppingWeek(week) || isPantrySettled(week) || !rows.length) return false;
  if (!rows.every(row => Number.isSafeInteger(row.quantity) && row.quantity >= 0 && row.quantity <= MAX_PANTRY_QUANTITY)) return false;
  const quantities = Object.fromEntries(rows.map(({ key, quantity }) => [key, quantity]));
  state.shopping.inventory = { ...ledgerMap(state.shopping.inventory), ...quantities };
  state.shopping.pantrySettlements = { ...ledgerMap(state.shopping.pantrySettlements), [week]: true };
  return true;
}
