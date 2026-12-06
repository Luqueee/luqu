import type { Manifest, Problem } from '../manifest';
import { bindingProblems } from './bindings';
import { graphProblems } from './graph';
import { nameProblems } from './naming';

/**
 * Checks a manifest before anything is rendered or started, and reports every problem at once:
 * unsafe or repeated names, references to bindings or outputs that do not exist, cycles, a
 * session-wide binding that uses a database isolated per test, unsupported database engines,
 * absolute paths and paths that leave the project, and malformed fields.
 *
 * @param manifest - The manifest to check.
 * @returns The problems, each with a code, what is wrong and what to change; empty when valid.
 */
export function validate(manifest: Manifest): readonly Problem[] {
  if (manifest.bindings.length === 0)
    return [
      {
        code: 'empty-manifest',
        message: 'The manifest has no bindings',
        hint: 'Add at least one service, container or database',
      },
    ];
  return [
    ...nameProblems(manifest),
    ...manifest.bindings.flatMap(bindingProblems),
    ...graphProblems(manifest),
  ];
}
