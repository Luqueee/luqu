# Preserve external case diagnostics

When the integration job fails, retain external case result files so the failing phase and sanitized diagnostic remain available. Verify the behavior of container execution timeouts separately from normal successful CI runs.

- [x] Upload external case result files on integration failure.
- [x] Investigate container execution timeouts and retry behavior.

A Docker test showed that timing out the client leaves the container process running: three timed-out attempts left three overlapping processes. This change preserves diagnostics; it does not change timeout handling.
