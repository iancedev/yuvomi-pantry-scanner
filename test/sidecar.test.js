import test from 'node:test';
import assert from 'node:assert/strict';
import { once } from 'node:events';
import { createCatalog } from '../src/server/catalog.js';
import { createLookup } from '../src/server/off.js';
import { createAuthenticator, createCsrf, PREFIX, CSRF_COOKIE, CSRF_HEADER } from '../src/server/auth.js';
import { createScannerServer } from '../src/server/app.js';

const barcode = '4006381333931';
const publicOrigin = 'https://yuvomi.example';
const internalOrigin = 'http://yuvomi:3000';
const json = (body, status = 200) => Response.json(body, { status });
const manifest = { id: 'pantry-scanner', enabled: true, status: 'enabled', capabilities: {
  permissionModuleKey: 'ext:pantry-scanner', apiPrefix: PREFIX,
} };
const product = { code: barcode, product_name_it: 'Farina', quantity: '500 g' };
const association = { name: 'Farina 00', unit: 'g', quantity: 500 };

function mockYuvomi({ modules = [manifest], permission = 'write', pantry = permission, status = 200, calls = [] } = {}) {
  return async (url, opts) => {
    calls.push({ url, opts });
    if (status !== 200) return json({}, status);
    assert.equal(opts.headers.cookie, 'yuvomi.sid=session1');
    assert.equal(opts.redirect, 'error');
    if (url === internalOrigin + '/api/v1/modules') return json({ data: modules });
    if (url === internalOrigin + '/api/v1/auth/me') {
      return json({ user: { id: 1 }, permissions: { modules: { pantry, 'ext:pantry-scanner': permission } } });
    }
    assert.fail('Unexpected internal URL');
  };
}

test('authorized sessions require installed enabled extension and both permissions', async () => {
  const calls = [];
  const auth = createAuthenticator({ internalOrigin, fetchImpl: mockYuvomi({ calls }) });
  assert.equal(await auth('session1', true), 1);
  assert.equal(calls.length, 2);
  assert.equal(await createAuthenticator({ internalOrigin, fetchImpl: mockYuvomi({ permission: 'read' }) })('session1'), 1);
  for (const options of [{ permission: 'read' }, { pantry: 'none' }, { modules: [] }, { modules: [{ ...manifest, enabled: false }] }]) {
    const deny = createAuthenticator({ internalOrigin, fetchImpl: mockYuvomi(options) });
    await assert.rejects(deny('session1', true), { status: 403 });
  }
  await assert.rejects(createAuthenticator({ internalOrigin, fetchImpl: mockYuvomi({ status: 401 }) })('session1'), { status: 401 });
});

test('CSRF token is session-bound, origin-bound, signed and expires', () => {
  let time = 1000000;
  const csrf = createCsrf({ publicOrigin, now: () => time });
  const { token, cookie } = csrf.issue('session1');
  assert.match(cookie, /Secure; HttpOnly; SameSite=Strict/);
  const headers = { origin: publicOrigin, cookie: CSRF_COOKIE + '=' + token, [CSRF_HEADER]: token };
  csrf.check({ headers }, 'session1');
  assert.throws(() => csrf.check({ headers }, 'session2'), { code: 'csrf_invalid' });
  assert.throws(() => csrf.check({ headers: { ...headers, origin: 'https://other.example' } }, 'session1'), { code: 'origin_invalid' });
  assert.throws(() => csrf.check({ headers: { ...headers, [CSRF_HEADER]: 'bad' } }, 'session1'), { code: 'csrf_invalid' });
  time += 900001;
  assert.throws(() => csrf.check({ headers }, 'session1'), { code: 'csrf_invalid' });
});

test('local catalog canonicalizes UPC and rejects extra fields and bad quantities', () => {
  const catalog = createCatalog({ directory: ':memory:' });
  try {
    assert.equal(catalog.remember('036000291452', association).barcode, '0036000291452');
    assert.deepEqual(catalog.find('0036000291452'), association);
    assert.equal(catalog.remember(barcode, { ...association, quantity: '500' }), null);
    assert.equal(catalog.remember(barcode, { ...association, expiry_date: '2027-01-01' }), null);
    assert.equal(catalog.remember(barcode, { ...association, quantity: null }).quantity, null);
    assert.deepEqual(catalog.find(barcode), { name: association.name, unit: association.unit });
  } finally { catalog.close(); }
});

test('lookup deduplicates, caches and prefers confirmed household records; no session to OFF', async () => {
  let time = 1000;
  const catalog = createCatalog({ directory: ':memory:', now: () => time });
  let calls = 0;
  const lookup = createLookup({ catalog, now: () => time, fetchImpl: async (url, opts) => {
    calls++;
    assert.equal(new URL(url).origin, 'https://world.openfoodfacts.org');
    assert.match(url, /\/api\/v2\/product\/4006381333931\?/);
    assert.deepEqual(Object.keys(opts.headers).sort(), ['accept', 'user-agent']);
    return json({ status: 1, product });
  } });
  try {
    const [a, b] = await Promise.all([lookup(barcode, 'it'), lookup(barcode, 'it')]);
    assert.deepEqual(a, b);
    assert.deepEqual(a, { barcode, source: 'off', suggestion: { name: 'Farina', quantity: 500, unit: 'g' } });
    assert.equal(calls, 1);
    await lookup(barcode, 'it');
    assert.equal(calls, 1);
    time += 7 * 86400000 + 1;
    await lookup(barcode, 'it');
    assert.equal(calls, 2);
    catalog.remember(barcode, association);
    assert.deepEqual(await lookup(barcode, 'it'), { barcode, source: 'local', suggestion: association });
    assert.equal(calls, 2);
  } finally { catalog.close(); }
});

test('unknowns are cached; upstream outages are not unknowns and are not cached', async () => {
  const catalog = createCatalog({ directory: ':memory:' });
  let calls = 0;
  let status = 503;
  const lookup = createLookup({ catalog, fetchImpl: async () => {
    calls++;
    return json({ status: 0 }, status);
  } });
  try {
    for (let i = 0; i < 2; i++) await assert.rejects(lookup(barcode, 'it'), { code: 'off_unavailable' });
    assert.equal(calls, 2);
    status = 200;
    assert.equal((await lookup(barcode, 'it')).source, 'unknown');
    assert.equal((await lookup(barcode, 'it')).source, 'unknown');
    assert.equal(calls, 3);
  } finally { catalog.close(); }
});

test('HTTP routes reject anonymous and CSRF requests, then save an explicit association', async () => {
  const catalog = createCatalog({ directory: ':memory:' });
  const server = createScannerServer({ internalOrigin, publicOrigin, catalog, fetchImpl: mockYuvomi(),
    offFetchImpl: async () => json({ status: 1, product }) });
  server.listen(0, '127.0.0.1');
  try {
    await once(server, 'listening');
    const base = 'http://127.0.0.1:' + server.address().port + PREFIX;
    const lookupUrl = base + '/lookup?barcode=' + barcode + '&locale=it';
    const headers = { cookie: 'yuvomi.sid=session1', 'sec-fetch-site': 'same-origin' };
    assert.equal((await fetch(lookupUrl)).status, 401);
    assert.equal((await fetch(lookupUrl, { headers: { ...headers, 'sec-fetch-site': 'cross-site' } })).status, 403);
    const lookup = await fetch(lookupUrl, { headers });
    assert.equal(lookup.status, 200);
    assert.equal((await lookup.json()).source, 'off');
    const putUrl = base + '/associations/' + barcode;
    const options = { method: 'PUT', body: JSON.stringify(association), headers: { ...headers, origin: publicOrigin, 'content-type': 'application/json' } };
    assert.equal((await fetch(putUrl, options)).status, 403);
    const tokenResponse = await fetch(base + '/csrf', { headers });
    assert.equal(tokenResponse.status, 200);
    const { token, userId } = await tokenResponse.json();
    assert.equal(userId, 1);
    options.headers.cookie += '; ' + tokenResponse.headers.get('set-cookie').split(';')[0];
    options.headers[CSRF_HEADER] = token;
    const saved = await fetch(putUrl, options);
    assert.equal(saved.status, 200);
    assert.deepEqual((await saved.json()).association, { barcode, ...association });
    assert.equal((await (await fetch(lookupUrl, { headers })).json()).source, 'local');
    const invalid = await fetch(putUrl, { ...options, body: JSON.stringify({ ...association, quantity: -1 }) });
    assert.equal(invalid.status, 400);
    assert.equal((await fetch(base + '/csrf', { headers: { ...headers, cookie: 'yuvomi.sid=session1; yuvomi.sid=session1' } })).status, 401);
  } finally {
    server.closeAllConnections();
    await new Promise((resolve) => server.close(resolve));
    catalog.close();
  }
});
