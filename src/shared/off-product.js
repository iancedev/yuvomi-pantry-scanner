import { MAX_NAME_LENGTH, MAX_QUANTITY, normalizeName, normalizePackQuantity } from './contract.js';

const units = new Map([
  ['g', ['g', 1]], ['kg', ['kg', 1]], ['mg', ['g', 0.001]],
  ['ml', ['ml', 1]], ['cl', ['ml', 10]], ['dl', ['ml', 100]], ['l', ['l', 1]],
]);

function numeric(value) {
  if (typeof value === 'number') return Number.isFinite(value) ? value : null;
  if (typeof value !== 'string' || !/^\d+(?:[.,]\d+)?$/.test(value.trim())) return null;
  return Number(value.trim().replace(',', '.'));
}

function pack(value, unit) {
  const number = numeric(value);
  const conversion = typeof unit === 'string' ? units.get(unit.trim().toLowerCase()) : null;
  if (number === null || number <= 0 || !conversion) return {};
  const [canonicalUnit, factor] = conversion;
  const converted = number * factor;
  // Don't clamp, round tiny amounts to zero, or invent a format for oversized data.
  if (converted > MAX_QUANTITY || converted < 0.01) return {};
  const quantity = normalizePackQuantity(converted);
  return quantity === null ? {} : { quantity, unit: canonicalUnit };
}

function productName(product, locale) {
  const candidates = locale === 'it'
    ? [product.product_name_it, product.product_name, product.product_name_en]
    : [product.product_name_en, product.product_name, product.product_name_it];
  for (const value of candidates) {
    if (typeof value !== 'string') continue;
    // Bound untrusted OFF text before normalizing it, without guessing from a brand.
    const name = normalizeName(value.trim().replace(/\s+/gu, ' ').slice(0, MAX_NAME_LENGTH));
    if (name) return name;
  }
  return null;
}

/** Conservative mapping, no guessed category, expiry or package multiplier. */
export function suggestFromOff(product, locale = 'en') {
  if (!product || typeof product !== 'object' || Array.isArray(product)) return {};
  const name = productName(product, locale);
  const result = name ? { name } : {};
  // Only interpret single amounts; a multi-pack, range or per-serving description
  // needs human confirmation. The native form retains its defaults in this case.
  const label = typeof product.quantity === 'string' ? product.quantity.trim() : '';
  if (label && !/^\d+(?:[.,]\d+)?\s*(?:mg|g|kg|ml|cl|dl|l)$/i.test(label)) return result;

  const structured = pack(product.product_quantity, product.product_quantity_unit);
  const simple = label.match(/^(\d+(?:[.,]\d+)?)\s*(mg|g|kg|ml|cl|dl|l)$/i);
  const stated = simple ? pack(simple[1], simple[2]) : {};
  if (stated.quantity !== undefined && structured.quantity !== undefined) {
    const base = ({ quantity, unit }) => ({
      kind: ['g', 'kg'].includes(unit) ? 'mass' : 'volume',
      value: quantity * (['kg', 'l'].includes(unit) ? 1000 : 1),
    });
    const a = base(stated);
    const b = base(structured);
    if (a.kind !== b.kind || Math.abs(a.value - b.value) > 0.01) return result;
  }
  return { ...result, ...(stated.quantity !== undefined ? stated : structured) };
}
