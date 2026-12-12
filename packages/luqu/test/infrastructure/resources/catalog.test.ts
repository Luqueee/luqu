import { readdirSync } from 'node:fs';
import { basename, extname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import * as exported from '../../../src/infrastructure/resources';
import { checkResourceSpec, defineContainerResource } from '../../../src/infrastructure/resources';
import type { ContainerResourceSpec } from '../../../src/infrastructure/resources';

type Spec = ContainerResourceSpec<never, string>;

function isSpec(value: unknown): value is Spec {
  return typeof value === 'object' && value !== null && 'build' in value && 'name' in value;
}
function specOf(value: unknown): Spec | undefined {
  if (typeof value !== 'function' || !('spec' in value)) return undefined;
  const spec: unknown = value.spec;
  return isSpec(spec) ? spec : undefined;
}
const catalog = Object.values(exported).flatMap((value) => specOf(value) ?? []);

describe('the catalog', () => {
  it.each(catalog.map((spec) => [spec.name, spec] as const))(
    '%s follows the contract',
    (_name, spec) => {
      expect(checkResourceSpec(spec)).toEqual([]);
    },
  );

  it('has unique names', () => {
    expect(new Set(catalog.map((spec) => spec.name)).size).toBe(catalog.length);
  });

  it('exports every resource file, so none is forgotten in the index', () => {
    const root = fileURLToPath(new URL('../../../src/infrastructure/resources/', import.meta.url));
    const files = readdirSync(root, { withFileTypes: true })
      .filter((entry) => entry.isDirectory())
      .flatMap((dir) => readdirSync(`${root}${dir.name}`))
      .map((file) => basename(file, extname(file)));
    expect(catalog.map((spec) => spec.name).toSorted()).toEqual(files.toSorted());
  });
});

describe('checkResourceSpec', () => {
  const ready = { type: 'exec' as const, command: ['ping'] };
  const base = {
    name: 'probe',
    defaultImage: 'probe:1',
    defaultPort: 1000,
    outputs: ['url'] as const,
    build: () => ({ ready, expose: { url: () => 'probe://x' } }),
  };

  it('accepts a conforming spec', () => {
    expect(checkResourceSpec(defineContainerResource(base).spec)).toEqual([]);
  });

  it('rejects what the contract forbids', () => {
    let calls = 0;
    const rules: [string, Spec, RegExp][] = [
      ['latest', { ...base, defaultImage: 'probe:latest' }, /pinned tag/],
      ['untagged', { ...base, defaultImage: 'probe' }, /pinned tag/],
      ['name', { ...base, name: 'Probe_X' }, /lowercase/],
      ['port', { ...base, defaultPort: 70_000 }, /between 1 and 65535/],
      ['outputs', { ...base, outputs: ['dsn'] }, /must match expose/],
      [
        'empty ready',
        {
          ...base,
          build: () => ({ ready: { type: 'exec', command: [] }, expose: base.build().expose }),
        },
        /ready\.command/,
      ],
      [
        'impure',
        { ...base, build: () => ({ ready, expose: { url: () => `probe://${++calls}` } }) },
        /pure/,
      ],
      [
        'reserved',
        { ...base, outputs: ['port'], build: () => ({ ready, expose: { port: () => '1' } }) },
        /reserved/,
      ],
    ];
    for (const [, spec, message] of rules)
      expect(checkResourceSpec(spec).join('\n')).toMatch(message);
  });
});
