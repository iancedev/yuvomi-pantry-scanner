# Sidecar API (development)

Status: implemented and tested locally against simulated upstreams. **Not a deployable integration yet.** A browser module build and an initial non-root Dockerfile are now present. Real Yuvomi integration, image build/publishing and actual deployment must still be verified.

## Endpoints

All paths use the public application's HTTPS origin and prefix:

`/api/extensions/pantry-scanner`

| Method | Path | Purpose |
| --- | --- | --- |
| GET | `/lookup?barcode=4006381333931&locale=it` | Finds a confirmed local association first, then cached or live OFF suggestion. |
| GET | `/csrf` | Issues a session-bound write token, authenticated user ID and its secure, HttpOnly cookie. |
| PUT | `/associations/:barcode` | Stores explicitly confirmed name, unit and quantity in the independent household catalog. |

Lookup example: `{"barcode":"4006381333931","source":"off","suggestion":{"name":"Example","quantity":500,"unit":"g"}}`. Unknown products use source `unknown` with an empty suggestion. Unavailable or rate-limited OFF returns a 503, not an unknown product.

PUT accepts only `{"name":"Example","unit":"g","quantity":500}` (or `null` for an unspecified package quantity), with the returned CSRF token as `X-Pantry-Scanner-CSRF`. The client checks the authenticated user ID in the CSRF response against the user who launched the scan, supplies explicit opt-in and makes this request only after the native Pantry create POST succeeds. This endpoint independently verifies session, permissions and CSRF, but cannot independently attest that native POST succeeded.

## Security and storage

- Every request checks Yuvomi session and module enablement using only the `yuvomi.sid` cookie sent to a configured internal Yuvomi origin, then checks explicit permissions on `pantry` and `ext:pantry-scanner`. Real v2.100.0 behavior still needs staging verification.
- Writes require write access to both and exact configured HTTPS Origin, plus signed, short-lived, session-bound CSRF cookie/header pairing. No CORS or public standalone login.
- Fetches go only to configured internal Yuvomi and fixed OFF origins; redirects are rejected, timeouts and decoded response-size limits apply. OFF receives only the barcode, requested product fields and scanner User-Agent, never user/session information.
- The process bounds incoming authenticated attempts to 100/minute and outbound OFF requests to 40/minute. Successful OFF results expire after seven days; not-found results after one day. The cache keeps at most 10,000 entries. Errors are not cached as unknown products.
- `associations.sqlite` (confirmed local catalog) and `off-cache.sqlite` are separate files in the sidecar's private directory, not in Yuvomi. OFF attribution and ODbL compliance must also be implemented in the browser UI; see [OFF API conditions](https://support.openfoodfacts.org/help/en-gb/12-api-data-reuse/94-are-there-conditions-to-use-the-api).
- No request bodies, tokens, cookies or product details are emitted in server logs. Run the sidecar on an internal network; the eventual reverse proxy must expose only the extension path at Yuvomi's existing public origin.

## Configuration

Node.js 24.12+ (or 26+). For development, provide `YUVOMI_INTERNAL_ORIGIN` (plain HTTP(S) origin), `PUBLIC_ORIGIN` (plain HTTPS origin), `DATA_DIR` (dedicated writable directory), and optional `PORT` (default 8080). Start with `npm start`. Do not point the sidecar at Yuvomi's data directories or deploy this unfinished branch to production.

Run `npm test`: all network responses in tests are simulated; the HTTP integration test binds only loopback.
