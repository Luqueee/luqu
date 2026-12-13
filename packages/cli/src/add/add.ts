import { realpath } from 'node:fs/promises';
import { basename, join, relative, resolve } from 'node:path';
import { inspect, write } from 'tinfra';
import { log } from '../report';
import { manifestOf } from './binding';
import { choose } from './choose';
import type { Decision } from './choose';
import type { AddOptions, AddResult } from './args';
import { hasEnv, planTemplate, writeTemplate } from './env-template';
import type { TemplateChange } from './env-template';
import { confirm, rich, terminal } from './prompt';
import {
  describe,
  showOutcome,
  showPort,
  showProject,
  showStart,
  showWrites,
  working,
} from './report';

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
    return 'Low confidence: not written by --yes. Run tinfra add without --yes to decide.';
  return undefined;
}

async function declareAndReport(name: string, directory: string, decision: Decision, file: string) {
  const { result, name: bound } = await working('Writing tinfra.config.ts…', () =>
    declare(name, directory, decision, file),
  );
  if (bound !== name) log.warn(`"${name}" is already a binding: this one is "${bound}"`);
  if (result.status === 'printed')
    log.warn(
      `${file} is not a shape that can be extended. Add this by hand:\n${result.text ?? ''}`,
    );
  else if (rich()) showOutcome(bound, file);
  else log.success(`Declared "${bound}" in ${file}. Try: tinfra test --only=${bound}`);
  return { bound, wrote: result.status !== 'printed' };
}

async function review(directory: string, name: string, options: AddOptions) {
  const facts = await working('Inspecting the project…', () => inspect(directory));
  const ask = options.ask ?? terminal;
  if (!rich()) {
    const decision = await choose(facts, { ...options, ask });
    for (const line of describe(name, facts, decision, options.run)) log.info(line);
    return { ask, decision, required: facts.requiredEnv };
  }
  showProject(name, facts);
  const decision = await choose(facts, {
    ...options,
    ask,
    preview: (start, alternatives) => showStart(start, alternatives, options.run),
  });
  if (decision.start !== undefined && options.yes) showPort(decision.port);
  return { ask, decision, required: facts.requiredEnv };
}

async function acceptTemplate(
  template: TemplateChange | undefined,
  ask: NonNullable<AddOptions['ask']>,
  yes: boolean | undefined,
): Promise<TemplateChange | undefined> {
  if (template?.before === undefined) return template;
  const names = template.names.join(', ');
  if (yes === true) {
    log.warn(`.env.example lacks ${names}; rerun interactively to add them`);
    return undefined;
  }
  return (await confirm(ask, `Add ${names} to the existing .env.example?`, false))
    ? template
    : undefined;
}

async function apply(
  reviewed: Awaited<ReturnType<typeof review>>,
  paths: { readonly cwd: string; readonly directory: string; readonly name: string },
  yes: AddOptions['yes'],
) {
  const { ask, decision, required } = reviewed;
  const managed = decision.port.kind === 'env' ? decision.port.name : undefined;
  const missing = required.filter((name) => name !== managed);
  const envPresent = missing.length > 0 && (await hasEnv(paths.cwd));
  const template = await acceptTemplate(
    await planTemplate(paths.cwd, missing, envPresent),
    ask,
    yes,
  );
  showWrites(template, envPresent ? [] : missing);
  if (yes !== true && !(await confirm(ask, 'Write these files?', true, ['Write files', 'Cancel'])))
    return { wrote: false, bound: paths.name };
  const done = await declareAndReport(
    paths.name,
    relative(paths.cwd, paths.directory) || '.',
    decision,
    join(paths.cwd, 'tinfra.config.ts'),
  );
  if (done.wrote && template) {
    await writeTemplate(template);
    log.success(
      `${template.before === undefined ? 'Created' : 'Extended'} .env.example (template only; Tinfra does not load it)`,
    );
  }
  return done;
}

/**
 * Reads one project, says what it recognizes and why, and declares it in `tinfra.config.ts` after
 * the developer confirms (`tinfra add <path>`). It never runs project code. A library, a module or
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
  const name = nameOf(directory);
  const reviewed = await review(directory, name, options);
  const { decision } = reviewed;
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
  const done = await apply(reviewed, { cwd, directory, name }, options.yes);
  return result(done.wrote, done.bound);
}
