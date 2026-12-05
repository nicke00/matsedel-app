// Kör: node --test tests/*.test.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import { proteinType } from '../nutrition.js';

const R = (...rows) => ({ ingredients: rows.map(([amount, unit, name]) => ({ amount, unit, name })) });

const cases = [
  ['Biff Stroganoff', 'nöt', R([500, 'g', 'Oxfilé'], [1, 'st', 'Gul lök'], [2, 'dl', 'Grädde'], [2, 'msk', 'Tomatpuré'], [1, 'msk', 'Dijonsenap'])],
  ['Entrecôte med bearnaise', 'nöt', R([600, 'g', 'Entrecôte'], [800, 'g', 'Potatis'], [2, 'dl', 'Bearnaisesås'])],
  ['Högrevsgryta', 'nöt', R([1, 'kg', 'Högrev'], [2, 'st', 'Morötter'], [5, 'dl', 'Vatten'], [1, 'st', 'Köttbuljongtärning'])],
  ['Lammstek', 'nöt', R([1.5, 'kg', 'Lammstek'], [4, 'st', 'Vitlöksklyftor'], [1, 'msk', 'Rosmarin'])],
  ['Älggryta', 'nöt', R([800, 'g', 'Älgkött'], [200, 'g', 'Svamp'], [3, 'dl', 'Grädde'])],
  ['Ugnsstekt fläskkarré', 'fläsk', R([1, 'kg', 'Fläskkarré'], [1, 'kg', 'Potatis'], [2, 'dl', 'Grädde'])],
  ['Pasta carbonara', 'fläsk', R([400, 'g', 'Spaghetti'], [150, 'g', 'Bacon'], [3, 'st', 'Ägg'], [1, 'dl', 'Parmesan'])],
  ['Korv Stroganoff', 'fläsk', R([600, 'g', 'Falukorv'], [1, 'st', 'Gul lök'], [3, 'dl', 'Matlagningsgrädde'], [4, 'dl', 'Ris'])],
  ['Revbensspjäll', 'fläsk', R([1.5, 'kg', 'Revbensspjäll'], [1, 'dl', 'BBQ-sås'])],
  ['Köttbullar', 'färs', R([500, 'g', 'Blandfärs'], [1, 'st', 'Ägg'], [0.5, 'dl', 'Ströbröd'])],
  ['Kycklinggryta', 'kyckling', R([600, 'g', 'Kycklinglårfilé'], [2, 'dl', 'Kokosmjölk'], [1, 'msk', 'Kycklingfond'])],
  ['Laxpasta', 'fisk', R([400, 'g', 'Laxfilé'], [400, 'g', 'Pasta'], [2, 'dl', 'Crème fraiche'])],
  ['Räksmörgås', 'fisk', R([300, 'g', 'Skalade räkor'], [4, 'skivor', 'Bröd'], [2, 'st', 'Ägg'])],
  ['Vegetarisk lasagne', 'vego', R([3, 'dl', 'Röda linser'], [1, 'burk', 'Krossade tomater'], [200, 'g', 'Riven ost'], [250, 'g', 'Lasagneplattor'])],
  ['Halloumiwok', 'vego', R([200, 'g', 'Halloumi'], [300, 'g', 'Nudlar'], [1, 'msk', 'Soja'])],
];

for (const [name, want, r] of cases) {
  test(`${name} → ${want}`, () => assert.equal(proteinType(r), want));
}

test('valt protein vinner över gissningen', () => {
  assert.equal(proteinType({ ...cases[0][2], protein: 'vego' }), 'vego');
});
