# Plan

## Scope and decisions

Propose static Protobuf descriptor import and a typed native gRPC unary client, including scoped ownership and a real Kena integration. Streaming, server reflection, remote imports, publication and production services are outside this change. HTTP behavior remains unchanged. The two delta specs describe future behavior, not current support. See `openspec/specs/contract-compilation`, `openspec/specs/http-client`, ADRs 0003 and 0005, and TINFRA-SPECIFICATION §6, §7 and §21.

Architecture: a local FileDescriptorSet is imported into a versioned protocol-specific portable contract; a generator produces codecs and typed bindings as an artifact plan; an optional execution adapter binds the generated methods to a scoped channel. Reuse typed importer/generator orchestration and artifact management, not HTTP's semantics. The CLI's current HTTP-specific adapter registry, cache, preparation, output and generated binding must be generalized without forcing a dependency from compiler or runtime onto an execution adapter. Avoid a universal request/response model or duplicated transport logic. Execution and resource acquisition use Effect at registered boundaries; exported APIs are Promise-based.

The existing `PortableContract` envelope contains version, protocol and sources only; the gRPC contract must explicitly model service/method identity, wire semantics and provenance. The existing `Generated<Client>` manifest and `bindService` are HTTP-specific; generic TypeScript parameters do not make them protocol-neutral. Evaluate an adapter-supplied typed client factory versus a versioned discriminated manifest and preserve existing HTTP callers. A channel exposing only `close()` is not automatically disposable: integrate it into scope disposal and verify reverse dependency order. Use the existing artifact manager rather than assuming the CLI contract writer offers manifest ownership.

### Phase 1 spike evidence and recommendation

- Recommend **Connect-Node 2.1.1 + Connect 2.1.1 and Protobuf-ES 2.10.2**, with `protoc-gen-es` 2.10.2 and a pinned descriptor toolchain, subject to maintainer approval. Use an adapter-supplied typed client factory and scoped disposal rather than hard-coding protocol selection into core. The protocol adapter, importer and codec boundary and their public entries remain proposed, not approved; do not assume `@tinfra/grpc` is permitted. Preserve generated Protobuf-ES message types, including `bigint` 64-bit values and discriminated `oneof`, unless API review decides otherwise. No exact public signatures are approved here.
- In isolated temporary installations, compare those candidates with `@grpc/grpc-js` 1.14.3 and `@grpc/proto-loader` 0.8.0. Use a grpc-js loopback server implementing Kena registry methods and a synthetic fixture; it is not the real Kena implementation. Run Node 24.21.0, Node 25.9.0 and Bun 1.3.14: unary plaintext and TLS calls pass, including Kena optional presence and uint64 maximum, fixture signed/unsigned bounds, oneof, enum and bytes, metadata, trailers, deadline and cancellation. The Connect test also checks an untrusted CA rejection and an INVALID_ARGUMENT response with trailer; grpc-js channels close and the test server shuts down.
- Connect's `AbortSignal` gives CANCELED on all three runtimes; explicitly aborting an active `Http2SessionManager` yields CANCELED on Node but INTERNAL/`NGHTTP2_CANCEL` on Bun 1.3.14. This is an unresolved lifecycle/error mapping risk, not proof that all cancellation modes agree. The manager can reconnect after `abort()`, so the adapter must enforce scope ownership rather than assume `abort()` permanently prevents reuse.
- Protobuf-ES rejects out-of-range signed and unsigned 64-bit values in the tested codec. grpc-js/proto-loader with `longs: String`, `defaults: false` and `oneofs: true` round-trips valid values but wraps out-of-range signed/unsigned values; input validation would be needed. Its descriptor loader uses runtime reflection, and its type generator is not a static codec generator. This favors Protobuf-ES for this contract but does not establish support for all Protobuf features.
- Reproduction: install exact versions in a disposable directory (`npm install --save-exact @connectrpc/connect-node@2.1.1 @connectrpc/connect@2.1.1 @bufbuild/protobuf@2.10.2 @bufbuild/protoc-gen-es@2.10.2 @grpc/grpc-js@1.14.3 @grpc/proto-loader@0.8.0 bun@1.3.14`); compile Kena `registry_service.proto` with `protoc 36.1 -I <proto-dir> --include_imports --include_source_info --descriptor_set_out=registry.pb registry_service.proto`; generate with `protoc --descriptor_set_in=registry.pb --plugin=protoc-gen-es=<plugin> --es_out=target=js:<out> registry_service.proto`. The descriptor-driven JS matched generation directly from `.proto` with source information; omitting source information removed generated comments. Earlier descriptor without source info had SHA-256 `e8dc5d41ac071eb0de79cef2193c5f8dcb99a6ece3688c80c34c383c63eec099`; the source-info descriptor generated from the same local input had SHA-256 `f234aa77a3aa6c03a251f6cbe2dfc4ca4152a404020491ac9154be8ba3070928`. These are local input-specific observations, not cross-version guarantees.
- The temporary assert-based harnesses were executed with `/home/devlabs/.local/share/mise/installs/node/24.21.0/bin/node`, `node` (25.9.0) and `./node_modules/.bin/bun` (1.3.14); each Connect client exercised plaintext and TLS against separate local grpc-js servers, and grpc-js clients exercised both modes against their in-process local server. Package metadata declares Connect packages Apache-2.0 and Protobuf-ES `Apache-2.0 AND BSD-3-Clause`; installed grpc-js/proto-loader trees also contain Apache-2.0, BSD-3-Clause, MIT and ISC. This is not a legal review or an audit of a final pinned dependency graph.
- Not checked: Node 26 used in CI, actual Kena implementation, mTLS, hostname mismatch, streaming, load, network-failure recovery, unknown fields, maps and well-known types. These remain verification requirements where applicable; no production API or dependency is implemented by this spike. Sources: https://connectrpc.com/docs/node/using-clients/ ; https://github.com/bufbuild/protobuf-es ; https://github.com/grpc/grpc-node/tree/master/packages/proto-loader .

### Approvals and risks

The proposal approves neither new packages/modules/entry points nor public signatures, dependencies, policy exceptions or deployment. Obtain maintainer approval for the chosen boundaries and APIs, dependency versions and any deliberate deviation before implementing the affected phase. The specification's historical `@tinfra/grpc` example conflicts with the current capability-oriented technology policy: resolve explicitly rather than assuming a vendor/protocol-named package is approved. Pin tool and descriptor versions; do not overwrite source contracts. Use lossless 64-bit representation and document presence and unknown-field semantics; fail explicitly for unsupported features. Never reuse production credentials or network targets in integration tests.

## Phase 1: Resolve transport and codec selection

**Contracts:** no public changes. Research experiments are isolated and disposable.

**Tests:** real local native-gRPC unary exchange in both supported Node and pinned Bun, including status, metadata/trailers, deadline, cancellation, channel cleanup and TLS; codec round trips for 64-bit boundaries, optional fields, oneof, enums and bytes against descriptors. Compare representative candidates and their direct and transitive licenses.

- [x] 1.1 Complete the spike using exact pinned candidate versions and Kena's registry descriptor; document commands, results, unsupported cases, runtime versions and tradeoffs without adding production dependencies.
- [x] 1.2 Select a transport/codec and reproducible descriptor toolchain based on observed interoperability; record proposed package/module boundary, binding design, public types and dependency versions for maintainer approval.
- [x] 1.3 Run the spike's focused Node and Bun checks and report results and gaps; stop for approval of required boundaries, APIs and dependencies before implementation.

## Phase 2: Portable unary contract and static import

**Contracts:** proposed versioned protocol-specific contract; exact public entries subject to prior approval.

**Tests:** descriptor imports and missing transitive dependencies; recursive types, field numbers, presence, oneof, enum and 64-bit semantics; explicit diagnostics for unsupported selected streaming methods and unsupported message features.

- [x] 2.1 Implement the approved portable model and local FileDescriptorSet importer with deterministic provenance and diagnostics, using the existing importer contract.
- [x] 2.2 Verify focused importer, type and negative tests; run `bun run verify:fast` and applicable §21 checks, recording results. Stop after this phase.

Verification: focused descriptor and compiler tests passed (16 tests), the actual local Kena registry descriptor imported with its two unary methods and reserved fields, and the approved API reports were applied. After implementation, `bun run verify:fast` passed (175 files, 849 tests); the PR CI and clean packaged-consumer check passed.

## Phase 3: Scoped unary client and generation

**Contracts:** approved adapter, client binding and generated artifacts; no Effect in exported signatures.

**Tests:** unary calls and transport failure, application rejection with gRPC OK, metadata and trailers, TLS, cancellation/deadlines, disposal on success and failure, numeric and presence fidelity, deterministic generation, ownership/drift, and unchanged HTTP behavior.

- [x] 3.1 Implement the approved adapter and scoped client lifecycle with one transport implementation, preserving explicit security settings and wire evidence.
- [x] 3.2 Implement generation and protocol-neutral CLI integration using the existing plan and artifact ownership mechanism; preserve HTTP APIs and do not start services during generation.
- [x] 3.3 Run focused adapter, generation, scope, HTTP regression and type tests, plus `bun run verify:fast` and applicable §21 checks; report results and stop after this phase.

TLS to IP addresses uses a bundled gRPC-JS patch to omit IP SNI and explicitly validates the IP subjectAltName without disabling CA verification. Fourteen client tests passed on Bun 1.3.14 and Node 24 and 25. A clean packed consumer passed IPv4, IPv6, DNS, invalid certificate, CA and mutual TLS cases on all three runtimes. Focused importer, client, generation, scope and HTTP tests passed (43 tests); `bun run verify:fast` passed (175 files, 849 tests), and the PR CI and packaged-consumer check passed with the updated Bun version.

## Phase 4: Real Kena interoperability

**Contracts:** no unapproved Kena contract or service changes; use an isolated local test harness if needed.

**Tests:** real `api-music` registry implementation over loopback, `Register` and `Heartbeat`, incorrect key as an application rejection with gRPC OK, and cleanup. The local `Health` peer is a test dependency, not the real music-node process.

- [x] 4.1 Exercise the generated Tinfra client against the real registry implementation with local credentials, an in-memory store and a loopback-only health peer; ensure advertised addresses cannot reach production.
- [x] 4.2 Run the focused real-service integration and applicable `bun run verify:fast`/§21 checks; report runtime, isolation, failures and exact limits. Stop after this phase.

The generated client passed against the unchanged registry implementation in a disposable network namespace with loopback only, synthetic credentials and an in-memory store. Bun 1.3.14 and Node 25.9.0 passed registration, heartbeat, unknown registration and rejection of an incorrect key with gRPC OK; the server observed the maximum uint64 and both present and absent `advertise_host`. The Health peer was a local test double, leases were disabled, and the disposable harness was removed; returned uint64 values and the real music-node were not tested. After implementation, `bun run verify:fast` passed (175 files, 849 tests) and PR CI passed; no production service was tested.
