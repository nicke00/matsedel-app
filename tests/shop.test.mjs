// Kör: node --test tests/*.test.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import { shopInfo, estimateKcal } from '../nutrition.js';
import { mergeIngredients } from '../ingredients.js';

const merge = (...rows) => mergeIngredients(rows.map(([amount, unit, name, recipe = 'R']) => ({ amount, unit, name, recipe })), shopInfo);
const names = (out) => out.map((o) => o.name.toLowerCase()).sort();

test('lökpulver blir aldrig bakpulver', () => {
  const out = merge([1, 'tsk', 'Lökpulver', 'Curry'], [2, 'tsk', 'Bakpulver', 'Kaka']);
  assert.deepEqual(names(out), ['bakpulver', 'lökpulver']);
});

test('olika pulver hålls isär och behåller sitt namn', () => {
  const out = merge([1, 'tsk', 'Vitlökspulver'], [1, 'tsk', 'Chilipulver'], [1, 'tsk', 'Kryddpulver'], [1, 'tsk', 'Bakpulver'], [1, 'tsk', 'Lökpulver']);
  assert.deepEqual(names(out), ['bakpulver', 'chilipulver', 'kryddpulver', 'lökpulver', 'vitlökspulver']);
});

test('kött- och kycklingbuljong slås inte ihop', () => {
  const out = merge([1, 'st', 'Köttbuljongtärning', 'Köttfärssås'], [1, 'st', 'Kycklingbuljongtärning', 'Curry']);
  assert.equal(out.length, 2);
});

test('samma buljongtärning slås ihop', () => {
  const out = merge([1, 'st', 'Buljongtärning', 'A'], [2, 'st', 'buljongtärningar', 'B']);
  assert.equal(out.length, 1);
  assert.equal(out[0].amount, 3);
});

test('vispgrädde och matlagningsgrädde är olika varor', () => {
  const out = merge([3, 'dl', 'Vispgrädde'], [2, 'dl', 'Matlagningsgrädde']);
  assert.deepEqual(names(out), ['matlagningsgrädde', 'vispgrädde']);
});

test('matgrädde räknas som matlagningsgrädde', () => {
  const out = merge([2, 'dl', 'Matlagningsgrädde'], [1, 'dl', 'matgrädde']);
  assert.equal(out.length, 1);
  assert.equal(out[0].amount, 3);
});

test('böjningar slås ihop: tomat och tomater, morot och morötter', () => {
  assert.equal(merge([2, 'st', 'Tomat'], [3, 'st', 'Tomater']).length, 1);
  assert.equal(merge([2, 'st', 'Morot'], [1, 'st', 'Morötter']).length, 1);
});

test('kcal fungerar fortfarande för vanliga recept', () => {
  const e = estimateKcal({ servings: 4, ingredients: [{ amount: 600, unit: 'g', name: 'Kycklingfilé' }, { amount: 2, unit: 'dl', name: 'Matlagningsgrädde' }, { amount: 4, unit: 'dl', name: 'Ris' }, { amount: 1, unit: 'tsk', name: 'Lökpulver' }] });
  assert.ok(e && e.perPortion > 300 && e.perPortion < 800, JSON.stringify(e));
});
