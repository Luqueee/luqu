import { execFileSync } from 'node:child_process';
import { resolve } from 'node:path';
import { expect, it } from 'vitest';

const classifier = resolve(import.meta.dirname, '../../src/validation/project-rules/ci-scope.sh');

function classify(paths: string[]): string {
  const input = paths.length ? `${paths.join('\0')}\0` : '';
  return execFileSync('bash', [classifier], { input, encoding: 'utf8' }).trim();
}

it('selects the lightweight path only for explicitly allowed documentation', () => {
  expect(classify(['README.md', 'tooling/architecture/README.md'])).toBe('docs');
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
  for (const paths of changes) expect(classify(paths)).toBe('full');
});
