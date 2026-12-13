import type { Facts, Start } from 'tinfra';
import { log } from '../report';
import { label } from './choose';
import type { Decision } from './choose';
import type { TemplateChange } from './env-template';
import { paint, rich } from './prompt';

/** Animates only ongoing I/O; fast operations, pipes and NO_COLOR don't draw a frame. */
export async function working<T>(message: string, run: () => Promise<T>): Promise<T> {
  if (!rich()) return run();
  const frames = ['⠋', '⠙', '⠹', '⠸', '⠼', '⠴', '⠦', '⠧', '⠇', '⠏'];
  let frame = 0;
  const timer = setInterval(() => {
    process.stderr.write(
      `\r\x1b[2K${paint('cyan', frames[frame % frames.length] ?? '')} ${message}`,
    );
    frame += 1;
  }, 100);
  try {
    return await run();
  } finally {
    clearInterval(timer);
    if (frame > 0) process.stderr.write('\r\x1b[2K');
  }
}

function display(...lines: readonly string[]): void {
  process.stdout.write(`${lines.join('\n')}\n`);
}

/** Shows the files the user is about to approve, before doing any writes. */
export function showWrites(
  template: TemplateChange | undefined,
  withoutEnv: readonly string[],
): void {
  const update = template === undefined ? '' : `.env.example · ${template.names.join(', ')}`;
  if (!rich()) {
    log.info(`Files to write: tinfra.config.ts${update ? `; ${update}` : ''}`);
    return;
  }
  display('', paint('bold', 'Files to write'), '  tinfra.config.ts');
  if (template) display(`  ${update}`);
  if (withoutEnv.length) display(paint('dim', `No .env here · Needs ${withoutEnv.join(', ')}`));
  display('');
}
/** Present the project before any choices, without repeating the selected command. */
export function showProject(name: string, facts: Facts): void {
  const { kind, evidence } = facts.classification;
  const rows = ['', `${paint('cyan', 'tinfra add')}   ${paint('bold', name)}`];
  if (kind !== 'service' && evidence.length) rows.push(paint('dim', evidence.join('; ')));
  if (facts.needs.length) rows.push(paint('dim', `Needs ${facts.needs.join(', ')}`));
  for (const note of facts.notes) rows.push(paint('dim', note));
  display(...rows);
}

export function showStart(
  start: Start,
  alternatives: readonly Start[],
  run: string | undefined,
): void {
  const slow = start.buildsFirst === true ? paint('dim', ' · builds first') : '';
  display(
    `${start.via} ${paint('dim', `· ${start.file}`)}${slow}`,
    ...alternatives.map((other) => paint('dim', otherLine(other, run).trimStart())),
    '',
  );
}

export function showOutcome(name: string, file: string): void {
  display(
    '',
    `Added ${paint('bold', name)} ${paint('dim', `· ${file}`)}`,
    paint('cyan', `tinfra test --only=${name}`),
    '',
  );
}

export function showPort(port: Decision['port']): void {
  for (const line of portLine(port)) display(line.trimStart());
}

function portLine(port: Decision['port']): string[] {
  if (port.kind === 'env') return [`  port: Tinfra's free port goes in ${port.name}`];
  if (port.kind === 'container') return [`  port: ${port.port}`];
  return [`  port: not given (${port.why})`];
}

function otherLine(other: Start, run: string | undefined): string {
  if (run !== undefined) return `  not chosen: ${label(other)}; by --run=${run}`;
  const how =
    other.via === 'Compose'
      ? 'declare it with `tinfra compose`'
      : 'pick it with --run=local or --run=container';
  return `  not chosen: ${label(other)}; ${how}`;
}

/** What the command tells the developer before it asks: what was found, the evidence and what was left out. */
export function describe(
  name: string,
  facts: Facts,
  decision: Decision,
  run: string | undefined,
): string[] {
  const { kind, evidence } = facts.classification;
  const slow =
    decision.start?.buildsFirst === true ? ', builds first so the first start is slow' : '';
  return [
    `${name}  ${kind}  (${evidence.join('; ') || 'no evidence'})`,
    ...(decision.start === undefined
      ? []
      : [`  ${decision.chosen}: ${label(decision.start)}${slow}`]),
    ...portLine(decision.port),
    ...decision.alternatives.map((other) => otherLine(other, run)),
    ...(facts.requiredEnv.length
      ? [`  needs variables this binding does not set: ${facts.requiredEnv.join(', ')}`]
      : []),
    ...(facts.needs.length ? [`  appears to need: ${facts.needs.join(', ')}`] : []),
    ...facts.notes.map((note) => `  note: ${note}`),
  ];
}
