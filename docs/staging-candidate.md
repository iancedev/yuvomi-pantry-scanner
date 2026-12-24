# Staging candidate images

This branch is a release candidate, not an automatic production upgrade. It republishes only public source and its build artifacts. The CI job checks the independent scanner, the pinned Yuvomi fork commit `0d525c52d026b69fc5d561c223373dab3aff0246`, native Pantry integration, and the two Docker builds. It then verifies the installable module inside the scanner image against the separately built module.

The workflow publishes commit-specific Linux amd64 tags for these packages after the tests pass:

- `ghcr.io/iancedev/yuvomi-pantry-scanner:0.1.0-rc.1-<scanner commit prefix>`
- `ghcr.io/iancedev/yuvomi-scanner:2.100.0-scanner.0.1.0-rc.1-<scanner commit prefix>`

Use the tags and digests reported by that exact run. The sidecar image contains built frontend module assets at `/opt/pantry-scanner/module`; runtime remains non-root, with no npm dependencies installed. Copy these module files into an isolated Yuvomi staging installation's module directory as `pantry-scanner/`, rather than the live production mount. The scanner maintains a separate writable `/data` mount. Never mount Yuvomi's database into the scanner.

The staging environment must be separately configured with the existing Yuvomi domain, authentication configuration and reverse-proxy extension route, matching HTTPS origin, and a consistent copy of the Yuvomi data. Validate the real mobile camera, access control, and rollback before marking this candidate production-ready. No data or server secrets are included in these images.
