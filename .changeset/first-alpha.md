---
'tinfra': minor
---

First experimental release. APIs and CLI output may change before a stable release.

- Run `npx tinfra@alpha create demo` with Node 24 for a local HTTP test without Docker. `pnpm dlx` and `bunx` can launch the same demo.
- Use `tinfra add` to detect and declare a local project, then run integration tests with Node's test runner or Vitest against managed processes and optional container resources.
- Test HTTP contracts and unary gRPC services. Discover supported TypeScript and Go routes; the optional Go analyzer ships for Linux x64 and macOS arm64.
- Use typed database and web clients, including browser drivers for Playwright and Puppeteer. Web discovery covers selected frameworks and observed routes, not arbitrary sites.

Install from the `alpha` dist-tag. The default `latest` tag is not part of this release.
