import { it } from 'vitest';
import { runKeyValueDriverConformance } from '../../../../src/runtime';
import { memoryKeyValueDriver } from './memory-driver';

for (const check of runKeyValueDriverConformance(memoryKeyValueDriver().driver, {
  outputs: {},
  prefix: 'tinfra:conf:',
}))
  it(`the in-memory driver ${check.name}`, () => check.run());

for (const check of runKeyValueDriverConformance(memoryKeyValueDriver(undefined, false).driver, {
  outputs: {},
  prefix: 'tinfra:conf:',
  databases: false,
}))
  it(`the in-memory driver without numbered databases ${check.name}`, () => check.run());
