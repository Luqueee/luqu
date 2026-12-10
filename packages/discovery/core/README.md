# @luqu/discovery

Internal source importer interface and diagnostics. Format-specific adapters implement this interface; neither the interface nor adapters start services or generate clients.

`resolveWebDiscovery(adapters, { cwd, signal, levelCap })` runs explicitly supplied
`WebDiscoveryAdapter` values in order. An adapter declares a unique `id` and `level`,
detects whether it applies, and returns JSON evidence and diagnostics. Static
adapters must not execute project code. A non-match never runs discovery or fingerprinting. An
N1 adapter may provide a fingerprint covering every static input, including
detection and adapter version; return `undefined` when that is not possible.
The resolver records matching before/after fingerprints, but does not cache.
N0 fingerprints are never requested, and live results must never be reused from
a source-only cache.

Evidence uses `kind` and `subject` as its identity, a JSON `value`, and
`provenance` (`static` for N1, `observed` for N0). Adapters must use the same
identity for facts they intend to compare. For a route, the value can contain a
pattern and parameter names, while the provenance source identifies its source
file. Divergent values with the same identity appear together in `conflicts`;
all original evidence remains in `evidence`. Diagnostics report limitations and
unsupported or ambiguous cases. Neither evidence nor conflicts become declared
expectations. `level` is the highest matched capability that completed, or
`undefined` when none matched. Cancellation uses the supplied `AbortSignal`.

`FrontendEvidence` carries manager and script facts and diagnostics without
selecting or running anything. A `FrontendAdapter` accepts an explicit project,
manager and script and returns a `StartPlan` or diagnostics. A plan is data:
its command is argv, `{port}` in environment values denotes an allocated port,
and fixed ports remain fixed. Executing it requires separate authorization and
an existing service lifecycle; the contract does not guarantee port availability.

`WebDiscoveryContext.files` is an optional bounded project-file port with the
same `paths`, `read(path)` and `skipped()` shape as Kit's `ProjectFiles`.
Providers may also implement `readInstalledManifest(packageName)` to read only
the requested installed package manifest within their bounds, without listing
dependency directories. Web detectors otherwise read only listed files and
report omitted or truncated inputs as incomplete coverage. Callers that omit
the port retain the existing filesystem-backed CLI behavior.
