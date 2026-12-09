import { addProject, parseAdd } from '../add';
import { createDemo } from '../create';
import { log } from '../report';
import { composeInfra } from './compose';
import { discoverWeb } from '../project';
import { checkProjects, generateProjects } from './generate';
import { cleanProjects, introspectProject } from './maintenance';
import { testProjects } from './test';

const usage =
  'Usage: luqu [--verbose] <create demo|add <path> [--yes] [--run=local|container]|discover-web|generate [name] [--check]|test [--runner=vitest|node:test] [--only=<binding>,...] [file...]|introspect <name> [--check]|compose <name> <file>... [--check]|clean>';

const runners = ['vitest', 'node:test'] as const;

const runnerFlag = '--runner=';

const onlyFlag = '--only=';

/** What each command accepts: the `--check` flag, the `--runner` flag and how many names. */
const accepts = {
  generate: { check: true, runner: false, names: [0, 1] },
  test: { check: false, runner: true, only: true, names: [0, Infinity] },
  introspect: { check: true, runner: false, names: [1, 1] },
  compose: { check: true, runner: false, names: [2, Infinity] },
  clean: { check: false, runner: false, names: [0, 0] },
} as const;

function isCommand(value: string | undefined): value is keyof typeof accepts {
  return value !== undefined && Object.hasOwn(accepts, value);
}

function runnerOf(rest: readonly string[]) {
  const flag = rest.find((argument) => argument.startsWith(runnerFlag))?.slice(runnerFlag.length);
  const runner = runners.find((candidate) => candidate === flag);
  if (flag !== undefined && !runner) throw new Error(usage);
  return runner;
}

function onlyOf(rest: readonly string[]) {
  const flag = rest.find((argument) => argument.startsWith(onlyFlag));
  const only = flag?.slice(onlyFlag.length).split(',');
  if (only?.some((name) => name === '')) throw new Error(usage);
  return only;
}

/** Whether the command accepts each flag that was given (`--check` at most once). */
function allowed(
  rule: (typeof accepts)[keyof typeof accepts],
  flags: { readonly check: number; readonly runner: boolean; readonly only: boolean },
): boolean {
  return (
    flags.check <= (rule.check ? 1 : 0) &&
    (rule.runner || !flags.runner) &&
    ('only' in rule || !flags.only)
  );
}

function parse(args: readonly string[]) {
  const [command, ...rest] = args;
  if (!isCommand(command)) throw new Error(usage);
  const rule = accepts[command];
  const runner = runnerOf(rest);
  const only = onlyOf(rest);
  const names = rest.filter(
    (arg) => arg !== '--check' && !arg.startsWith(runnerFlag) && !arg.startsWith(onlyFlag),
  );
  const checks = rest.filter((arg) => arg === '--check').length;
  const [min, max] = rule.names;
  const flags = { check: checks, runner: runner !== undefined, only: only !== undefined };
  if (!allowed(rule, flags) || names.length < min || names.length > max) throw new Error(usage);
  const files = command === 'test' ? names : names.slice(1);
  return {
    command,
    check: checks > 0,
    project: command === 'test' ? undefined : names[0],
    runner,
    only,
    files,
  };
}

async function generate(options: Parameters<typeof generateProjects>[0], check: boolean) {
  if (!check) {
    const generated = await generateProjects(options);
    if (generated.length === 0) log.info('Nothing to generate: this config has no sources');
    for (const { files } of generated) log.success(`Generated ${files.join(', ')}`);
    return;
  }
  const checked = await checkProjects(options);
  if (checked.length === 0) log.info('Nothing to generate: this config has no sources');
  const stale = checked.flatMap(({ stale: files }) => files);
  if (stale.length)
    throw new Error(`Generated files are out of date: ${stale.join(', ')}. Run luqu generate.`);
  for (const { project: name } of checked) log.success(`Up to date: ${name}`);
}

async function add(args: readonly string[]): Promise<void> {
  const options = parseAdd(args);
  if (options === undefined) throw new Error(usage);
  await addProject(options);
}

async function runDemo(args: readonly string[], signal: AbortSignal): Promise<void> {
  if (args.length !== 2 || args[1] !== 'demo') throw new Error(usage);
  const { cwd, manager } = await createDemo(process.cwd(), signal);
  await testProjects({ cwd, runner: 'node:test', files: ['greeting.test.ts'], signal });
  const command = manager === 'bun' ? 'bun run test' : `${manager} test`;
  log.success(`Demo ready in luqu-demo. Run cd luqu-demo && ${command} to try it again.`);
}

type Parsed = ReturnType<typeof parse>;

function runOptions(parsed: Parsed, signal: AbortSignal) {
  const { files, only, project, runner } = parsed;
  return {
    signal,
    files,
    ...(only === undefined ? {} : { only }),
    ...(project === undefined ? {} : { project }),
    ...(runner === undefined ? {} : { runner }),
  };
}

async function dispatch(parsed: Parsed, signal: AbortSignal): Promise<void> {
  const { command, check, project, files } = parsed;
  if (command === 'clean') {
    await cleanProjects({ signal });
    return;
  }
  if (command === 'compose') return composeInfra({ name: project ?? '', files, check });
  if (command === 'introspect') return introspectProject({ signal, name: project ?? '', check });
  if (command === 'test') return testProjects(runOptions(parsed, signal));
  return generate(runOptions(parsed, signal), check);
}

export async function main(args: readonly string[], signal: AbortSignal): Promise<void> {
  if (args[0] === 'create') return runDemo(args, signal);
  if (args[0] === 'add') return add(args.slice(1));
  if (args[0] === 'discover-web') {
    if (args.length !== 1) throw new Error(usage);
    const result = await discoverWeb(process.cwd(), signal);
    process.stdout.write(`${JSON.stringify(result, null, 2)}\n`);
    return;
  }
  return dispatch(parse(args), signal);
}
