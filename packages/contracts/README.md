# @luqu/contracts

Protocol contract types and declaration functions. The `http` module owns executable HTTP operation definitions and the portable HTTP representation. Manual contracts do not require the compiler.

Executable operations support GET, POST, PUT, PATCH and DELETE. Existing GET declarations with a flat `params` schema remain supported. Structured declarations use `input` with Standard Schemas for `path`, `query`, `headers`, and/or `body`; request schema outputs are wire values, not reverse codecs. A schema accepting `undefined` makes its location optional. A status-specific `responses` map may declare an empty response with `undefined` (for example, `{ 204: undefined }`).

Portable HTTP operations reference schema IDs for parameters and optional request bodies, and preserve parameter location and requiredness. The supported query array representation is form style with explode true.

`decodeWebContract` validates a portable version 1 web contract at an external-data boundary. Each page has an explicit stable `id`, route `path`, provenance (`declared`, `static`, or `observed` and its `source`), and elements. Elements have their own ID and provenance and either a semantic locator (`role`, `label`, `testId`, or `text`) or an `opaque` diagnostic. An observation is evidence, not an expectation.

Pages may also declare a `route` with a `pattern` such as `/users/:id` and
its ordered `parameters`, while `path` remains the concrete page path.
`routeEvidence` stores separate static or observed route facts; optional
`routeAssociations` explicitly map a page ID to an evidence subject and
source. Neither field promotes a finding to a declared page.
