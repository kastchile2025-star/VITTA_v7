import test from 'node:test';
import assert from 'node:assert/strict';
import { resetState, state } from '../assets/js/state.js';
import { getShoppingSections, getWeeklySpending, parsePackageSize, projectPantryCarryover, saveShoppingPrice } from '../assets/js/shopping.js';
import { applyPantryCarryover, getShoppingBudget, getShoppingPriceHistory, getShoppingWeek, isOldShoppingReference, savePantryQuantity, saveShoppingBudget, saveWeeklySpending } from '../assets/js/shopping-ledger.js';

const riceKey = 'Cereales y Legumbres__Arroz integral cocido__g';
const rice = { key: riceKey, name: 'Arroz integral cocido', qty: 900, unit: 'g' };
const getRice = () => getShoppingSections({ 'Cereales y Legumbres': [rice] });

test('la despensa descuenta el arroz en seco y guarda el excedente una vez por semana', () => {
  resetState();
  assert.deepEqual(projectPantryCarryover(getRice()), [], 'un producto pendiente no se considera comprado');
  state.shopping.checked[riceKey] = true;
  const carryover = projectPantryCarryover(getRice());
  assert.equal(carryover[0].quantity, 700);
  assert.equal(applyPantryCarryover('2026-12-07', carryover), true);
  assert.equal(applyPantryCarryover('2026-12-07', carryover), false);
  const bought = getRice()[0].items[0];
  assert.deepEqual([bought.needed, bought.available, bought.packages, bought.subtotal, bought.covered], [300, 700, 0, 0, true]);
});

test('los productos a granel y los envases descuentan stock en la unidad de compra', () => {
  resetState();
  const banana = { key: 'fruit__banana', name: 'Plátano', qty: 1000, unit: 'g' };
  const fish = { key: 'frozen__fish', name: 'Merluza apanada', qty: 2, plannedGrams: 750, packGrams: 500, unit: 'envases', price: 3990 };
  savePantryQuantity(banana.key, 250);
  savePantryQuantity(fish.key, 250);
  const [fruit, frozen] = getShoppingSections({ category: [banana, fish] })[0].items;
  assert.deepEqual([fruit.kg, fruit.subtotal], [0.75, 743]);
  assert.deepEqual([frozen.quantity, frozen.packages, frozen.subtotal, frozen.stockUnit], ['1 envase', 1, 3990, 'g']);
});

test('el gasto se guarda por lunes, el presupuesto es aparte y las referencias caducan a los 31 días', () => {
  resetState();
  assert.equal(getShoppingWeek('2026-12-13'), '2026-12-07');
  assert.equal(getShoppingWeek('2026-02-30'), '');
  assert.equal(saveShoppingBudget('100.000'), true);
  assert.equal(getShoppingBudget(), 100000);
  assert.equal(saveWeeklySpending('2026-12-11', '95.800', '2026-12-10'), false);
  assert.equal(saveWeeklySpending('2026-12-10', '95.800', '2026-12-10'), true);
  assert.equal(saveWeeklySpending('2026-12-07', '$96.000', '2026-12-10'), true);
  assert.deepEqual(getWeeklySpending(), [{ week: '2026-12-07', amount: 96000 }]);
  assert.equal(isOldShoppingReference('2026-12-10', '2027-01-09'), false);
  assert.equal(isOldShoppingReference('2026-12-10', '2027-01-10'), true);
  assert.equal(isOldShoppingReference(null, '2027-01-10'), false);
});

test('los precios manuales conservan histórico y los formatos de envases respetan sus unidades', () => {
  resetState();
  assert.equal(saveShoppingPrice(riceKey, '1.990'), true);
  assert.equal(saveShoppingPrice(riceKey, '2.100'), true);
  assert.equal(saveShoppingPrice(riceKey, '-2.300'), false);
  assert.equal(getShoppingPriceHistory(riceKey)[0].price, 2100);
  assert.equal(saveShoppingPrice(riceKey, ''), true);
  assert.equal(getRice()[0].items[0].price, 2090);
  assert.equal(getShoppingPriceHistory(riceKey)[0].price, 2100);
  assert.equal(parsePackageSize('1 L', 'ml'), 1000);
  assert.equal(parsePackageSize('1,5 kg', 'g'), 1500);
});
