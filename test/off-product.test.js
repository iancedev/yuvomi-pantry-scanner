import test from 'node:test';
import assert from 'node:assert/strict';
import { suggestFromOff } from '../src/shared/off-product.js';

test('localized OFF name and explicit single package size', () => {
  const product = { product_name_it: '  Penne  rigate ', product_name: 'Penne', quantity: '500 g', product_quantity: 500, product_quantity_unit: 'g' };
  assert.deepEqual(suggestFromOff(product, 'it'), { name: 'Penne rigate', quantity: 500, unit: 'g' });
  assert.deepEqual(suggestFromOff(product, 'en'), { name: 'Penne', quantity: 500, unit: 'g' });
});

test('metric units are converted conservatively and decimal commas work', () => {
  assert.deepEqual(suggestFromOff({ quantity: '33 cl' }), { quantity: 330, unit: 'ml' });
  assert.deepEqual(suggestFromOff({ quantity: '1,5 l' }), { quantity: 1.5, unit: 'l' });
  assert.deepEqual(suggestFromOff({ quantity: '1 kg', product_quantity: 1000, product_quantity_unit: 'g' }), { quantity: 1, unit: 'kg' });
  assert.deepEqual(suggestFromOff({ product_quantity: '250', product_quantity_unit: 'ml' }), { quantity: 250, unit: 'ml' });
});

test('unknown, variable, ambiguous, conflicting and unsupported formats are not guessed', () => {
  for (const product of [null, { brands: 'Brand' }, { quantity: '6 x 330 ml', product_quantity: 1980, product_quantity_unit: 'ml' },
    { quantity: '~500g' }, { quantity: '100–500 g' }, { quantity: '0 g' }, { quantity: '1 oz' },
    { quantity: '1 mg' }, { quantity: '500g', product_quantity: 250, product_quantity_unit: 'g' },
    { quantity: '1000001 g' }, { quantity: '500g', product_quantity: 500, product_quantity_unit: 'ml' }]) {
    assert.deepEqual(suggestFromOff(product), {});
  }
});
