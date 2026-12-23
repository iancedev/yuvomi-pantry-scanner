import { createHmac, randomBytes, timingSafeEqual } from 'node:crypto';
import { boundedJson, HttpError } from './errors.js';

export const PREFIX = '/api/extensions/pantry-scanner';
export const EXTENSION_KEY = 'ext:pantry-scanner';
export const CSRF_COOKIE = '__Secure-yuvomi-pantry-scanner-csrf';
export const CSRF_HEADER = 'x-pantry-scanner-csrf';
const SESSION_COOKIE = 'yuvomi.sid';
const CSRF_LIFETIME = 15 * 60 * 1000;

/** Don't forward unrelated cookies or accept duplicate cookie names. */
export function cookieValue(header, name) {
  if (typeof header !== 'string' || header.length > 8192) return null;
  const matches = header.split(';').map((part) => part.trim()).filter((part) => part.startsWith(`${name}=`));
  if (matches.length !== 1) return null;
  const value = matches[0].slice(name.length + 1);
  return value && /^[\x21\x23-\x2b\x2d-\x3a\x3c-\x5b\x5d-\x7e]+$/.test(value) ? value : null;
}

export function readSession(request) {
  const session = cookieValue(request.headers.cookie, SESSION_COOKIE);
  if (!session) throw new HttpError(401, 'session_required');
  return session;
}

export function configuredOrigin(value, { httpsOnly = false } = {}) {
  const url = new URL(value);
  if ((httpsOnly ? url.protocol !== 'https:' : !['https:', 'http:'].includes(url.protocol))
    || url.username || url.password || url.pathname !== '/' || url.search || url.hash) {
    throw new Error('Expected a plain HTTP(S) origin');
  }
  return url.origin;
}

function levelAllowed(level, write) {
  return level === 'write' || (!write && level === 'read');
}

export function createAuthenticator({ internalOrigin, fetchImpl = fetch }) {
  const origin = configuredOrigin(internalOrigin);

  async function get(path, session) {
    let response;
    try {
      response = await fetchImpl(`${origin}/api/v1${path}`, {
        method: 'GET', redirect: 'error', signal: AbortSignal.timeout(4_000),
        headers: { accept: 'application/json', cookie: `${SESSION_COOKIE}=${session}` },
      });
      if (response.status === 401) throw new HttpError(401, 'session_invalid');
      if (response.status === 403) throw new HttpError(403, 'permission_denied');
      if (!response.ok) throw new HttpError(503, 'yuvomi_unavailable');
      return await boundedJson(response, 512 * 1024);
    } catch (error) {
      if (error instanceof HttpError) throw error;
      throw new HttpError(503, 'yuvomi_unavailable');
    } finally {
      if (response?.body && !response.body.locked) await response.body.cancel().catch(() => {});
    }
  }

  return async (session, write = false) => {
    // listModules refreshes the extension permission catalog at this upstream tag.
    // The enabled list must match a manifest with the correct permission key and API prefix.
    const listing = await get('/modules', session);
    const extension = Array.isArray(listing?.data) && listing.data.find((item) => item?.id === 'pantry-scanner');
    if (!extension || extension.enabled !== true || extension.status !== 'enabled'
      || extension.capabilities?.permissionModuleKey !== EXTENSION_KEY
      || typeof extension.capabilities.apiPrefix !== 'string'
      || extension.capabilities.apiPrefix.replace(/\/$/, '') !== PREFIX) {
      throw new HttpError(403, 'extension_unavailable');
    }
    const me = await get('/auth/me', session);
    const id = me?.user?.id;
    const permissions = me?.permissions?.modules;
    // The real v2.100.0 auth/me includes explicit levels even for administrators.
    if (!Number.isSafeInteger(id) || id <= 0 || !permissions || typeof permissions !== 'object') {
      throw new HttpError(403, 'permission_denied');
    }
    if (!levelAllowed(permissions.pantry, write) || !levelAllowed(permissions[EXTENSION_KEY], write)) {
      throw new HttpError(403, 'permission_denied');
    }
    return id;
  };
}

function sameToken(a, b) {
  if (typeof a !== 'string' || typeof b !== 'string') return false;
  const left = Buffer.from(a);
  const right = Buffer.from(b);
  return left.length === right.length && timingSafeEqual(left, right);
}

/** Session-bound signed double-submit token; process-local key is sufficient for one sidecar. */
export function createCsrf({ publicOrigin, secret = randomBytes(32), now = Date.now }) {
  const origin = configuredOrigin(publicOrigin, { httpsOnly: true });
  const signature = (session, message) => createHmac('sha256', secret).update(session).update('\0').update(message).digest('hex');
  return {
    issue(session) {
      const message = `${now()}.${randomBytes(24).toString('hex')}`;
      const token = `${message}.${signature(session, message)}`;
      return { token, cookie: `${CSRF_COOKIE}=${token}; Path=${PREFIX}/; Max-Age=900; Secure; HttpOnly; SameSite=Strict` };
    },
    check(request, session) {
      if (request.headers.origin !== origin) throw new HttpError(403, 'origin_invalid');
      const cookie = cookieValue(request.headers.cookie, CSRF_COOKIE);
      const header = request.headers[CSRF_HEADER];
      if (!sameToken(cookie, header)) throw new HttpError(403, 'csrf_invalid');
      const match = cookie?.match(/^(\d+)\.([a-f0-9]{48})\.([a-f0-9]{64})$/);
      const timestamp = Number(match?.[1]);
      if (!match || !Number.isSafeInteger(timestamp) || timestamp > now() || now() - timestamp >= CSRF_LIFETIME
        || !sameToken(match[3], signature(session, `${match[1]}.${match[2]}`))) throw new HttpError(403, 'csrf_invalid');
    },
  };
}
