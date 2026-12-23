import { normalizeBarcode } from '../shared/barcode.js';
import { validateResult } from '../shared/contract.js';

const PREFIX = '/api/extensions/pantry-scanner';

export async function lookupProduct(barcode, locale, { signal, fetchImpl = fetch } = {}) {
  const valid = normalizeBarcode(barcode);
  if (!valid) return { state: 'invalid' };
  try {
    const params = new URLSearchParams({ barcode: valid, locale: locale === 'it' ? 'it' : 'en' });
    const response = await fetchImpl(PREFIX + '/lookup?' + params, {
      method: 'GET', credentials: 'same-origin', cache: 'no-store', signal, redirect: 'error',
      headers: { accept: 'application/json' },
    });
    if (response.status === 401 || response.status === 403) return { state: 'denied' };
    if (!response.ok) return { state: 'unavailable', result: { version: 1, barcode: valid, source: 'unknown', remember: false } };
    const body = await response.json();
    if (normalizeBarcode(body?.barcode) !== valid || !body.suggestion || typeof body.suggestion !== 'object' ||
        Array.isArray(body.suggestion)) throw new Error('Invalid response');
    const result = validateResult({ ...body.suggestion, version: 1, barcode: valid, source: body.source, remember: false });
    if (!result) throw new Error('Invalid suggestion');
    return { state: result.source, result };
  } catch {
    return signal?.aborted ? { state: 'aborted' }
      : { state: 'unavailable', result: { version: 1, barcode: valid, source: 'unknown', remember: false } };
  }
}
