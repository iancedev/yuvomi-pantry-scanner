import test from 'node:test';
import assert from 'node:assert/strict';
import { validateResult, nativePrefill, associationAfterCreate, normalizePackQuantity } from '../src/shared/contract.js';
import { HANDOFF_KEYS, HANDOFF_TTL_MS, startLaunch, pendingLaunch, submitResult, consumeResult, cancelLaunch } from '../src/shared/handoff.js';

const valid = { version: 1, barcode: '4006381333931', source: 'off', remember: true, name: 'Pasta', quantity: 500, unit: 'g' };
const unknown = { version: 1, barcode: '96385074', source: 'unknown', remember: false };
const id = '12345678-1234-4321-9876-123456789abc';
class Storage {
  #map = new Map();
  getItem(key) { return this.#map.get(key) ?? null; }
  setItem(key, value) { this.#map.set(key, String(value)); }
  removeItem(key) { this.#map.delete(key); }
}

test('known and unknown barcodes produce native prefill without write fields', () => {
  assert.deepEqual(nativePrefill(valid), { name: 'Pasta', quantity: 500, unit: 'g' });
  assert.deepEqual(nativePrefill(unknown), {});
  assert.deepEqual(nativePrefill({ ...unknown, unit: 'pcs' }), { unit: 'pcs' });
  assert.equal(validateResult({ ...valid, expires_on: '2027-01-01' }), null);
  assert.equal(validateResult({ ...valid, min_quantity: 5 }), null);
});

test('bad version, source, permission flag, name, unit or quantity fail closed', () => {
  for (const bad of [null, [], { ...valid, version: 2 }, { ...valid, barcode: 4006381333931 },
    { ...valid, source: 'other' }, { ...valid, remember: 'true' }, { ...valid, name: '' },
    { ...valid, name: 'a'.repeat(201) }, { ...valid, unit: 'oz' }, { ...valid, quantity: '500' },
    { ...valid, quantity: NaN }, { ...valid, quantity: 0 }, { ...valid, quantity: 1_000_001 },
    { ...unknown, quantity: 500 }]) {
    assert.equal(validateResult(bad), null);
  }
  assert.equal(normalizePackQuantity(1.235), 1.24);
  assert.equal(normalizePackQuantity(0.001), null);
});

test('local association uses confirmed data only and requires explicit opt-in', () => {
  const saved = { id: 8, product_id: 3, name: 'Corrected pasta', unit: 'kg', quantity: 0.5,
    expires_on: '2027-01-01', notes: 'private', min_quantity: 100, location_id: 4 };
  assert.deepEqual(associationAfterCreate(valid, saved), { barcode: valid.barcode, name: 'Corrected pasta', unit: 'kg', quantity: 0.5 });
  assert.equal(associationAfterCreate({ ...valid, remember: false }, saved), null);
  assert.equal(associationAfterCreate(valid, null), null);
  assert.equal(associationAfterCreate(valid, { ...saved, unit: 'invalid' }), null);
  assert.deepEqual(associationAfterCreate(valid, { ...saved, quantity: 0 }), { barcode: valid.barcode, name: 'Corrected pasta', unit: 'kg', quantity: null });
});

test('successful handoff is tied to a launch, user and tab and consumed once', () => {
  const storage = new Storage();
  assert.equal(pendingLaunch(storage, 1, 1000), null);
  assert.equal(submitResult(storage, 1, valid, 1000), false);
  startLaunch(storage, 1, { now: 1000, requestId: id });
  assert.equal(submitResult(storage, 2, valid, 1010), false);
  assert.equal(submitResult(storage, 1, valid, 1010), true);
  assert.equal(submitResult(storage, 1, unknown, 1020), false);
  assert.deepEqual(consumeResult(storage, 1, 1030), valid);
  assert.equal(consumeResult(storage, 1, 1040), null);
  assert.equal(storage.getItem(HANDOFF_KEYS.launch), null);
  assert.equal(storage.getItem(HANDOFF_KEYS.result), null);
});

test('expired, cancelled, mismatched and malformed results never open the form', () => {
  const storage = new Storage();
  for (const mode of ['expired', 'cancelled', 'wrong-user', 'malformed', 'mismatched-id', 'future']) {
    startLaunch(storage, 1, { now: 1000, requestId: id });
    submitResult(storage, 1, valid, 1010);
    if (mode === 'cancelled') cancelLaunch(storage);
    if (mode === 'malformed') storage.setItem(HANDOFF_KEYS.result, '{');
    if (mode === 'mismatched-id') {
      const envelope = JSON.parse(storage.getItem(HANDOFF_KEYS.result));
      storage.setItem(HANDOFF_KEYS.result, JSON.stringify({ ...envelope, requestId: 'other' }));
    }
    const now = mode === 'future' ? 999 : mode === 'expired' ? 1000 + HANDOFF_TTL_MS : 1020;
    assert.equal(consumeResult(storage, mode === 'wrong-user' ? 2 : 1, now), null, mode);
    assert.equal(storage.getItem(HANDOFF_KEYS.result), null);
  }
  startLaunch(storage, 1, { now: 1000, requestId: id });
  assert.equal(submitResult(storage, 1, valid, 1000 + HANDOFF_TTL_MS), false);
});

test('blocked storage fails gracefully', () => {
  const storage = { getItem() { throw Error('denied'); }, setItem() { throw Error('denied'); }, removeItem() { throw Error('denied'); } };
  assert.equal(startLaunch(storage, 1, { requestId: id }), null);
  assert.equal(submitResult(storage, 1, valid), false);
  assert.equal(consumeResult(storage, 1), null);
  assert.equal(cancelLaunch(storage), false);
});
