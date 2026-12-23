import { normalizeBarcode } from '../shared/barcode.js';
import { suggestFromOff } from '../shared/off-product.js';
import { boundedJson, HttpError } from './errors.js';

const DAY = 86_400_000;
const OFF_URL = 'https://world.openfoodfacts.org/api/v2/product/';
const FIELDS = 'code,product_name,product_name_it,product_name_en,quantity,product_quantity,product_quantity_unit';

export function createLookup({ catalog, fetchImpl = fetch, now = Date.now }) {
  const inFlight = new Map();
  let requests = [];

  async function remote(barcode, locale) {
    requests = requests.filter((time) => now() - time < 60_000);
    if (requests.length >= 40) throw new HttpError(503, 'off_rate_limited');
    requests.push(now());
    let response;
    const unknown = { source: 'unknown', suggestion: {} };
    try {
      const url = new URL(barcode, OFF_URL);
      url.searchParams.set('fields', FIELDS);
      response = await fetchImpl(url.href, {
        method: 'GET', redirect: 'error', signal: AbortSignal.timeout(5_000),
        headers: { accept: 'application/json', 'user-agent': 'YuvomiPantryScanner/0.1.0 (https://github.com/iancedev/yuvomi-pantry-scanner)' },
      });
      if (response.status === 429) throw new HttpError(503, 'off_rate_limited');
      if (response.status === 404) {
        catalog.cache(barcode, locale, unknown, DAY);
        return unknown;
      }
      if (!response.ok) throw new HttpError(503, 'off_unavailable');
      const data = await boundedJson(response, 128 * 1024);
      if (data?.status === 0) {
        catalog.cache(barcode, locale, unknown, DAY);
        return unknown;
      }
      if (data?.status !== 1 || normalizeBarcode(data.product?.code ?? data.code) !== barcode)
        throw new HttpError(503, 'off_unavailable');
      const answer = { source: 'off', suggestion: suggestFromOff(data.product, locale) };
      catalog.cache(barcode, locale, answer, 7 * DAY);
      return answer;
    } catch (error) {
      if (error instanceof HttpError) throw error;
      throw new HttpError(503, 'off_unavailable');
    } finally {
      if (response?.body && !response.body.locked) await response.body.cancel().catch(() => {});
    }
  }

  return async function lookup(raw, locale) {
    const barcode = normalizeBarcode(raw);
    if (!barcode || !['it', 'en'].includes(locale)) throw new HttpError(400, 'invalid_lookup');
    const local = catalog.find(barcode);
    if (local) return { barcode, source: 'local', suggestion: local };
    const cached = catalog.cached(barcode, locale);
    if (cached) return { barcode, ...cached };
    const key = barcode + ':' + locale;
    if (!inFlight.has(key)) {
      inFlight.set(key, remote(barcode, locale).finally(() => inFlight.delete(key)));
    }
    const result = await inFlight.get(key);
    // A user could have confirmed an association while the upstream lookup was pending.
    const confirmed = catalog.find(barcode);
    return confirmed ? { barcode, source: 'local', suggestion: confirmed } : { barcode, ...result };
  };
}
