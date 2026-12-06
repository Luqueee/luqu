import { ResourceError } from '@luqu/runtime';
import type { Logs } from './logs';
import type { ProbeProblem } from './model';
import type { Watcher } from './watch';

/** What the probe saw while the session ran. */
export interface Evidence {
  readonly logs: Logs;
  readonly watcher: Watcher;
}

const complaint = /missing|required|not set|unset|undefined|must be set|is empty/i;
const variable = /\b[A-Z][A-Z0-9]*(?:_[A-Z0-9]+)+\b/g;

/** Variable names the program's output complains about, sorted. */
export function missingVariables(lines: readonly string[]): string[] {
  const names = lines
    .filter((line) => complaint.test(line))
    .flatMap((line) => line.match(variable) ?? [])
    .filter((name) => name !== 'LUQU_READY');
  return [...new Set(names)].toSorted();
}

interface Found {
  readonly name: string;
  readonly code: string;
  readonly message: string;
  readonly hint: string;
  readonly tail?: string | undefined;
}

function problem({ name, code, message, hint, tail }: Found): ProbeProblem {
  return { name, code, message, hint, ...(tail === undefined ? {} : { logTail: tail }) };
}

function missingEnv(name: string, state: string, evidence: Evidence): ProbeProblem[] {
  const missing = missingVariables(evidence.logs.lines(name));
  if (!missing.length) return [];
  return [
    problem({
      name,
      code: 'missing-env',
      message: `${name} ${state} and its output complains about variables that are not set: ${missing.join(', ')}`,
      hint: 'Give them in the binding env: a literal, a ref() to another binding, or secret("NAME") for credentials',
      tail: evidence.logs.tail(name),
    }),
  ];
}

function whenExited(name: string, text: string, evidence: Evidence): ProbeProblem[] {
  const status = /Service exited \(code (\w+), signal (\w+)\)/.exec(text);
  if (!status) return [];
  const missing = missingEnv(name, 'exited', evidence);
  if (missing.length) return missing;
  const how = status[1] === 'null' ? `signal ${status[2]}` : `code ${status[1]}`;
  return [
    problem({
      name,
      code: 'exited',
      message: `${name} exited with ${how} before it was ready`,
      hint: 'Read its output: a program that cannot start usually says why; check the command, the working directory and the environment',
      tail: evidence.logs.tail(name),
    }),
  ];
}

function whenListening(name: string, last: string, evidence: Evidence): ProbeProblem {
  const ipv6 = evidence.watcher.onlyIpv6(name);
  if (ipv6 !== undefined)
    return problem({
      name,
      code: 'other-address',
      message: `${name} listens on ::1 port ${ipv6} but the probe connects to 127.0.0.1`,
      hint: 'Make the program listen on 127.0.0.1 (or 0.0.0.0): "localhost" resolved to ::1 there',
    });
  if (last.startsWith('http'))
    return problem({
      name,
      code: 'not-ready',
      message: `${name} answers, but its readiness check did not pass (last: ${last})`,
      hint: 'Check the readiness path and that the program finished starting; its dependencies may be down',
      tail: evidence.logs.tail(name),
    });
  return problem({
    name,
    code: 'no-listener',
    message: `${name} is running but nothing listened on its port in time (last: ${last || 'no answer'})`,
    hint: 'Check its output and whether its dependencies (database, queue, other services) are reachable: a program that cannot reach one often prints a line and listens on nothing',
    tail: evidence.logs.tail(name),
  });
}

function whenSilent(name: string, text: string, evidence: Evidence): ProbeProblem[] {
  if (!text.includes('was not ready within')) return [];
  const last = /\(last: ([^)]*)\)/.exec(text)?.[1] ?? '';
  return [...missingEnv(name, 'is running', evidence), whenListening(name, last, evidence)];
}

/**
 * What a failed binding means, in terms to act on: variables the program reported missing, a port
 * open on another address, nothing listening (with the end of the output) or the exit status.
 */
export function diagnose(error: unknown, evidence: Evidence): ProbeProblem[] {
  if (!(error instanceof ResourceError))
    return [
      problem({
        name: '*',
        code: 'failed',
        message: error instanceof Error ? error.message : String(error),
        hint: 'Run probe again with only: [...] to isolate the binding',
      }),
    ];
  const text = error.cause instanceof Error ? error.cause.message : String(error.cause);
  const known = [...whenExited(error.id, text, evidence), ...whenSilent(error.id, text, evidence)];
  if (known.length) return known;
  const step = error.phase === 'acquire' ? 'starting' : 'becoming ready';
  return [
    problem({
      name: error.id,
      code: 'failed',
      message: `${error.id} failed while ${step}: ${text}`,
      hint: 'Check the image, the command and, for containers, that Docker is running',
      tail: evidence.logs.tail(error.id),
    }),
  ];
}
