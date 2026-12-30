# Yuvomi integration — instructions for contributors and agents

## Required reading before any change

The shared core integration registry is maintained in the public Yuvomi fork:

- [AGENTS.md — shared integration rules](https://github.com/iancedev/yuvomi/blob/integration/registry/AGENTS.md)
- [docs/CORE-PATCHES.md — core patch inventory](https://github.com/iancedev/yuvomi/blob/integration/registry/docs/CORE-PATCHES.md)

Read both files at the current head of `integration/registry` before editing, even when working entirely in this extension. They are the canonical cross-extension handoff; do not rely on chat history or a cached copy. The registry branch is documentation-only, not a build or deployment source.

## Working rules

- Read this extension's own documentation and inspect the actual selected source revisions and workflow definitions. A default branch is not necessarily the tested candidate.
- Prefer extension-local changes. Preserve all existing native integration patches and the other extension's behavior. Do not start a separate competing core fork.
- If a change touches core or a shared contract, update the central patch registry in the same work item: reason, exact upstream and fork revisions, files, tests, rollback/retirement and upstream disposition. Reconcile concurrent updates against actual Git diffs.
- Run the extension's checks and the combined native integration regression suite for Pantry Scanner and Household Presence before declaring a core change compatible. Merge conflicts, skipped gates and unexpected diff changes require investigation, not silent patch removal.
- Treat existing tested candidate commits and image digests as immutable references. Carry this AGENTS.md forward into future development/candidate branches; do not rewrite old candidate history or advance a pinned revision solely for a documentation change.
- Never commit credentials, private infrastructure handoffs, live household data or deployment configuration to public repositories. No production modification or deployment without explicit operator approval. Publishing a tested candidate is not deployment.

## Pantry Scanner-specific invariants

Keep the native Pantry create dialog and its single inventory writer intact. The optional scan handoff, barcode parser and contract must remain version-matched with the core copies. Preserve manual creation, cancel behavior, permissions and the independent sidecar boundary. Verify both the scanner module/sidecar and native Pantry tests, including the shared contract checks documented in CORE-001.

## Release coordination

- Use the exact scanner and core revisions selected by the combined integration workflow, not a floating default branch. The current patch inventory and latest test status live in the linked registry. Do not advance the scanner pin solely for documentation changes.
- Keep production and staging independently configured. Deploy tested exact digests only after operator approval; staging can be stopped between tests. Inspect the active persistent module mount before updating a module, and preserve the independent sidecar and sibling modules.

- Mandatory production release gate: every update requires a verified, private, timestamped backup of all production persistent state (including scanner catalog), matching configuration, module versions, and required secrets; quiesce writers and verify hashes and recovery before promotion. Preserve an independent protected copy. Abort on backup failure; do not assume production data is disposable. Follow the central registry for details.
