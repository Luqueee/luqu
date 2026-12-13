# Rename the project to Tinfra

Replace the name Luqu with Tinfra in the packages, import paths, command, configuration file, environment variables, documentation and website. The `luqu` name cannot be published to npm because it is too similar to existing packages, while `tinfra` is reserved. This change keeps behavior, boundaries and public API shape; only names change. The GitHub repository and `luqu.luqueee.dev` keep their current addresses until they are renamed.

## Phase 1 — Rename

- [x] Rename identifiers, paths, package scopes, the CLI binary, `TINFRA_*` variables, generated `.tinfra` directories and the OpenSpec schema.
- [x] Refresh saved observation hashes, API reports and the website social image.
- [x] Run the full verification and the browser, distribution and integration CI jobs.

After refreshing the saved observation hashes and the alphabetical ordering in tests, `verify:fast` passed locally and the browser, distribution, integration and verify CI jobs passed on #157.
