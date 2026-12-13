import { mkdtempSync, mkdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { expect, it } from 'vitest';
import { checkConsumerCoverage } from '../../src/consumer/consumer-coverage';

it('rejects a public export or entry missing from installed consumer coverage', () => {
  const root = mkdtempSync(join(tmpdir(), 'tinfra-coverage-'));
  try {
    mkdirSync(join(root, 'packages/example/dist'), { recursive: true });
    writeFileSync(
      join(root, 'packages/example/dist/index.d.ts'),
      'export declare const value: number;\nexport interface Item { value: number }\n',
    );
    const packages = [
      {
        name: 'example',
        path: 'packages/example',
        dependencies: [],
        entries: [
          {
            name: '.',
            source: 'packages/example/src/index.ts',
            output: 'packages/example/dist/index.js',
          },
        ],
      },
    ];
    expect(() =>
      checkConsumerCoverage(
        root,
        packages,
        "import { value } from 'example';",
        "import { value } from 'example';",
      ),
    ).toThrow();
    expect(() =>
      checkConsumerCoverage(
        root,
        packages,
        "import { value } from 'example'; import type { Item } from 'example';",
        "import { value } from 'example';",
      ),
    ).not.toThrow();
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});
