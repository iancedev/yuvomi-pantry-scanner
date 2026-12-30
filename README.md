# Yuvomi Pantry Scanner

An independent barcode scanner extension for [Yuvomi](https://github.com/ulsklyc/yuvomi). The scanner is designed to open the existing Pantry create dialog with suggested product details, rather than implement a second inventory form or writer.

## Status

The original target was Yuvomi 2.100.0. Scanner 0.1.2 is now selected in a combined integration candidate with Household Presence on the upstream 2.104.0 release; [combined CI](https://github.com/iancedev/yuvomi-household-presence/actions/runs/52505558067) and [publication](https://github.com/iancedev/yuvomi-household-presence/actions/runs/52506847119) passed. The post-release main port has a [separate validation run](https://github.com/iancedev/yuvomi-household-presence/actions/runs/52642307844). This is a verified candidate, not an automatic production release. Use the exact scanner revision and matching core selected by the integration workflow; this default branch retains historical source. See the [core patch registry](https://github.com/iancedev/yuvomi/blob/integration/registry/docs/CORE-PATCHES.md) for updated compatibility and maintenance status.

**Selected scanner source:** [`fc67344705b2`](https://github.com/iancedev/yuvomi-pantry-scanner/tree/fc67344705b20b357c4e64b3674c7033696b1c54). Keep the sidecar version and native handoff contract matched. Test camera access on the actual device before approving deployment.

## Design

- Local EAN-13, EAN-8 and UPC-A barcode scanning, plus manual entry.
- Same-origin extension API for Open Food Facts lookups and a separate, private household barcode catalog.
- A small optional integration patch in [the current integration fork](https://github.com/iancedev/yuvomi/tree/integration/extensions-v2.103.0-glance). The native Pantry dialog and API remain the only path for creating pantry batches.
- No direct access to Yuvomi’s database, no separate login, no third-party CDN, and no credentials or household data in this repository.

## Production update safety

Before any production update, back up and verify all persistent data, including the scanner catalog, modules, configuration and required secrets. Quiesce writers, keep a protected independent copy, retain the previous matching images and verify recovery. Never assume a staging data waiver applies to live data. Follow the central patch registry and operator approval gate.

## License

MIT. Open Food Facts data and dependencies are subject to their own licenses and terms.
