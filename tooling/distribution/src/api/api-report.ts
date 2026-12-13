import { existsSync, readFileSync, readdirSync } from 'node:fs';
import { resolve } from 'node:path';
import { rollup } from './rollup';

function isObject(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function readObject(file: string): Record<string, unknown> {
  const value: unknown = JSON.parse(readFileSync(file, 'utf8'));
  if (!isObject(value)) throw new Error(`Expected an object in ${file}`);
  return value;
}

function workspacePaths(root: string): string[] {
  const value = readObject(resolve(root, 'package.json')).workspaces;
  if (!Array.isArray(value) || !value.every((item: unknown) => typeof item === 'string'))
    throw new Error('Expected a list of workspace paths');
  return value;
}

export interface ApiReport {
  baseline: string;
  content: string;
}

function block(title: string, items: readonly string[]): string[] {
  if (items.length === 0) return [];
  const body = items.join('\n\n');
  // Markdown needs a fence longer than any run of backticks inside it (TSDoc examples have some).
  const fence = '`'.repeat(
    Math.max(3, ...[...body.matchAll(/`+/g)].map(([run]) => run.length + 1)),
  );
  return [`## ${title}\n\n${fence}text\n${body}\n${fence}\n`];
}

function entryReport(
  workspacePath: string,
  packageRoot: string,
  name: string,
  [entry, conditions]: [string, unknown],
): ApiReport {
  if (
    !(entry === '.' || /^\.\/[a-zA-Z0-9/_-]+$/.test(entry)) ||
    !isObject(conditions) ||
    typeof conditions.types !== 'string'
  )
    throw new Error(`Unsupported public entry ${name}:${entry}`);
  const { exported, referenced } = rollup(packageRoot, resolve(packageRoot, conditions.types));
  const sections = [
    ...block('Exports', exported),
    ...block('Referenced, not exported', referenced),
  ];
  const filename = entry === '.' ? 'index' : entry.slice(2).replaceAll('/', '--');
  return {
    baseline: `${workspacePath}/etc/${filename}.api.md`,
    content: `# Public API: ${name}${entry === '.' ? '' : entry.slice(1)}\n\n<!-- Changes require maintainer review. -->\n\n${sections.join('\n')}`,
  };
}

function packageReports(root: string, workspacePath: string): ApiReport[] {
  if (workspacePath.includes('*'))
    throw new Error(`Unsupported workspace pattern: ${workspacePath}`);
  const packageRoot = resolve(root, workspacePath);
  const manifest = readObject(resolve(packageRoot, 'package.json'));
  if (typeof manifest.name !== 'string' || !isObject(manifest.exports))
    throw new Error(`Missing public exports in ${workspacePath}`);
  if (Object.keys(manifest.exports).length === 0) {
    if (
      manifest.name === '@tinfra/cli' &&
      isObject(manifest.bin) &&
      typeof manifest.bin['tinfra-cli'] === 'string'
    )
      return [];
    throw new Error(`No public exports in ${workspacePath}`);
  }
  const name = manifest.name;
  return Object.entries(manifest.exports)
    .toSorted(([a], [b]) => a.localeCompare(b))
    .map((entry) => entryReport(workspacePath, packageRoot, name, entry));
}

export function apiReports(root: string): ApiReport[] {
  const reports = workspacePaths(root).flatMap((workspacePath) =>
    packageReports(root, workspacePath),
  );
  if (new Set(reports.map((report) => report.baseline)).size !== reports.length)
    throw new Error('Public entries map to the same API baseline');
  return reports;
}

export function apiDrift(root: string, reports: ApiReport[]): string[] {
  const expected = new Set(reports.map((report) => report.baseline));
  const errors = reports.flatMap((report) => {
    const path = resolve(root, report.baseline);
    return !existsSync(path)
      ? [`Missing API baseline: ${report.baseline}`]
      : readFileSync(path, 'utf8') !== report.content
        ? [`API report drift: ${report.baseline}`]
        : [];
  });
  const directories = workspacePaths(root).map((workspacePath) => `${workspacePath}/etc`);
  for (const directory of directories) {
    const path = resolve(root, directory);
    if (!existsSync(path)) continue;
    for (const entry of readdirSync(path)) {
      const baseline = `${directory}/${entry}`;
      if (entry.endsWith('.api.md') && !expected.has(baseline))
        errors.push(`Obsolete API baseline: ${baseline}`);
    }
  }
  return errors;
}
