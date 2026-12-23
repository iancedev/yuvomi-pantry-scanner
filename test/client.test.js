import test from 'node:test';
import assert from 'node:assert/strict';
import { createCamera } from '../src/client/camera.js';
import { lookupProduct } from '../src/client/lookup.js';

const barcode = '4006381333931';
test('valid lookup is same-origin, uses no cache and creates only a validated suggestion', async () => {
  const result = await lookupProduct(barcode, 'it', { fetchImpl: async (url, opts) => {
    assert.equal(url, '/api/extensions/pantry-scanner/lookup?barcode=4006381333931&locale=it');
    assert.equal(opts.credentials, 'same-origin');
    assert.equal(opts.redirect, 'error');
    return Response.json({ barcode, source: 'off', suggestion: { name: 'Pasta', unit: 'g', quantity: 500 } });
  } });
  assert.equal(result.state, 'off');
  assert.deepEqual(result.result, { version: 1, barcode, source: 'off', remember: false, name: 'Pasta', quantity: 500, unit: 'g' });
});

test('bad input, permission rejection, outage and untrusted prefill', async () => {
  const fail = async () => { assert.fail('Unexpected fetch'); };
  assert.deepEqual(await lookupProduct('123', 'it', { fetchImpl: fail }), { state: 'invalid' });
  assert.deepEqual(await lookupProduct(barcode, 'it', { fetchImpl: async () => Response.json({}, { status: 403 }) }), { state: 'denied' });
  assert.equal((await lookupProduct(barcode, 'it', { fetchImpl: async () => Response.json({}, { status: 503 }) })).state, 'unavailable');
  assert.equal((await lookupProduct(barcode, 'it', { fetchImpl: async () => Response.json({ barcode, source: 'off', suggestion: { expires_on: '2027-01-01' } }) })).state, 'unavailable');
});

function cameraFixture(overrides = {}) {
  const video = { srcObject: null };
  let stopped = 0;
  let stopControls = 0;
  let callback;
  const stream = { getTracks: () => [{ stop: () => stopped++ }] };
  const controls = { stop: () => stopControls++ };
  const controller = new AbortController();
  const states = [];
  const codes = [];
  const camera = createCamera({
    video, signal: controller.signal, onState: (state) => states.push(state), onCode: (code) => codes.push(code),
    mediaDevices: { getUserMedia: async (constraints) => {
      assert.equal(constraints.audio, false);
      assert.equal(constraints.video.facingMode.ideal, 'environment');
      return stream;
    } },
    createReader: () => ({ decodeFromStream: async (s, v, cb) => {
      assert.equal(s, stream);
      assert.equal(v, video);
      callback = cb;
      return controls;
    } }), ...overrides,
  });
  return { camera, controller, states, codes, stream, controls, get stopped() { return stopped; }, get stopControls() { return stopControls; },
    frame: (text) => callback({ getText: () => text }, null, controls) };
}

test('camera accepts only first valid frame and stops stream', async () => {
  const f = cameraFixture();
  await f.camera.start();
  f.frame('123');
  assert.deepEqual(f.codes, []);
  f.frame(barcode);
  f.frame(barcode);
  assert.deepEqual(f.codes, [barcode]);
  assert.ok(f.stopped > 0);
  assert.ok(f.stopControls > 0);
});

test('permission prompt resolving after page abort immediately stops late stream', async () => {
  let resolve;
  const f = cameraFixture({ mediaDevices: { getUserMedia: () => new Promise((r) => { resolve = r; }) } });
  const start = f.camera.start();
  f.controller.abort();
  resolve(f.stream);
  await start;
  assert.equal(f.stopped, 1);
  assert.deepEqual(f.codes, []);
});

test('camera permission denial keeps error state and can retry', async () => {
  const f = cameraFixture({ mediaDevices: { getUserMedia: async () => { throw new Error('denied'); } } });
  await f.camera.start();
  assert.equal(f.states.at(-1), 'error');
  await f.camera.start();
  assert.equal(f.states.at(-1), 'error');
});
