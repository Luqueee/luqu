# @luqu/discovery-ts

Static TypeScript and JavaScript framework adapters. Express starts in `src/frameworks/express/`; it follows static GET, POST, PUT, PATCH and DELETE registrations without importing or executing the application. The selected method defaults to POST, and the selected path uses the registered `:parameter` syntax. Unsupported routes and unproven request or response schemas are import errors.

Query inference supports constant field bindings or object destructuring followed by early string guards. Optional strings use `value !== undefined && typeof value !== 'string'`; string arrays require an early `!Array.isArray(value) || !value.every(item => typeof item === 'string')` guard. Dynamic keys, spreads, passing the query object and unproven values are rejected. GET and DELETE cannot read a request body.

Express reconoce `const express = require('express')` de nivel superior cuando `require` no está sombreado, y las respuestas `res.json({...})` con estado implícito 200, también en funciones de expresión. En propiedades explícitas admite `Date.now()` como número solo si `Date` no está sombreado; otras llamadas no prueban su esquema. Las respuestas anticipadas siguen debiendo demostrar un estado de error.

Fastify discovery reads declared JSON schemas without executing handlers. Configure an `operations` array with an id, source path and optional method (default POST). Literal shorthand routes and `route()` registrations are supported, as are local plugins registered with an optional literal prefix. A numeric 2xx response schema is required. Hooks, shared schemas, third-party plugins, dynamic routes and routing or serialization options are rejected rather than inferred.

`nextAppRouter()` and `reactRouterFramework()` return N1
`WebDiscoveryAdapter` values for `resolveWebDiscovery`. They produce static
route evidence, not declared expectations, and never start the application.
Detection accepts the exact installed versions exercised by the phase-2 spikes:
Next.js 15.5.9 and React Router 7.14.2; other or unknown installed versions are
reported as unsupported. These are not supported version ranges.

The Next.js subset reads `app` or `src/app` page files, literal segments,
`[parameter]` segments and route groups; it excludes API handlers. The React
Router subset analyzes literal `route`, `index`, `layout`, and spread `prefix`
calls imported from `@react-router/dev/routes` in `app/routes.ts`. Both adapters
diagnose unsupported or ambiguous constructs and unanalysed configuration
rather than executing it. They provide no fingerprint, so their results are
not cacheable. Configurations, rewrites and runtime state can change effective
routes; static evidence does not establish reachability.

Both web adapters also implement `FrontendAdapter.planStart`. Given unambiguous
manager and script evidence with a known fixed port, they return
`[manager, 'run', script]` as argv and HTTP readiness at `/`. The fixed port is
preserved without setting `PORT`; this is data, not a promise that a provider
can execute the plan. Missing, conflicting or unsafe script and manager evidence,
invalid fixed ports and unknown selected-script ports prevent a plan; other
inspection diagnostics remain visible. An absent fixed port does not prove that
the script accepts `PORT` or arguments, so allocated-port plans cannot be produced
from the current evidence contract. Planning never executes the command or
verifies the effective port. Availability of a fixed port is not guaranteed.
Consumers must resolve executables on each platform, especially Windows command
shims; Windows descendant cleanup is not guaranteed by this plan.
