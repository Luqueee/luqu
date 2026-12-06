# Luqu

Luqu is a TypeScript-first, contract-driven toolkit for testing infrastructure and services written in any language.

> **Status: experimental and unpublished.** The HTTP adapter and optional OpenAPI compiler are under development; public APIs and runtime support are not yet stable.

## Five-minute quickstart

This example needs Node 24 or newer and pnpm. The alpha packages are **not yet
published**, so the `@alpha` installation below will work only after the release.
No Docker or application framework is needed.

Start in an empty directory and create a small service (also available in this
repository at [`examples/kit/sample`](examples/kit/sample)):

```sh
mkdir luqu-quickstart && cd luqu-quickstart
mkdir service
cat > package.json <<'EOF'
{"name":"luqu-quickstart","private":true,"type":"module"}
EOF
cat > service/package.json <<'EOF'
{"name":"greeter","private":true,"scripts":{"start":"node server.js"}}
EOF
cat > service/server.js <<'EOF'
const http = require('node:http');
const greeting = process.env.GREETING;
if (!greeting) {
  console.error('GREETING is required');
  process.exit(1);
}
http.createServer((_, res) => res.end(greeting))
  .listen(Number(process.env.PORT ?? 3000), '127.0.0.1');
EOF
pnpm add -D luqu@alpha @luqu/cli@alpha
pnpm exec luqu add service --yes
```

`add` inspects the service without running it and creates `luqu.config.ts` and
an `.env.example` containing `GREETING=`. The `--yes` flag accepts the detected
configuration; omit it to review the interactive prompt. Copy the template and
set the value:

```sh
cp .env.example .env
printf "GREETING='Hello, Luqu!'\n" > .env
```

Create a test that uses the generated `service` binding:

```sh
cat > greeting.test.ts <<'EOF'
import assert from 'node:assert/strict';
import { nodeTest } from 'luqu/node-test';
import lq from './luqu.config.ts';

const test = lq.test(nodeTest);
test('greets over HTTP', { needs: ['service'] }, async ({ service }) => {
  const response = await fetch(service.url);
  assert.equal(response.status, 200);
  assert.equal(await response.text(), 'Hello, Luqu!');
});
EOF
(set -a; . ./.env; pnpm exec luqu test --runner=node:test)
```

The subshell exports the variables before running `luqu test`; Luqu does **not**
load `.env` automatically. Source only a trusted, shell-compatible `.env`:
sourcing executes its contents. Luqu starts the service, runs the fixture with
Node's test runner, then stops the service. The test passes when the HTTP
response is `200` with the body `Hello, Luqu!`. Treat `.env` as local
configuration and do not commit secrets.

## Start where you need to

| Approach           | Use case                                                                       |
| ------------------ | ------------------------------------------------------------------------------ |
| Raw HTTP           | Send requests without a contract.                                              |
| Manual contracts   | Validate requests and responses with Standard Schema, without code generation. |
| Imported contracts | Import the supported OpenAPI subset and generate typed HTTP clients.           |

```typescript
import { http } from '@luqu/http';

const client = http.client({ baseUrl: 'https://api.example.test' });
const response = await client.get('/health');

console.log(response.status);
```

See the [HTTP adapter README](packages/adapters/http/README.md) for contract, result, and negative-testing examples, and the [compiler README](packages/compiler/README.md) for supported OpenAPI features and generated-client dependencies.

For CLI project configuration and third-party framework source adapters, see the [Luqu package README](packages/luqu/README.md).

## Explore

- [Examples](examples/) — runnable projects: the `luqu` object, a manual HTTP contract and a real Postgres in Docker.
- [Behavior specifications](openspec/specs/) — implemented capability requirements and scenarios.
- [Product and engineering baseline](docs/specification/LUQU-SPECIFICATION.md) — product direction, engineering requirements and future work.
- [Architecture decisions](docs/decisions/) — accepted decisions and implementation boundaries.
- [Contributor instructions](AGENTS.md) — module boundaries, naming and verification.

## Contributing

Use Bun **1.3.14** and install the pinned dependencies:

```sh
bun install --frozen-lockfile
bun run verify:fast
```

`verify:fast` runs the repository's build, formatting, architecture, OpenSpec, API, lint, type and test checks. Public API changes require maintainer review; the check fails until approved baselines are updated. See the [foundation decision](docs/decisions/0001-engineering-foundation.md) and [Phase 0 plan](docs/decisions/0002-phase-zero-plan.md) for the accepted foundation and repository protection deviation.

For behavior changes, use the project-local OpenSpec skills: explore the change,
propose its capability deltas and `plan.md`, then apply one verified phase at a
time. Review the result before syncing and archiving; approved ADRs and
engineering policies remain authoritative in their own scope. Changes without
behavioral deltas use `skip_specs: true` in their change metadata. Run
`bun run check:specs` to validate the schema and specifications. Agent skills
are installed in `.agents/skills/`; optional workflows such as verification can
be installed through OpenSpec's profile configuration.

For the sandboxed external project runner, see the [external tooling README](tooling/external/README.md).

Pull requests use **squash and merge**. GitHub deletes eligible source branches automatically; delete them manually when it cannot. CI skips dependency installation and code checks only for allowlisted documentation-only changes. Package READMEs, policies, specifications, code and mixed changes run the full checks, as does the weekly run.
