import type { Facts, PortSetting, Start } from '@luqu/kit';
import { confirm } from './prompt';
import type { AddOptions } from './model';

/** How Luqu's port reaches the program, or why it does not. */
export type Port =
  | { readonly kind: 'env'; readonly name: string }
  | { readonly kind: 'container'; readonly port: number }
  | { readonly kind: 'none'; readonly why: string };

export interface Decision {
  readonly chosen: 'process' | 'container' | 'none';
  readonly start?: Start;
  /** Every other way to start it that was found, Compose included. */
  readonly alternatives: readonly Start[];
  readonly port: Port;
  /** `low` is reported but not written by `--yes`. */
  readonly confidence: 'high' | 'medium' | 'low';
  readonly why: string;
}

type Ask = (question: string) => Promise<string>;
type Chooser = Pick<AddOptions, 'run' | 'yes'> & { readonly ask: Ask };

const envName = /^[A-Z][A-Z0-9_]*$/;
const label = (start: Start) => `${start.via} (${start.file})`;
const listed = (settings: readonly PortSetting[]) =>
  settings
    .map((item) => `${item.name}${item.default === undefined ? '' : `=${item.default}`}`)
    .join(', ');

/** The way to start it: by what the project declares most (a Dockerfile, then the language), or what `--run` says. */
async function pickStart(starts: readonly Start[], options: Chooser): Promise<Start | undefined> {
  const images = starts.filter((start) => start.via === 'Dockerfile');
  const local = starts.filter((start) => !['Dockerfile', 'Compose'].includes(start.via));
  const wanted =
    options.run === 'local'
      ? local
      : options.run === 'container'
        ? images
        : images.length
          ? images
          : local;
  if (wanted.length <= 1 || wanted === local) return wanted[0];
  const list = wanted.map((start, index) => `  [${index + 1}] ${start.file}`).join('\n');
  if (options.yes === true)
    throw new Error(
      `Several Dockerfiles, and none is chosen by its name:\n${list}\nRun luqu add without --yes to pick one`,
    );
  const answer = Number.parseInt(
    await options.ask(`Several Dockerfiles:\n${list}\nWhich one? `),
    10,
  );
  return wanted[answer - 1];
}

async function containerPort(start: Start, facts: Facts, options: Chooser): Promise<Port> {
  const found = new Set([
    ...(start.exposes ?? []),
    ...facts.portSettings.flatMap((item) => (item.default === undefined ? [] : [item.default])),
  ]);
  const [only] = [...found];
  if (only !== undefined && found.size === 1) return { kind: 'container', port: only };
  if (found.size === 0)
    return { kind: 'none', why: 'nothing says which port the program listens on' };
  const ports = [...found].toSorted((a, b) => a - b);
  if (options.yes === true)
    return {
      kind: 'none',
      why: `several ports are candidates (${ports.join(', ')}) and none is chosen for you`,
    };
  const answer = Number.parseInt(
    await options.ask(
      `Candidate ports: ${ports.join(', ')}. Which one does the server listen on? `,
    ),
    10,
  );
  return ports.includes(answer)
    ? { kind: 'container', port: answer }
    : { kind: 'none', why: 'no port was chosen' };
}

async function processPort(start: Start, facts: Facts, options: Chooser): Promise<Port> {
  const settings = facts.portSettings;
  if (start.fixesPort === true)
    return {
      kind: 'none',
      why: 'the start script sets the port itself, so a given port is ignored',
    };
  if (settings.length > 1)
    return {
      kind: 'none',
      why: `several port settings (${listed(settings)}) and none is chosen by its name`,
    };
  const [only] = settings;
  if (only === undefined || !envName.test(only.name))
    return { kind: 'none', why: 'nothing says how the server takes its port' };
  const use =
    options.yes === true ||
    (await confirm(options.ask, `Pass Luqu's free port as ${only.name}?`, false));
  return use
    ? { kind: 'env', name: only.name }
    : { kind: 'none', why: `${only.name} was not chosen as the server's port` };
}

/** Decides how to start the project from its facts; asks only when the facts leave a real choice. */
export async function choose(facts: Facts, options: Chooser): Promise<Decision> {
  const { kind } = facts.classification;
  if (kind !== 'service') {
    const what =
      kind === 'unknown'
        ? 'recognizes nothing it can start'
        : `is a ${kind}, not a runnable service`;
    return {
      chosen: 'none',
      alternatives: [],
      port: { kind: 'none', why: what },
      confidence: 'low',
      why: `The project ${what}`,
    };
  }
  const start = await pickStart(facts.starts, options);
  if (start === undefined)
    return {
      chosen: 'none',
      alternatives: facts.starts,
      port: { kind: 'none', why: 'no start' },
      confidence: 'low',
      why: 'No way to start it matches' + (options.run ? ` --run=${options.run}` : ''),
    };
  const alternatives = facts.starts.filter((other) => other !== start);
  const container = start.via === 'Dockerfile';
  const port = container
    ? await containerPort(start, facts, options)
    : await processPort(start, facts, options);
  const confidence = port.kind === 'none' ? 'low' : alternatives.length === 0 ? 'high' : 'medium';
  return {
    chosen: container ? 'container' : 'process',
    start,
    alternatives,
    port,
    confidence,
    why: label(start),
  };
}

export { label };
