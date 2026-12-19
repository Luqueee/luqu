import { execFileSync } from 'node:child_process';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';

const rules = resolve(import.meta.dirname, '../../src/validation/project-rules');

function scope(paths: string[]): string {
  const input = paths.length ? `${paths.join('\0')}\0` : '';
  return execFileSync('bash', [resolve(rules, 'ci-scope.sh')], { input, encoding: 'utf8' }).trim();
}

/** `changes` are `[status, path]` pairs, as `git diff --name-status -z --no-renames` prints them. */
function changeset(changes: readonly (readonly [string, string])[]): string {
  const input = changes.map(([status, path]) => `${status}\0${path}\0`).join('');
  return execFileSync('bash', [resolve(rules, 'changeset-required.sh')], {
    input,
    encoding: 'utf8',
  }).trim();
}

/** `diff` is the body of `git diff --no-renames -U0` over API reports and changesets. */
function breaking(diff: string, version: string): string {
  const script = resolve(rules, 'breaking-bump.sh');
  return execFileSync('bash', [script, version], { input: diff, encoding: 'utf8' }).trim();
}

const report = (lines: string) =>
  `diff --git a/packages/tinfra/etc/index.api.md b/packages/tinfra/etc/index.api.md\n--- a/packages/tinfra/etc/index.api.md\n+++ b/packages/tinfra/etc/index.api.md\n@@ -10 +10 @@\n${lines}\n`;
const changesetFile = (level: string) =>
  `diff --git a/.changeset/x.md b/.changeset/x.md\nnew file mode 100644\n--- /dev/null\n+++ b/.changeset/x.md\n@@ -0,0 +1,5 @@\n+---\n+'tinfra': ${level}\n+---\n+\n+Change.\n`;
const removedDeclaration = report(
  '-    keys(pattern?: string): Promise<string[]>;\n+    keys(pattern?: string, options?: KeysOptions): Promise<string[]>;',
);

describe('ci-scope.sh', () => {
  it('selects the lightweight path only for explicitly allowed documentation', () => {
    expect(scope(['README.md', 'tooling/architecture/README.md'])).toBe('docs');
  });

  it('runs full checks for unrecognized, mixed or empty changes', () => {
    const changes = [
      [],
      ['packages/core/src/index.ts'],
      ['README.md', 'packages/core/src/index.ts'],
      ['AGENTS.md'],
      ['docs/specification/TINFRA-SPECIFICATION.md'],
      ['docs/decisions/0001-engineering-foundation.md'],
      ['packages/core/etc/index.api.md'],
      ['packages/adapters/http/README.md'],
      ['.github/workflows/ci.yml'],
      ['tooling/architecture/src/validation/project-rules/ci-scope.sh'],
      ['README.md\npackages/core/src/index.ts'],
    ];
    for (const paths of changes) expect(scope(paths)).toBe('full');
  });
});

describe('changeset-required.sh', () => {
  it('asks for a changeset when package code changes without one', () => {
    expect(changeset([['M', 'packages/tinfra/src/runtime/sweep.ts']])).toBe('missing');
    expect(
      changeset([
        ['M', 'packages/cli/package.json'],
        ['M', 'README.md'],
      ]),
    ).toBe('missing');
    expect(changeset([['M', 'packages/tinfra/etc/tinfra.api.md']])).toBe('missing');
  });

  it('accepts package changes that add or edit a changeset', () => {
    expect(
      changeset([
        ['M', 'packages/tinfra/src/index.ts'],
        ['A', '.changeset/sweep.md'],
      ]),
    ).toBe('ok');
    expect(
      changeset([
        ['M', 'packages/tinfra/src/index.ts'],
        ['M', '.changeset/sweep.md'],
      ]),
    ).toBe('ok');
  });

  it('does not count the changeset README as a changeset', () => {
    expect(
      changeset([
        ['M', 'packages/tinfra/src/index.ts'],
        ['M', '.changeset/README.md'],
      ]),
    ).toBe('missing');
  });

  it('accepts a release pull request, which consumes changesets', () => {
    const release = [
      ['M', 'packages/tinfra/package.json'],
      ['D', '.changeset/sweep.md'],
      ['M', 'CHANGELOG.md'],
    ] as const;
    expect(changeset(release)).toBe('ok');
  });

  it('needs no changeset for package READMEs, tests or changes outside the packages', () => {
    const changes: (readonly [string, string])[][] = [
      [],
      [['M', 'packages/tinfra/README.md']],
      [['A', 'packages/tinfra/test/runtime/sweep.test.ts']],
      [['M', 'packages/tinfra/typetest/environment.ts']],
      [['M', 'packages/tinfra/src/runtime/sweep.test.ts']],
      [
        ['M', '.github/workflows/ci.yml'],
        ['M', 'tooling/distribution/README.md'],
        ['M', 'CHANGELOG.md'],
      ],
    ];
    for (const change of changes) expect(changeset(change)).toBe('ok');
  });
});

describe('breaking-bump.sh', () => {
  it('asks for a breaking bump when a report loses a declaration line', () => {
    expect(breaking(removedDeclaration, '0.3.0')).toBe('missing');
    expect(breaking(removedDeclaration + changesetFile('patch'), '0.3.0')).toBe('missing');
  });

  it('accepts a minor before 1.0 and only a major from 1.0', () => {
    expect(breaking(removedDeclaration + changesetFile('minor'), '0.3.0')).toBe('ok');
    expect(breaking(removedDeclaration + changesetFile('"minor"'), '0.3.0')).toBe('ok');
    expect(breaking(removedDeclaration + changesetFile('minor'), '1.2.0')).toBe('missing');
    expect(breaking(removedDeclaration + changesetFile('major'), '1.2.0')).toBe('ok');
  });

  it('ignores doc comments, additions and removals outside the reports', () => {
    expect(breaking(report('-     * At most `limit` keys.\n+     * Every key.'), '0.3.0')).toBe(
      'ok',
    );
    expect(breaking(report('+    ttl(key: string): Promise<number>;'), '0.3.0')).toBe('ok');
    const deletedChangeset = `diff --git a/.changeset/x.md b/.changeset/x.md\ndeleted file mode 100644\n--- a/.changeset/x.md\n+++ /dev/null\n@@ -1,2 +0,0 @@\n----\n-'tinfra': minor\n`;
    expect(breaking(deletedChangeset, '0.3.0')).toBe('ok');
    expect(breaking('', '0.3.0')).toBe('ok');
  });

  it('does not count the changeset README as a changeset', () => {
    const readme = changesetFile('minor').replaceAll('.changeset/x.md', '.changeset/README.md');
    expect(breaking(removedDeclaration + readme, '0.3.0')).toBe('missing');
  });
});
