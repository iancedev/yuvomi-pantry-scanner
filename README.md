# Yuvomi Pantry Scanner

An independent barcode scanner extension for [Yuvomi](https://github.com/ulsklyc/yuvomi). The scanner is designed to open the existing Pantry create dialog with suggested product details, rather than implement a second inventory form or writer.

## Status

The initial compatibility target is Yuvomi `v2.100.0`. Development has not reached a usable release; do not deploy this repository to a live household yet.

## Design

- Local EAN-13, EAN-8 and UPC-A barcode scanning, plus manual entry.
- Same-origin extension API for Open Food Facts lookups and a separate, private household barcode catalog.
- A small optional integration patch in [the Yuvomi fork](https://github.com/iancedev/yuvomi/tree/scanner/v2.100.0). The native Pantry dialog and API remain the only path for creating pantry batches.
- No direct access to Yuvomi’s database, no separate login, no third-party CDN, and no credentials or household data in this repository.

## License

MIT. Open Food Facts data and dependencies are subject to their own licenses and terms.
