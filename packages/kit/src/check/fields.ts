import type { Problem, Ready, Value } from '../manifest';

const envName = /^[A-Za-z_][A-Za-z0-9_]*$/;
const secretName = /^[A-Z_][A-Z0-9_]*$/;
const placeholders = ['host', 'port', 'address'];

function problem(code: string, message: string, hint: string): Problem {
  return { code, message, hint };
}

/** Environment names, and the names of the secrets they read. */
export function envProblems(
  owner: string,
  env: Readonly<Record<string, Value>> | undefined,
): Problem[] {
  const problems: Problem[] = [];
  for (const [name, value] of Object.entries(env ?? {})) {
    if (!envName.test(name))
      problems.push(
        problem(
          'bad-env-name',
          `${owner}: "${name}" is not a valid environment variable name`,
          'Use letters, digits and underscores, not starting with a digit',
        ),
      );
    if (typeof value === 'object' && value.kind === 'secret' && !secretName.test(value.name))
      problems.push(
        problem(
          'bad-secret-name',
          `${owner}: secret "${value.name}" is not an upper-case variable name`,
          'Name the variable the tests read, such as ADMIN_API_TOKEN',
        ),
      );
  }
  return problems;
}

/** A command that must have something to run. */
export function commandProblems(owner: string, command: readonly string[] | undefined): Problem[] {
  return command !== undefined && (command.length === 0 || command[0] === '')
    ? [
        problem(
          'empty-command',
          `${owner}: the command is empty`,
          'Give the program and its arguments as a list, such as ["./server"]',
        ),
      ]
    : [];
}

function positive(value: number | undefined): boolean {
  return value === undefined || (Number.isInteger(value) && value > 0);
}

/** A readiness check with a usable path, command and times. */
export function readyProblems(owner: string, ready: Ready | undefined): Problem[] {
  if (ready === undefined) return [];
  const wait = ready.type === 'started' ? ready.settleMs : ready.timeoutMs;
  const hint =
    'Use { type: "http", path: "/health" }, "tcp", "exec" with a command, or "started" for a worker';
  if (ready.type === 'http' && !ready.path.startsWith('/'))
    return [
      problem(
        'bad-ready',
        `${owner}: the readiness path "${ready.path}" must start with "/"`,
        hint,
      ),
    ];
  if (ready.type === 'exec' && commandProblems(owner, ready.command).length)
    return [problem('bad-ready', `${owner}: the readiness command is empty`, hint)];
  return positive(wait)
    ? []
    : [
        problem(
          'bad-ready',
          `${owner}: the readiness time must be a positive whole number of milliseconds`,
          hint,
        ),
      ];
}

/** A port a container can publish. */
export function portProblems(owner: string, port: number | undefined): Problem[] {
  return port === undefined || (Number.isInteger(port) && port >= 1 && port <= 65_535)
    ? []
    : [
        problem(
          'bad-port',
          `${owner}: port ${port} is not between 1 and 65535`,
          'Give the port the program listens on inside the container',
        ),
      ];
}

/** Extra outputs: their names must not shadow the built-in ones and their templates use known placeholders. */
export function exposeProblems(
  owner: string,
  expose: Readonly<Record<string, string>> | undefined,
): Problem[] {
  const problems: Problem[] = [];
  for (const [name, template] of Object.entries(expose ?? {})) {
    if (placeholders.includes(name) || !/^[a-z][A-Za-z0-9]*$/.test(name))
      problems.push(
        problem(
          'bad-expose',
          `${owner}: "${name}" cannot be an extra output name`,
          'Use a new camelCase name; host, port and address already exist',
        ),
      );
    const unknown = [...template.matchAll(/\{(\w*)\}/g)]
      .map((match) => match[1] ?? '')
      .find((word) => !placeholders.includes(word));
    if (unknown !== undefined)
      problems.push(
        problem(
          'bad-expose',
          `${owner}: output "${name}" uses {${unknown}}`,
          'Only {host}, {port} and {address} are available',
        ),
      );
  }
  return problems;
}
