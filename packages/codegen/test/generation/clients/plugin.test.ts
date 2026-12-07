import { readFile } from 'node:fs/promises';
import { fromBinary, toBinary } from '@bufbuild/protobuf';
import { FileDescriptorSetSchema } from '@bufbuild/protobuf/wkt';
import { Effect } from 'effect';
import { expect, it } from 'vitest';
import { generateDescriptors, orderedDescriptorSet } from '../../../src/generation/clients/plugin';

it('generates the same clients when descriptor dependencies are listed after dependents', async () => {
  const bytes = await readFile(
    new URL(
      '../../../../compiler/test/importers/descriptors/fixtures/complete.pb',
      import.meta.url,
    ),
  );
  const descriptor = fromBinary(FileDescriptorSetSchema, bytes);
  descriptor.file.reverse();
  const normal = await Effect.runPromise(generateDescriptors(orderedDescriptorSet(bytes)));
  const reversed = await Effect.runPromise(
    generateDescriptors(orderedDescriptorSet(toBinary(FileDescriptorSetSchema, descriptor))),
  );
  expect(reversed).toEqual(normal);
});
