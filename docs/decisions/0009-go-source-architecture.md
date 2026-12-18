# 0009 — Go source discovery architecture, Gin and Fiber adapters

Status: accepted by the maintainer.

## Decision

Go source discovery is split into a framework-neutral core and one analyzer per framework, so Gin could be added without copying Fiber.

1. **Go helper** (`packages/tinfra/analyzer`). `internal/gosource` owns package loading (`go/packages`, with `Config.Context`), source hashing, module-relative locations, located `*Diagnostic` errors, Go type to JSON Schema, route-path helpers and the report types. `internal/frameworks/<name>` owns the recognition of one framework's API. A framework is one `Analyze(ctx, root, selections)` function; `cmd/tinfra-go-discovery` keeps a registry of them. Panic and recover stay inside the analysis packages and are converted to errors at one boundary (Effective Go), and code that does I/O returns errors.
2. **Protocol.** `tinfra-go-discovery <framework> <absolute-module-root> <id> <METHOD> <path> [...]`; the report is version 3. A mismatched helper and bridge fail with a clear message instead of mis-parsing.
3. **Bridge** (`@tinfra/discovery-go`). `helper/` holds the process runner, report decoding, validation, contract mapping, cache fingerprint and analyzer resolution; `fiber/` is a thin adapter (and `gin/` will be). `resolveFiberAnalyzer` is replaced by `resolveGoAnalyzer` (no alias). Pointer naming per framework (`/fiber/<offset>`) is unchanged, so contract ids do not change.
4. **Go quality gates** run in CI over the analyzer: `gofmt`, `goimports -local tinfra.internal`, `go vet`, `staticcheck` (pinned) and `go test`. Tests are table-driven with subtests and `txtar` fixtures; assertions stay in the test functions.

## Gin adapter (`kind: 'gin'`)

Recognized, and everything else rejected with a located diagnostic:

- **Router**: `gin.New()` or `gin.Default()` in `main` or in a declared, argument-free function that returns the `*gin.Engine`; `Group` with a literal prefix (also in a plain `{ }` block); `GET`, `POST`, `PUT`, `PATCH`, `DELETE`. Only the selected routes are interpreted. A tracked router may only be used to register routes, to start serving (`Run`, `RunTLS`, `RunListener`, `net/http` `ListenAndServe` or `Serve`) or be returned by its factory. Routes are matched exactly by method and path (Gin is case-sensitive); a relative path such as `"users"` joins its group prefix as Gin does.
- **Handlers**: a function literal, or a function or method declared in the main package or in another package of the same module (`handlers.List`, `h.Create` with `h` of a type declared there), with one named `*gin.Context` parameter. Each handler body is analyzed with the type information of its own package, and the files of every consulted package are part of the report sources. Packages of other modules, vendored code and handlers held in variables, fields, interfaces or returned by calls are rejected. The context may be used only through the calls below; passing it to another function or capturing it in a closure is rejected.
- **Evidence**: `c.Param`, `c.Params.ByName` (declared path parameters only), `c.Query`, `c.DefaultQuery`, `c.GetQuery` (optional query parameters), `c.GetHeader` (optional header), `ShouldBindJSON`, `BindJSON`, `Bind` on a local struct (POST, PUT and PATCH require one; GET and DELETE reject it), and `JSON`, `IndentedJSON`, `PureJSON`, `AbortWithStatusJSON` with a constant status.
- **Response values**: constants, `nil`, map literals with constant string keys (`gin.H{...}`), and anything whose static type is a supported JSON type. Several responses with the same status become one response whose schema is the `anyOf` of the distinct shapes.
- **`binding` tags**: `required`, `min`, `max`, `len`, `oneof` become `minLength`/`maxLength`/`minimum`/`maximum`/`const`/`enum` and `required`. `min`, `len` and `oneof` need `required` (an absent field is its zero value). A required number must not be zero (`not: {const: 0}`), a required bool is `true`, and a required pointer or slice excludes `null`. Tags inside slice elements are ignored (validators do not dive by default). `email` is rejected: it needs the JSON Schema `format` keyword, which the generated clients' strict Ajv does not accept. Other tags are rejected.
- **Authentication**: `gin.BasicAuth` (route, group or `Use`) declares a required `Authorization` header, and `c.MustGet(gin.AuthUserKey)` is accepted on such routes. Any other middleware (or a second `BasicAuth`) marks its router: a selected route registered on a marked router, or after the marking `Use`, is rejected; routes registered before it, and unselected routes, are unaffected because Gin applies middleware only to routes registered after it.
- **Not modelled**: `BindJSON` and `Bind` answer a failed binding with a plain-text 400 that is not part of the contract; wildcard routes; `c.String`, `Data`, `HTML`, `Redirect`, `Static`, `Any`, `Handle`, `NoRoute`.

## Fiber adapter (`kind: 'fiber'`)

Fiber was the first analyzer and keeps its own subset; user-facing detail is in the [Fiber section of the package README](../../packages/tinfra/README.md). Recognized, and everything else rejected with a located diagnostic:

- **Router**: the app returned by a function called from `main` (`root` is the `main` package, such as `cmd/server`), followed through calls that pass it to functions of the same module (indirect registration, #193). `GET`, `POST`, `PUT`, `PATCH` and `DELETE`.
- **Handlers**: a declared function or method, or a call to a factory returning `fiber.Handler` whose body declares types and returns a `func(c fiber.Ctx) error`; it is analyzed as that closure and the factory arguments are ignored (#193). Middleware before the handler must be a declared factory whose closure reads `Authorization` and ends with `c.Next()`.
- **Conditional registration**: `if x != nil { ... }` without `else` does not make a registration conditional. Any other `if`, loop or `switch` around one, dynamic paths and dynamic groups are rejected as ambiguous.
- **Context helpers** (#194): a handler may pass the context to a same-module, non-generic helper only when the helper's body proves its role: effect-only (`Set`, `Append`, `Locals(key, value)`, no return value), request-body reader (`Body()` decoded by `json.Unmarshal` into its `any` destination; the schema is the destination's static type) or response writer (a constant status and a Fiber Map literal, analyzed as the handler's own response).
- **Not supported**: helpers that read, store or capture the context, generic helpers, methods, helpers of other modules, and responses with a dynamic status or a body taken from a parameter. In particular an envelope such as `result.Data[T]` that sets its status dynamically (`c.Status(r.GetStatusCode())`) is rejected; whether to model it with statuses the handler can prove is an open question.

## Consequences

The TypeScript bridge shrinks per framework to roughly the adapter's names. The helper and the bridge ship at the same package version, so the protocol change needs no compatibility layer. `go.mod` and `go.sum` of the analyzer are not tidy (`go mod tidy -diff` marks `golang.org/x/tools` as direct and adds one `go.sum` line); fixing that touches the offline staging of external cases and is left as a separate change.
