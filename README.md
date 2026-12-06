# Luqu

Luqu is a TypeScript-first, contract-driven toolkit for testing infrastructure and services written in any language.

> **Status: experimental and unpublished.** The HTTP adapter and optional OpenAPI compiler are under development; public APIs and runtime support are not yet stable.

## Try the demo

Once the experimental release is published, run one of these with Node 24:

```sh
npx luqu@alpha create demo
pnpm dlx luqu@alpha create demo
bunx luqu@alpha create demo
```

Luqu creates `./luqu-demo` and runs an HTTP test. Edit the project and run
`npm test`, `pnpm test`, or `bun run test` there using the same package manager.
No Docker needed.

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
