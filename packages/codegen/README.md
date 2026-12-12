# @luqu/codegen

HTTP client generation from a portable contract, JSON Schema bundling, and deterministic artifact checks and writes. The generator does not read framework source or start services. Generated clients run with `@luqu/http` and `ajv@8.17.1`; they do not depend on this package or Effect.

`generateOpenApi(contract, title)` produces an in-memory `openapi.yaml` file using OpenAPI 3.1 and info version `1.0.0`. Schema references become components; methods, paths, parameters, JSON bodies and response statuses come from the portable contract. Cookies are not represented by the portable model. Source discovery rejects unknown types rather than emitting permissive schemas. The OpenAPI importer has a separate limit of 20 operations and 128 schemas. Public API additions and the direct `yaml` dependency require maintainer review.

`generateWebModel` accepts a source identifier and its JSON bytes, validates the portable web contract and returns an artifact plan containing `web.ts`: `web` contains declared pages and declared, identifiable elements as literal types; `facts` retains all provenance and opaque diagnostics. IDs are explicit and duplicates fail with provenance. The generated model has no runtime dependencies. Use the artifact manager to check or write the plan; never overwrite it by hand.

When route evidence is present, `web.ts` also exports `routeEvidence`,
`routeAssociations` and `routeDiagnostics`. Only explicit, unambiguous
associations are compared with declared page routes. Missing, unassociated or
ambiguous evidence is diagnosed rather than guessed. The generated `web`
binding includes a declared route only when a person added it to the input.

`writeNewArtifacts(plan, directory)` publishes a complete manifest-backed set only
to an absent destination. Its parent must already exist as a real directory,
and the caller must exclusively control the staging namespace and keep the
parent and its ancestors stable until publication completes. A destination that
exists or appears concurrently is never replaced, even if it is empty.
On POSIX systems the published directory retains the staging directory's
private `0700` permissions, subject to the process umask.
Publication uses `@openclaw/fs-safe@0.29.0` and its native-only
`retainEntryForPublication` operation, without changing its global
configuration or falling back to ordinary rename or copying. The dependency
admits local ext-family, XFS, Btrfs and tmpfs on Linux; APFS and HFS on macOS;
and fixed local NTFS on Windows, subject to native operation availability.
Overlay, FUSE, network and unknown filesystems fail closed. These are dependency
capabilities, not a claim that Luqu has been tested on each platform.
Windows publication also requires nonzero device and inode identities from the
runtime. If either is unavailable, publication fails closed; try a newer Node
release on fixed local NTFS. Node 22.14.0 has been observed to report a zero
device identity, while Node 22.24.0 reported usable identities in a Windows VM.

Failed or interrupted attempts can leave `.luqu-stage-*` directories: do not
infer their ownership from their names or contents, and do not automatically
remove them. If the destination remains absent, a new attempt can use a new
staging directory. An indeterminate or committed-with-error result requires
inspection rather than assuming that nothing was published. These guarantees
concern process interruption, not power-loss durability. The caller must prevent
other actors from replacing the staging entry or changing its contents; the
primitive does not provide source compare-and-swap or protect unstable ancestors.

`writeArtifacts` continues to write into an existing directory, including an
empty one. Its ownership checks and per-file replacement do not make an update
or removal atomic across the set and do not protect against arbitrary concurrent
writers. `checkArtifacts` remains non-mutating. If an interrupted update causes
the next write to reject a file that no longer matches the manifest, move the
entire affected generated directory aside and regenerate at its original path.
Compare the saved copy before discarding it; do not delete the manifest alone or
discard handwritten files that shared the directory.
