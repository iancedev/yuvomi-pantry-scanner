# Scanner 0.1.2 staging candidate

Catalog presentation and mobile usability update for the existing Yuvomi v2.100.0 staging stack. The Yuvomi fork remains pinned to `0d525c52d026b69fc5d561c223373dab3aff0246`. The workflow runs scanner unit and browser tests and the pinned native Pantry/frontend integration suite before publishing only the scanner image.

- Automatically start the rear camera on phones and touch-only tablets; keep desktop manual entry and a manual fallback on phones.
- Show a torch toggle only on camera tracks reporting torch support. Handle rejected constraints without disrupting lookup.
- Handle asynchronous ZXing camera-stop failures; prefer raw scan controls, release tracks independently, and accept a single valid frame.
- Explicitly label the source as local/catalog already saved or Open Food Facts.
- For existing catalog entries, continue without rewriting the association by default; offer an explicit optional update action with a reversible checkbox.
- Clarify that the Open Food Facts footer refers to online lookups, not the source of a locally confirmed product.

The exact commit-specific candidate tag is `ghcr.io/iancedev/yuvomi-pantry-scanner:0.1.2-rc.1-<scanner commit prefix>`. The image contains the updated module at `/opt/pantry-scanner/module`. Use the reported image digest, retain the previous module/image for rollback, and replace only the staging module and scanner container. Keep the existing separate data mount, Yuvomi image, and reverse proxy. No automatic deployment or production migration.

Synthetic camera and mocked torch tests do not establish physical-device flashlight compatibility. Retest on the actual mobile device, including permissions, a scan, torch on/off and camera release.
