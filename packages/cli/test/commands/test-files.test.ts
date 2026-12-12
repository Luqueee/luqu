import { existsSync } from 'node:fs';
import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { afterAll, expect, it } from 'vitest';
import { testProjects } from 'luqu/project';

let cwd = '';
afterAll(async () => {
  if (cwd) await rm(cwd, { recursive: true, force: true });
});

it('runs only the files given to `luqu test`', async () => {
  cwd = await mkdtemp(join(tmpdir(), 'luqu-test-files-'));
  const entry = resolve('packages/luqu/src/index.ts');
  await writeFile(join(cwd, 'package.json'), '{"type":"module"}');
  await writeFile(
    join(cwd, 'luqu.config.ts'),
    `import { luqu } from ${JSON.stringify(entry)};\nexport default luqu;\n`,
  );
  // Plain scripts: `node --test` runs them as test files, and they work under any runtime.
  for (const name of ['ok', 'bad']) {
    const marker = JSON.stringify(join(cwd, `ran-${name}`));
    await writeFile(
      join(cwd, `${name}.test.mjs`),
      `import { writeFileSync } from 'node:fs';\nwriteFileSync(${marker}, '');\n`,
    );
  }
  await testProjects({ cwd, runner: 'node:test', files: ['ok.test.mjs'] });
  expect(existsSync(join(cwd, 'ran-ok'))).toBe(true);
  expect(existsSync(join(cwd, 'ran-bad'))).toBe(false);
});
