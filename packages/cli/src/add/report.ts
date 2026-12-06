import type { Facts, Start } from '@luqu/kit';
import { label } from './choose';
import type { Decision } from './choose';

function portLine(port: Decision['port']): string[] {
  if (port.kind === 'env') return [`  port: Luqu's free port goes in ${port.name}`];
  if (port.kind === 'container') return [`  port: ${port.port}`];
  return [`  port: not given (${port.why})`];
}

function otherLine(other: Start, run: string | undefined): string {
  if (run !== undefined) return `  not chosen: ${label(other)}; by --run=${run}`;
  const how =
    other.via === 'Compose'
      ? 'declare it with `luqu compose`'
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
