import { realpath } from 'node:fs/promises';
import { basename, join, relative, resolve } from 'node:path';
import { inspect, write } from '@luqu/kit';
import { log } from '../report';
import { manifestOf } from './binding';
import { choose } from './choose';
import type { Decision } from './choose';
import type { AddOptions, AddResult } from './model';
import { confirm, terminal } from './prompt';
import { describe } from './report';

/** The folder name as a binding name: lowercase, hyphens, starting with a letter. */
function nameOf(directory: string): string {
  const base = basename(directory)
    .toLowerCase()
    .replaceAll(/[^a-z0-9]+/g, '-')
    .replaceAll(/^-+|-+$/g, '');
  if (base === '') return 'app';
  return /^[a-z]/.test(base) ? base : `p-${base}`;
}

/** Writes the binding under a name that is free: a taken name is never replaced, it gets a suffix. */
async function declare(name: string, directory: string, decision: Decision, file: string) {
  for (let attempt = 1; attempt < 20; attempt += 1) {
    const candidate = attempt === 1 ? name : `${name}-${attempt}`;
    const result = await write(manifestOf(candidate, directory, decision), file);
    if (!result.skipped.includes(candidate)) return { result, name: candidate };
  }
  throw new Error(`Too many bindings named like ${name}`);
}

/** Why nothing is written, or undefined when the decision can be declared. */
function refusal(decision: Decision, yes: boolean | undefined): string | undefined {
  if (decision.chosen === 'none') return `${decision.why}; no file changed`;
  if (yes === true && decision.confidence === 'low')
    return 'Low confidence: not written by --yes. Run luqu add without --yes to decide.';
  return undefined;
}

async function declareAndReport(name: string, directory: string, decision: Decision, file: string) {
  const { result, name: bound } = await declare(name, directory, decision, file);
  if (bound !== name) log.warn(`"${name}" is already a binding: this one is "${bound}"`);
  if (result.status === 'printed')
    log.warn(
      `${file} is not a shape that can be extended. Add this by hand:\n${result.text ?? ''}`,
    );
  else log.success(`Declared "${bound}" in ${file}. Try: luqu test --only=${bound}`);
  return { bound, wrote: result.status !== 'printed' };
}

/**
 * Reads one project, says what it recognizes and why, and declares it in `luqu.config.ts` after
 * the developer confirms (`luqu add <path>`). It never runs project code. A library, a module or
 * a project it does not recognize is reported and changes nothing. An existing configuration is
 * extended with the new binding; a shape that cannot be extended is left alone and the binding to
 * add is printed.
 *
 * @param options - The project, whether to ask, and how to start it when there is a choice.
 * @returns What was chosen and whether the configuration changed.
 * @throws If a question is needed and nothing can answer it, or the manifest is not valid.
 */
export async function addProject(options: AddOptions): Promise<AddResult> {
  const cwd = await realpath(options.cwd ?? process.cwd());
  const directory = resolve(cwd, options.path);
  const facts = await inspect(directory);
  const name = nameOf(directory);
  const ask = options.ask ?? terminal;
  const decision = await choose(facts, { ...options, ask });
  for (const line of describe(name, facts, decision, options.run)) log.info(line);
  const alternatives = decision.alternatives.map((start) => start.via);
  const result = (wrote: boolean, bound = name): AddResult => ({
    name: bound,
    chosen: decision.chosen,
    alternatives,
    wrote,
  });
  const reason = refusal(decision, options.yes);
  if (reason !== undefined) {
    log.warn(reason);
    return result(false);
  }
  if (options.yes !== true && !(await confirm(ask, 'Write luqu.config.ts?', true)))
    return result(false);
  const done = await declareAndReport(
    name,
    relative(cwd, directory) || '.',
    decision,
    join(cwd, 'luqu.config.ts'),
  );
  return result(done.wrote, done.bound);
}
