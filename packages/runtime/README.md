# @luqu/runtime

Run owned local services inside a scoped environment. Start commands are direct executables. The server either prints `LUQU_READY http://127.0.0.1:<port>` after binding a loopback listener, or the command or environment holds `{port}` and the runtime puts a free loopback port there (`['uvicorn', 'app:app', '--port', '{port}']`, `env: { PORT: '{port}' }`), whatever language the server is in. A configured HTTP check must pass before dependents start. A background worker with no port uses `ready: { type: 'started' }`. Service URL references are resolved within each run.

A command may be a launcher (`npm run start`, `make run`): each service runs in its own process group (on POSIX) and releasing it stops the whole group, then closes its output. A process that left the group, and anything left after a hard kill of the host, is not recovered; on Windows only the child is stopped.
