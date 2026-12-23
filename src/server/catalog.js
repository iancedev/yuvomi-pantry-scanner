import { DatabaseSync } from 'node:sqlite';
import { mkdirSync, chmodSync } from 'node:fs';
import { join } from 'node:path';
import { normalizeBarcode } from '../shared/barcode.js';
import { normalizeName, normalizePackQuantity, isUnit } from '../shared/contract.js';

/** Only explicit household-confirmed values are written to the private catalog. */
export function validateAssociation(barcode, value) {
  const canonical = normalizeBarcode(barcode);
  if (!canonical || !value || typeof value !== 'object' || Array.isArray(value)
    || Object.keys(value).some((key) => !['name', 'unit', 'quantity'].includes(key))) return null;
  const name = normalizeName(value.name);
  if (!name || !isUnit(value.unit)) return null;
  const quantity = value.quantity === null ? null : normalizePackQuantity(value.quantity);
  if (quantity === null && value.quantity !== null) return null;
  return { barcode: canonical, name, unit: value.unit, quantity };
}

function openDb(directory, filename) {
  if (directory === ':memory:') return new DatabaseSync(':memory:');
  mkdirSync(directory, { recursive: true, mode: 0o700 });
  const path = join(directory, filename);
  const db = new DatabaseSync(path);
  chmodSync(path, 0o600);
  return db;
}

export function createCatalog({ directory, now = Date.now }) {
  const local = openDb(directory, 'associations.sqlite');
  // Keep the OFF cache physically separate from household-confirmed records.
  const off = openDb(directory, 'off-cache.sqlite');
  local.exec(`CREATE TABLE IF NOT EXISTS associations (
    barcode TEXT PRIMARY KEY NOT NULL, name TEXT NOT NULL, unit TEXT NOT NULL,
    quantity REAL, updated_at INTEGER NOT NULL,
    CHECK (quantity IS NULL OR (quantity > 0 AND quantity <= 1000000))
  ) STRICT;`);
  off.exec(`CREATE TABLE IF NOT EXISTS cache (
    barcode TEXT NOT NULL, locale TEXT NOT NULL, answer TEXT NOT NULL, expires_at INTEGER NOT NULL,
    PRIMARY KEY (barcode, locale)
  ) STRICT;`);
  const getLocal = local.prepare('SELECT name, unit, quantity FROM associations WHERE barcode = ?');
  const setLocal = local.prepare(`INSERT INTO associations (barcode, name, unit, quantity, updated_at) VALUES (?, ?, ?, ?, ?)
    ON CONFLICT(barcode) DO UPDATE SET name=excluded.name, unit=excluded.unit, quantity=excluded.quantity, updated_at=excluded.updated_at`);
  const getCache = off.prepare('SELECT answer FROM cache WHERE barcode = ? AND locale = ? AND expires_at > ?');
  const setCache = off.prepare(`INSERT INTO cache (barcode, locale, answer, expires_at) VALUES (?, ?, ?, ?)
    ON CONFLICT(barcode, locale) DO UPDATE SET answer=excluded.answer, expires_at=excluded.expires_at`);
  const evictExpired = off.prepare('DELETE FROM cache WHERE expires_at <= ?');
  const evictOverflow = off.prepare('DELETE FROM cache WHERE rowid IN (SELECT rowid FROM cache ORDER BY expires_at DESC LIMIT -1 OFFSET 10000)');
  return {
    find(barcode) {
      const canonical = normalizeBarcode(barcode);
      if (!canonical) return null;
      const row = getLocal.get(canonical);
      const entry = validateAssociation(canonical, row);
      if (!entry) return null;
      return { name: entry.name, unit: entry.unit, ...(entry.quantity === null ? {} : { quantity: entry.quantity }) };
    },
    remember(barcode, value) {
      const entry = validateAssociation(barcode, value);
      if (!entry) return null;
      setLocal.run(entry.barcode, entry.name, entry.unit, entry.quantity, now());
      return entry;
    },
    cached(barcode, locale) {
      const row = getCache.get(barcode, locale, now());
      if (!row) return null;
      try { return JSON.parse(row.answer); } catch { return null; }
    },
    cache(barcode, locale, answer, ttl) {
      setCache.run(barcode, locale, JSON.stringify(answer), now() + ttl);
      evictExpired.run(now());
      evictOverflow.run();
    },
    close() { local.close(); off.close(); },
  };
}
