import type { WebBindingMetadata, TestOptions } from 'tinfra';
import { terminal } from '../add';

export const usage =
  'Usage: tinfra [--verbose] <create demo|add <path> [--yes] [--run=local|container]|discover-web|generate [name] [--type web] [--output <path>] [--check]|test [--runner=vitest|node:test] [--only=<binding>,...] [--generate] [--type web] [--output <path>] [file...]|introspect <name> [--check]|compose <name> <file>... [--output <path>] [--check]|clean>';

/** Whether the user asked for help: `--help` or `-h` anywhere. Nothing is started for it. */
export const wantsHelp = (args: readonly string[]) =>
  args.some((argument) => argument === '--help' || argument === '-h');

export type CommandOptions = TestOptions;

type ConsentNotice = Parameters<NonNullable<CommandOptions['onWebConsent']>>[2];
export function askWebConsent(
  name: string,
  metadata: WebBindingMetadata,
  notice: ConsentNotice,
): Promise<boolean> {
  if ([name, metadata.cwd, String(metadata.port), notice.target].some(metadata.containsProtected))
    throw new Error('Live observation cannot safely disclose its configured target for consent.');
  if (!process.stdin.isTTY || !process.stderr.isTTY)
    throw new Error(
      'Live web observation needs explicit terminal consent; no service or browser was started.',
    );
  return terminal(
    [
      `Live observation will start service "${name}".`,
      `Command: ${JSON.stringify(metadata.command)}`,
      'Protected command arguments are hidden; execution uses the original arguments.',
      `Working directory: ${metadata.cwd}`,
      `Fixed port: ${metadata.port}`,
      `Target: ${notice.target}`,
      `Deadline and limits: ${JSON.stringify(notice.limits)}`,
      `Effects and privacy: ${notice.risks}`,
      `Coverage: ${notice.coverage}`,
      'The service inherits this process environment and its credentials; configured values are not shown.',
      'Type "yes" to allow; anything else declines.',
    ].join('\n'),
  ).then((answer) => answer.trim() === 'yes');
}
