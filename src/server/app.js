import { createServer } from 'node:http';
import { createAuthenticator, createCsrf, PREFIX, readSession } from './auth.js';
import { HttpError } from './errors.js';
import { createLookup } from './off.js';

async function readJson(req) {
  if (!/^application\/json(?:\s*;.*)?$/i.test(req.headers['content-type'] ?? ''))
    throw new HttpError(415, 'content_type_invalid');
  if (Number(req.headers['content-length']) > 4096) throw new HttpError(413, 'body_too_large');
  const chunks = [];
  let length = 0;
  for await (const chunk of req.iterator({ destroyOnReturn: false })) {
    length += chunk.length;
    if (length > 4096) {
      req.resume();
      throw new HttpError(413, 'body_too_large');
    }
    chunks.push(chunk);
  }
  try { return JSON.parse(Buffer.concat(chunks).toString('utf8')); }
  catch { throw new HttpError(400, 'invalid_json'); }
}

export function createScannerServer({ internalOrigin, publicOrigin, catalog, fetchImpl, offFetchImpl, now = Date.now }) {
  const authenticate = createAuthenticator({ internalOrigin, fetchImpl });
  const csrf = createCsrf({ publicOrigin, now });
  const lookup = createLookup({ catalog, fetchImpl: offFetchImpl, now });
  let calls = [];

  return createServer({ maxHeaderSize: 8192, requestTimeout: 10_000, headersTimeout: 5_000 }, async (req, res) => {
    res.setHeader('content-type', 'application/json; charset=utf-8');
    res.setHeader('cache-control', 'no-store');
    res.setHeader('x-content-type-options', 'nosniff');
    const send = (status, data) => {
      res.statusCode = status;
      res.end(JSON.stringify(data));
    };
    try {
      if (!req.url?.startsWith('/') || req.url.startsWith('//')) throw new HttpError(400, 'invalid_path');
      const url = new URL(req.url, 'http://scanner.invalid');
      const get = req.method === 'GET';
      const put = req.method === 'PUT';
      const association = url.pathname.match(/^\/api\/extensions\/pantry-scanner\/associations\/(\d{8}|\d{12}|\d{13})$/);
      const isLookup = get && url.pathname === PREFIX + '/lookup';
      const isCsrf = get && url.pathname === PREFIX + '/csrf';
      const isRemember = put && association && !url.search;
      if (!isLookup && !isCsrf && !isRemember) throw new HttpError(404, 'not_found');
      const site = req.headers['sec-fetch-site'];
      if (site && site !== 'same-origin' && site !== 'none') throw new HttpError(403, 'origin_invalid');
      const session = readSession(req);
      // Bound the number of authentication calls, including callers with invalid sessions.
      calls = calls.filter((time) => now() - time < 60_000);
      if (calls.length >= 100) throw new HttpError(429, 'rate_limited');
      calls.push(now());
      if (isRemember) csrf.check(req, session);
      const userId = await authenticate(session, !isLookup);
      if (isLookup) {
        const barcodes = url.searchParams.getAll('barcode');
        const locales = url.searchParams.getAll('locale');
        if (barcodes.length !== 1 || locales.length > 1 || [...url.searchParams.keys()].some((key) => !['barcode', 'locale'].includes(key)))
          throw new HttpError(400, 'invalid_lookup');
        send(200, await lookup(barcodes[0], locales[0] ?? 'en'));
      } else if (isCsrf) {
        const { token, cookie } = csrf.issue(session);
        res.setHeader('set-cookie', cookie);
        send(200, { token, userId });
      } else {
        const body = await readJson(req);
        const saved = catalog.remember(association[1], body);
        if (!saved) throw new HttpError(400, 'invalid_association');
        send(200, { association: saved });
      }
    } catch (error) {
      if (!res.destroyed && !res.headersSent) {
        if (error instanceof HttpError) send(error.status, { error: error.code });
        else send(500, { error: 'internal_error' });
      }
    } finally {
      req.resume();
    }
  });
}
