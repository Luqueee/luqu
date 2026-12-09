# @luqu/codegen

HTTP client generation from a portable contract, JSON Schema bundling, and deterministic artifact checks and writes. The generator does not read framework source or start services. Generated clients run with `@luqu/http` and `ajv@8.17.1`; they do not depend on this package or Effect.

`generateOpenApi(contract, title)` produces an in-memory `openapi.yaml` file using OpenAPI 3.1 and info version `1.0.0`. Schema references become components; methods, paths, parameters, JSON bodies and response statuses come from the portable contract. Cookies are not represented by the portable model. Source discovery rejects unknown types rather than emitting permissive schemas. The OpenAPI importer has a separate limit of 20 operations and 128 schemas. Public API additions and the direct `yaml` dependency require maintainer review.

`generateWebModel` accepts a source identifier and its JSON bytes, validates the portable web contract and returns an artifact plan containing `web.ts`: `web` contains declared pages and declared, identifiable elements as literal types; `facts` retains all provenance and opaque diagnostics. IDs are explicit and duplicates fail with provenance. The generated model has no runtime dependencies. Use the artifact manager to check or write the plan; never overwrite it by hand.

When route evidence is present, `web.ts` also exports `routeEvidence`,
`routeAssociations` and `routeDiagnostics`. Only explicit, unambiguous
associations are compared with declared page routes. Missing, unassociated or
ambiguous evidence is diagnosed rather than guessed. The generated `web`
binding includes a declared route only when a person added it to the input.
