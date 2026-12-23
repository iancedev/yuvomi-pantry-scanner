import test from 'node:test';
import assert from 'node:assert/strict';
import { normalizeBarcode } from '../src/shared/barcode.js';

test('valid EAN-13, EAN-8, and UPC-A remain strings', () => {
  assert.equal(normalizeBarcode('4006381333931'), '4006381333931');
  assert.equal(normalizeBarcode('96385074'), '96385074');
  assert.equal(normalizeBarcode('034000470693'), '0034000470693');
  assert.equal(normalizeBarcode('  0034000470693\n'), '0034000470693');
  assert.equal(normalizeBarcode('0000096385074'), '96385074');
});

test('leading zeroes in GTIN-8 are retained', () => {
  assert.equal(normalizeBarcode('01234565'), '01234565');
});

test('incorrect checksum, unsupported formats and malformed input are rejected', () => {
  for (const bad of [4006381333931, null, {}, '', '4006381333932', '96385075', '034000470694',
    '00000000', '1234567', '00000000000000', '4006381 333931', '400638133393a', '１２３４５６７８']) {
    assert.equal(normalizeBarcode(bad), null, String(bad));
  }
});
