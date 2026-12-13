import { it } from 'vitest';
import { runKeyValueDriverConformance } from '../../../../src/runtime';
import { memoryKeyValueDriver } from './memory-driver';

for (const check of runKeyValueDriverConformance(memoryKeyValueDriver().driver, {
  outputs: {},
  prefix: 'tinfra:conf:',
}))
  it(`the in-memory driver ${check.name}`, () => check.run());
