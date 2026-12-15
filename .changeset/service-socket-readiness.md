---
'tinfra': minor
---

`service()` accepts `ready: { type: 'socket', path }` for a process that listens on a Unix socket, and `files` with a `{dir}` placeholder to write its configuration before it starts.
