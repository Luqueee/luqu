import { mkdirSync, mkdtempSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

const parent = join(fileURLToPath(new URL('../../', import.meta.url)), 'build', 'tmp');

/** A fresh project directory under the ignored `build/tmp`, still inside the workspace so `tinfra` and its dependencies resolve. */
export function scratch(prefix: string): string {
  mkdirSync(parent, { recursive: true });
  return mkdtempSync(join(parent, prefix));
}
