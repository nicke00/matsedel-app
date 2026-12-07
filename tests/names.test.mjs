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
  assert.notEqual(shopInfo(shopName('lökpulver'))?.key, 'bakpulver');
  assert.equal(shopInfo(shopName('Bakpulver')).key, 'bakpulver');
});

import { normalizeIngredient, parseIngredientLine, mergeIngredients } from '../ingredients.js';
import { ingredientHeading } from '../tidy.js';

test('"Port ris" blir ris i gram och slås ihop med gram', () => {
  const a = normalizeIngredient({ amount: 4, unit: '', name: 'Port ris' });
  assert.deepEqual([a.amount, a.unit, a.name], [280, 'g', 'ris']);
  const b = normalizeIngredient(parseIngredientLine('4 portioner ris'));
  assert.equal(b.unit, 'g');
  const out = mergeIngredients([{ ...a, recipe: 'A' }, { amount: 300, unit: 'g', name: 'ris', recipe: 'B' }], shopInfo);
  assert.equal(out.length, 1);
  assert.equal(out[0].unit, 'g');
});

test('rubriker är inga varor', () => {
  for (const h of ['Till servering', 'Sås', 'Topping', 'Garnering', 'Tillbehör', 'Marinad', 'Till servering:', 'Fyllning:']) assert.ok(ingredientHeading({ amount: null, name: h }), h);
  assert.equal(ingredientHeading({ amount: null, name: 'Till servering' }).optional, true);
  assert.equal(ingredientHeading({ amount: null, name: 'Sås' }).optional, false);
  assert.equal(ingredientHeading({ amount: null, name: 'Salt' }), null);
  assert.equal(ingredientHeading({ amount: 2, name: 'Sås' }), null);
});

test('enhetsförkortningar tolkas', () => {
  for (const [line, unit] of [['2 st lök', 'st'], ['3 klyftor vitlök', 'klyfta'], ['1 nypa salt', 'nypa'], ['1 skvätt citron', 'skvätt'], ['1 burk kikärtor', 'förp'], ['2 förp grädde', 'förp'], ['4 port ris', 'port']]) {
    assert.equal(parseIngredientLine(line).unit, unit, line);
  }
});

test('registret känner igen vanliga varor', () => {
  for (const n of ['västerbottensost', 'pinjenötter', 'sambal oelek', 'tahini', 'grönsaksbuljong', 'haricots verts', 'soltorkade tomater', 'halloumi', 'kalkonfilé', 'chorizo', 'gnocchi', 'risnudlar', 'sötpotatis', 'cottage cheese']) assert.ok(shopInfo(n), n);
});

import { isSaltOrPepper } from '../tidy.js';
test('salt och peppar filtreras, andra kryddor inte', () => {
  for (const n of ['Salt', 'peppar', 'Salt och peppar', 'salt & peppar', 'Svartpeppar', 'nymalen svartpeppar', 'Havssalt', 'flingsalt', 'Vitpeppar', 'salt, efter smak', 'Salt och svartpeppar']) assert.ok(isSaltOrPepper(n), n);
  for (const n of ['Citronpeppar', 'Kryddpeppar', 'Cayennepeppar', 'Örtsalt', 'Saltgurka', 'Paprika', 'Rosépeppar', 'salt pasta', 'Lakritssalt']) assert.equal(isSaltOrPepper(n), false, n);
});
