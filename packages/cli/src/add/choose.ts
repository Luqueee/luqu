import type { Facts, PortSetting, Start } from 'luqu/project';
import { confirm, select } from './prompt';
import type { AddOptions } from './args';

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
type Chooser = Pick<AddOptions, 'run' | 'yes'> & {
  readonly ask: Ask;
  readonly preview?: (start: Start, alternatives: readonly Start[]) => void;
};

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
  const choices = wanted.map((start, index) => ({ value: String(index + 1), label: start.file }));
  const answer = await select(
    options.ask,
    'Which Dockerfile should Luqu build?',
    choices,
    'Do not add this project',
  );
  return wanted[Number(answer) - 1];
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
  const choices = ports.map((port) => ({ value: String(port), label: `${port}/tcp` }));
  const answer = Number(
    await select(
      options.ask,
      'Which port does the container listen on?',
      choices,
      'Do not publish a port',
    ),
  );
  return ports.includes(answer)
    ? { kind: 'container', port: answer }
    : { kind: 'none', why: 'no port was chosen' };
}

async function selectProcessPort(settings: readonly PortSetting[], options: Chooser) {
  const [only] = settings;
  if (settings.length <= 1) return only;
  if (options.yes === true) return undefined;
  const candidates = settings.map((item, index) => ({
    value: String(index + 1),
    label: `${listed([item])} (${item.file})`,
  }));
  const answer = await select(
    options.ask,
    'Which setting controls the server’s port?',
    candidates,
    'Keep the app’s settings',
  );
  return settings[Number(answer) - 1];
}

async function processPort(start: Start, facts: Facts, options: Chooser): Promise<Port> {
  const settings = facts.portSettings;
  if (start.fixesPort === true)
    return {
      kind: 'none',
      why: 'the start script sets the port itself, so a given port is ignored',
    };
  const selected = await selectProcessPort(settings, options);
  if (selected === undefined || !envName.test(selected.name))
    return {
      kind: 'none',
      why:
        settings.length > 1
          ? `no server port chosen from ${listed(settings)}`
          : 'nothing says how the server takes its port',
    };
  const use =
    options.yes === true ||
    settings.length > 1 ||
    (await confirm(options.ask, 'Port', false, [
      `Pick a free port (${selected.name})`,
      'Keep app settings',
    ]));
  return use
    ? { kind: 'env', name: selected.name }
    : { kind: 'none', why: 'using the app’s settings' };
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
  options.preview?.(start, alternatives);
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
