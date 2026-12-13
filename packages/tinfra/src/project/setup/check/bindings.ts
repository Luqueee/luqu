import type { Binding, Problem, Ready } from '../manifest';
import {
  commandProblems,
  envProblems,
  exposeProblems,
  portProblems,
  readyProblems,
} from './fields';
import { pathProblem } from './naming';
import { supportedEngines } from './references';

function compact(items: readonly (Problem | undefined)[]): Problem[] {
  return items.filter((item): item is Problem => item !== undefined);
}

function databaseProblems(binding: Extract<Binding, { kind: 'database' }>): Problem[] {
  const { name, engine } = binding;
  if (!supportedEngines.includes(engine))
    return [
      {
        code: 'unsupported-engine',
        message: `${name}: Tinfra has no resource for the database engine "${engine}"`,
        hint: `Use a container instead: .container("${name}", { image: "${engine}:<version>", port: <its port> }); the supported engines are ${supportedEngines.join(' and ')}`,
      },
    ];
  return engine === 'postgres'
    ? []
    : compactIf(binding.isolate !== undefined || binding.database !== undefined, {
        code: 'engine-option',
        message: `${name}: ${engine} has no database name and cannot be isolated per test`,
        hint: 'Remove database and isolate, or use postgres',
      });
}

function kindProblems(
  owner: string,
  what: string,
  ready: Ready | undefined,
  refused: readonly string[],
): Problem[] {
  if (ready === undefined || !refused.includes(ready.type)) return [];
  return [
    {
      code: 'bad-ready',
      message: `${owner}: ${what} cannot use a "${ready.type}" readiness check`,
      hint:
        ready.type === 'exec'
          ? 'Use "http" or "tcp" for a service, or "started" for a worker with no port'
          : 'Use "http", "tcp" or "exec" for a container',
    },
  ];
}

function compactIf(condition: boolean, item: Problem): Problem[] {
  return condition ? [item] : [];
}

function webClientProblems(owner: string, value: unknown): Problem[] {
  if (value === undefined) return [];
  const driver =
    typeof value === 'object' && value !== null && !Array.isArray(value) && 'driver' in value
      ? value.driver
      : undefined;
  return driver === 'playwright' || driver === 'puppeteer'
    ? []
    : [
        {
          code: 'web-driver',
          message: `${owner}: a web client needs an explicit supported browser driver`,
          hint: "Set webClient.driver to 'playwright' or 'puppeteer'",
        },
      ];
}

function serviceProblems(binding: Extract<Binding, { kind: 'service' }>): Problem[] {
  const owner = binding.name;
  return [
    ...commandProblems(owner, binding.command),
    ...portProblems(owner, binding.port),
    ...compactIf(binding.port !== undefined && binding.ready.type === 'started', {
      code: 'fixed-port-ready',
      message: `${owner}: a fixed port requires HTTP or TCP readiness`,
      hint: 'Use an HTTP or TCP readiness check, or omit the fixed port',
    }),
    ...compactIf(
      binding.port !== undefined &&
        (binding.command.some((arg) => arg.includes('{port}')) ||
          Object.values(binding.env ?? {}).some(
            (value) => typeof value === 'string' && value.includes('{port}'),
          )),
      {
        code: 'fixed-port-placeholder',
        message: `${owner}: a fixed port cannot be combined with {port}`,
        hint: 'Configure the program with its fixed port instead of {port}, or omit the fixed port',
      },
    ),
    ...compact([binding.cwd === undefined ? undefined : pathProblem(owner, 'cwd', binding.cwd)]),
    ...envProblems(owner, binding.env),
    ...readyProblems(owner, binding.ready),
    ...webClientProblems(owner, binding.webClient),
    ...kindProblems(owner, 'a service', binding.ready, ['exec']),
  ];
}

/** What is wrong inside one binding, by kind. */
export function bindingProblems(binding: Binding): Problem[] {
  const owner = binding.name;
  if (binding.kind === 'service') return serviceProblems(binding);
  if (binding.kind === 'database') return databaseProblems(binding);
  const choice: Problem[] =
    (binding.image === undefined) === (binding.build === undefined)
      ? [
          {
            code: 'image-or-build',
            message: `${owner}: a container needs exactly one of image and build`,
            hint: 'Name an image to pull, or a build with the project directory that holds the Dockerfile',
          },
        ]
      : [];
  const build = binding.build;
  return [
    ...choice,
    ...compact([
      build === undefined ? undefined : pathProblem(owner, 'build.context', build.context),
      build?.dockerfile === undefined
        ? undefined
        : pathProblem(owner, 'build.dockerfile', build.dockerfile),
    ]),
    ...portProblems(owner, binding.port),
    ...commandProblems(owner, binding.command),
    ...envProblems(owner, binding.env),
    ...readyProblems(owner, binding.ready),
    ...kindProblems(owner, 'a container', binding.ready, ['started']),
    ...exposeProblems(owner, binding.expose),
  ];
}
