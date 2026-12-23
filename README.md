# Yuvomi Pantry Scanner

An independent barcode scanner extension for [Yuvomi](https://github.com/ulsklyc/yuvomi). The scanner is designed to open the existing Pantry create dialog with suggested product details, rather than implement a second inventory form or writer.

## Status

The initial compatibility target is Yuvomi `v2.100.0`. Development has not reached a usable release; do not deploy this repository to a live household yet. This branch contains the scanner contract, local catalog, initial sidecar API and an Italian/English module using a locally bundled ZXing reader. Unit tests and an isolated Chromium test pass; real deployment and mobile device tests are still required.

## Design

- Local EAN-13, EAN-8 and UPC-A barcode scanning, plus manual entry.
- Same-origin extension API for Open Food Facts lookups and a separate, private household barcode catalog.
- A small optional integration patch in [the Yuvomi fork](https://github.com/iancedev/yuvomi/tree/scanner/v2.100.0). The native Pantry dialog and API remain the only path for creating pantry batches.
- No direct access to Yuvomi’s database, no separate login, no third-party CDN, and no credentials or household data in this repository.

## Development

Requires Node.js 24.12+ (or 26+).

```sh
npm ci
npm test
npm run build
```

See [scanner → native Pantry contract (v1)](docs/contract-v1.md) for the versioned payload, lifecycle, validation and compatibility assumptions. See [sidecar API](docs/sidecar-api.md) for routes, configuration and security boundaries. The sidecar has no external runtime dependencies; the frontend bundles pinned ZXing dependencies and their licenses. Tests simulate upstream services and exercise the HTTP server on loopback.

The build produces `dist/pantry-scanner/` (copy that directory, not the source `module/` folder, to Yuvomi's modules directory). The development module is not a release artifact; see [browser testing and packaging](docs/module-build.md).

## License

MIT. Open Food Facts data and dependencies are subject to their own licenses and terms.
