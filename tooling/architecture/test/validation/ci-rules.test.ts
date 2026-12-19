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
