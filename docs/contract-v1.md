# Scanner → native Pantry contract (v1)

Status: development. This branch builds a browser module for local testing, not a released scanner.
Target: Yuvomi v2.100.0 (`b9b14f3ebb5fb88fbbfc63aeb7ec23f7ba24f7f4`).

## Result

```json
{
  "version": 1,
  "barcode": "4006381333931",
  "source": "off",
  "name": "Example pasta",
  "quantity": 500,
  "unit": "g",
  "remember": false
}
```

Only `version`, `barcode`, `source` (`local`, `off`, `unknown`) and the explicit boolean `remember` are required. The optional `name`, `quantity` and `unit` are **suggestions**, not a write request. Quantity requires a supported unit and describes one package. Unknown products still return a validated barcode; leave their unsupported fields absent so the native dialog keeps its defaults. The scanner never suggests an expiry date. The result is not forwarded as a Pantry API payload.

Accepted input: valid GTIN-8, UPC-A and GTIN-13 checksums, as strings. Equivalent UPC-A/EAN-13 and zero-filled EAN-8 representations use one canonical identifier. Unsupported formats are rejected; do not strip arbitrary characters or lose leading zeros.

## Same-tab lifecycle

1. Core explicitly checks the installed module and write permission for both Pantry and the extension. It starts a launch in `sessionStorage` with a random request ID, expiry of five minutes, and current user ID. No credential is stored. The ID is only UI-state binding, never authorization.
2. Core navigates to `/m/pantry-scanner`. The extension validates the launch, scans or takes manual input, performs lookup, and lets the user continue. A normal standalone visit with no valid launch cannot prefill the core dialog.
3. The extension submits the result once, stops the camera, and returns to `/pantry`. Cancellation clears the launch and result. Both successful and invalid handoffs are consumed once; a stale result will not reopen a dialog after a reload or account switch.
4. Once native Pantry data is loaded, core repeats the permission check and consumes the matching, unexpired result. Call `nativePrefill()` to pass only suggested name, quantity and unit to the native create dialog. The core retains all validation, default location/category, and the sole `api.post('/pantry', payload)` operation. No direct database access.
5. Only after a successful native POST, if the user explicitly opted in (`remember: true`), derive association data from the actual confirmed response. Explain in the UI that remembered quantity refers to **one** barcode package. A user adding multiple packs must leave the opt-in unchecked unless confirming one pack. The first release intentionally does not multiply quantities in the scanner. Zero stock never becomes a zero-sized package; a missing package size can be represented as `null`. A sidecar failure must not make an already successful Pantry POST retryable.

## Open Food Facts

The mapping accepts localized name and an unambiguous single metric amount. Multipacks, variable weights, contradictory fields and unsupported units stay editable with native defaults. Do not copy categories or expiry into the native form. The initial API sidecar uses a custom User-Agent and independent OFF cache; no household data or cookies go to OFF. Attribute Open Food Facts data in the scanner UI, and respect its ODbL terms.

References:

- [Yuvomi Pantry units (v2.100.0)](https://github.com/ulsklyc/yuvomi/blob/v2.100.0/public/shared/pantry-units.js)
- [Yuvomi modules (v2.100.0)](https://github.com/ulsklyc/yuvomi/blob/v2.100.0/MODULES.md)
- [OFF product lookup](https://openfoodfacts.github.io/documentation/docs/Product-Opener/v2/products/get-product-by-code/)
- [OFF barcode normalization](https://openfoodfacts.github.io/documentation/docs/Product-Opener/api/ref-barcode-normalization/)
- [OFF API conditions](https://support.openfoodfacts.org/help/en-gb/12-api-data-reuse/94-are-there-conditions-to-use-the-api)

## Tests and limits

Run `npm ci && npm test` on Node.js 24.12+ (or 26+). The foundation tests are deterministic and offline. They cover GTIN checksums and aliases, malformed/untrusted data, native field allowlist, one-time handoff, expiration and cancellation, and conservative package mapping. The initial sidecar HTTP implementation is tested against simulated Yuvomi and OFF responses; see [sidecar API](sidecar-api.md). The browser module build and simulated Chromium camera test are implemented. The native integration patch and staging integration must be tested separately; physical mobile-camera and Docker image tests are still required.
