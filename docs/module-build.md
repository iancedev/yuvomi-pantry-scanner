# Browser module build and tests

The target module ID is `pantry-scanner` for Yuvomi v2.100.0. Build with Node.js 24.12+ (or 26+) and the checked-in lockfile:

```sh
npm ci
npm test
npm run build
```

The only installable directory produced by the build is `dist/pantry-scanner/`. It contains `module.json`, bundled `index.js`, `style.css`, Italian/English locales and dependency licenses. It uses only the declared Yuvomi stable i18n facade and Yuvomi's documented router lifecycle/navigation. No CDN or network barcode library. Its module menu is hidden by default; the compatible fork supplies the toolbar entry. When opened directly on unmodified Yuvomi, the module explains that lookup is standalone and offers no second Pantry create form.

To run the optional Chromium test, provide a compatible installed Chromium executable and run:

```sh
CHROMIUM_PATH=/path/to/chromium npm run test:browser
```

The browser test boots the bundled module on an isolated local server, simulates Yuvomi routing/auth and OFF lookup, and exercises manual entry, invalid GTIN, successful prefill handoff, cancellation, standalone mode, denied permissions, unavailable service, and ZXing decoding a generated EAN-13 video through Chromium's fake camera. It checks that just one lookup occurs and the video stream is released. It is not a test of the native Pantry form or a physical mobile camera.

Phones and touch-only tablets attempt to start the rear camera automatically on opening the scanner; permission denial or unsupported autoplay falls back to the explicit start button or manual entry. Desktop remains manual. The camera requests video only, prefers the environment-facing camera, exposes a flashlight toggle only when the active track advertises torch support, and stops tracks on accepted scans, explicit stop/cancel, page abort and app backgrounding. Physical flashlight support is browser/device dependent. Lookup failure offers a manual continuation only from a valid native launch; permission denial does not. No downloaded image or GUI data is saved by the camera.

The sidecar Dockerfile is separate from the module build. It uses the same pinned Node base as the initial Yuvomi target and runs as the image's non-root node user. Its data mount must be writable by that user within the rootless Docker namespace. Do not mount Yuvomi data into the scanner.

Before a release, test the actual native form, real permissions, reverse proxy, image build and both mobile platforms. The module cannot install itself or update the fork.

## Reproducible candidate verification

The `Verify scanner integration candidate` workflow checks this repository and the exact fork commit `0d525c52d026b69fc5d561c223373dab3aff0246`, checks the copied contract byte-for-byte, runs the scanner and upstream tests, archives the tested module, and builds both Docker images. It does not publish to GHCR or deploy anything. A passing run and a separately verified staging test are prerequisites for marking a release compatible.
