// Kör: node --test tests/*.test.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import { splitIngredientName, shopName } from '../tidy.js';
import { shopInfo } from '../nutrition.js';

test('kommentar efter komma och inom parentes tas bort från varunamnet', () => {
  assert.equal(shopName('champagnevinäger, några droppa att smaka av med (eller vitvinsvinäger)'), 'Champagnevinäger');
  assert.equal(shopName('grönsaksbuljong (vatten och buljongtärningar eller fond)'), 'Grönsaksbuljong');
  assert.equal(shopName('falukorv, nerdelat'), 'Falukorv');
  assert.equal(shopName('parmesan, riven'), 'Parmesan');
  assert.equal(shopName('smör, rumsvarmt'), 'Smör');
});

test('stor bokstav först, resten små', () => {
  assert.equal(shopName('Gul Lök'), 'Gul lök');
  assert.equal(shopName('chipotlepasta'), 'Chipotlepasta');
  assert.equal(shopName('KETCHUP'), 'Ketchup');
});

test('tillagningsord i början tas bort i inköpslistan, men inte produktnamn', () => {
  assert.equal(shopName('finhackad persilja'), 'Persilja');
  assert.equal(shopName('Krossade tomater'), 'Krossade tomater');
});

test('flera varor på samma rad utan mängd delas upp', () => {
  assert.deepEqual(splitIngredientName('bröd , stekt bacon, finhackad persilja', null).items, ['Bröd', 'Bacon', 'Persilja']);
  assert.equal(splitIngredientName('falukorv, nerdelat', 600).items, null);
});

test('importstädning behåller kommentaren som anteckning', () => {
  assert.deepEqual(splitIngredientName('falukorv, nerdelat', 600), { name: 'Falukorv', note: 'nerdelat', items: null });
});

test('städningen ändrar inte de strängare matchningsreglerna', () => {
  assert.equal(shopInfo(shopName('lökpulver')), null);
  assert.equal(shopInfo(shopName('Bakpulver')).key, 'bakpulver');
});
