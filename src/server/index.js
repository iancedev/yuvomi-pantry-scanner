import { createCatalog } from './catalog.js';
import { createScannerServer } from './app.js';

process.umask(0o077);
const { YUVOMI_INTERNAL_ORIGIN, PUBLIC_ORIGIN, DATA_DIR, PORT = '8080' } = process.env;
if (!YUVOMI_INTERNAL_ORIGIN || !PUBLIC_ORIGIN || !DATA_DIR || DATA_DIR === ':memory:' ||
    !/^\d+$/.test(PORT) || Number(PORT) < 1 || Number(PORT) > 65535) {
  throw new Error('YUVOMI_INTERNAL_ORIGIN, PUBLIC_ORIGIN (HTTPS), DATA_DIR and a valid PORT are required');
}
const catalog = createCatalog({ directory: DATA_DIR });
const server = createScannerServer({ internalOrigin: YUVOMI_INTERNAL_ORIGIN, publicOrigin: PUBLIC_ORIGIN, catalog });
server.listen(Number(PORT), '0.0.0.0', () => console.log('Pantry Scanner API listening'));
for (const signal of ['SIGINT', 'SIGTERM']) {
  process.once(signal, () => server.close(() => catalog.close()));
}
