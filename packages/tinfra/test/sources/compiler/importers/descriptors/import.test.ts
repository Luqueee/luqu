import { createHash } from 'node:crypto';
import { mkdtemp, readFile, rm, symlink, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { create, fromBinary, toBinary } from '@bufbuild/protobuf';
import {
  EnumOptionsSchema,
  EnumValueOptionsSchema,
  FieldDescriptorProto_Type,
  FieldOptions_JSType,
  FieldOptionsSchema,
  FileDescriptorSetSchema,
  MethodOptionsSchema,
  MethodOptions_IdempotencyLevel,
  OneofOptionsSchema,
} from '@bufbuild/protobuf/wkt';
import type { FileDescriptorSet } from '@bufbuild/protobuf/wkt';
import { expect, it } from 'vitest';
import {
  DescriptorImportError,
  importDescriptorSet,
} from '../../../../../src/sources/compiler/importers/descriptors';

const root = join(dirname(fileURLToPath(import.meta.url)), '../../fixtures/descriptors');
const complete = join(root, 'complete.pb');

it('imports wire semantics and provenance deterministically', async () => {
  const contract = await importDescriptorSet(complete, {
    roots: [root],
    methods: ['fixture.Tree.Get'],
  });
  expect(contract).toEqual(
    await importDescriptorSet(complete, { roots: [root], methods: ['fixture.Tree.Get'] }),
  );
  expect(contract.sources).toEqual([
    {
      id: 'root0/complete.pb',
      sha256: createHash('sha256')
        .update(await readFile(complete))
        .digest('hex'),
    },
  ]);
  expect(contract.files).toEqual([
    {
      name: 'service.proto',
      package: 'fixture',
      syntax: 'proto3',
      dependencies: ['shared.proto'],
      publicDependencies: [],
      weakDependencies: [],
      optionDependencies: [],
    },
    {
      name: 'shared.proto',
      package: 'fixture',
      goPackage: 'example.test/fixture;fixture',
      syntax: 'proto3',
      dependencies: [],
      publicDependencies: [],
      weakDependencies: [],
      optionDependencies: [],
    },
  ]);
  expect(contract.services[0]).toMatchObject({
    name: 'fixture.Tree',
    file: 'service.proto',
    methods: [
      {
        fullName: 'fixture.Tree.Get',
        file: 'service.proto',
        kind: 'unary',
        input: 'fixture.Node',
        output: 'fixture.Node',
      },
      { fullName: 'fixture.Tree.Watch', kind: 'server-streaming' },
    ],
  });
  const node = contract.messages.find((message) => message.name === 'fixture.Node');
  expect(node?.oneofs).toEqual(['choice']);
  expect(node?.reservedNames).toEqual(['old_value']);
  expect(node?.reservedRanges).toEqual([
    { start: 7, endExclusive: 8 },
    { start: 9, endExclusive: 12 },
  ]);
  expect(node?.fields).toMatchObject([
    { number: 1, type: { kind: 'scalar', scalar: 'int64' }, presence: 'implicit' },
    { number: 2, type: { kind: 'scalar', scalar: 'uint64' }, presence: 'explicit' },
    { number: 3, type: { kind: 'message', name: 'fixture.Node' }, presence: 'explicit' },
    { number: 4, oneof: 'choice', type: { kind: 'scalar', scalar: 'string' } },
    { number: 5, oneof: 'choice', type: { kind: 'scalar', scalar: 'bytes' } },
    { number: 6, type: { kind: 'enum', name: 'fixture.Status' } },
  ]);
  expect(contract.enums[0]).toMatchObject({
    name: 'fixture.Status',
    reservedNames: ['STATUS_OLD'],
    reservedRanges: [{ start: 5, endInclusive: 9 }],
    values: [
      { name: 'STATUS_UNSPECIFIED', number: 0 },
      { name: 'STATUS_READY', number: 1 },
    ],
  });
});

it('rejects missing imports and unknown selected methods with actionable errors', async () => {
  await expect(importDescriptorSet(join(root, 'missing.pb'), { roots: [root] })).rejects.toThrow(
    'missing dependency shared.proto',
  );
  await expect(
    importDescriptorSet(complete, { roots: [root], methods: ['fixture.Tree.Absent'] }),
  ).rejects.toThrow('Unknown selected method');
});

it('accepts selected streaming methods and records their kinds', async () => {
  const contract = await importDescriptorSet(join(root, 'streaming.pb'), {
    roots: [root],
    methods: ['fixture.streaming.Channel.Watch', 'fixture.streaming.Channel.Work'],
  });
  expect(contract.services[0]?.methods.map((m) => [m.name, m.kind])).toEqual([
    ['Unary', 'unary'],
    ['Upload', 'client-streaming'],
    ['Watch', 'server-streaming'],
    ['Work', 'bidirectional-streaming'],
  ]);
});

it('rejects unsupported field types and missing message descriptors', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'tinfra-descriptors-'));
  try {
    const set = fromBinary(FileDescriptorSetSchema, await readFile(complete));
    const field = set.file.find((file) => file.name === 'shared.proto')?.messageType[0]?.field[0];
    if (!field) throw new Error('fixture field missing');
    field.type = FieldDescriptorProto_Type.GROUP;
    await writeFile(join(dir, 'group.pb'), toBinary(FileDescriptorSetSchema, set));
    await expect(importDescriptorSet(join(dir, 'group.pb'), { roots: [dir] })).rejects.toThrow(
      'fixture.Node.value: unsupported field type',
    );
    field.type = FieldDescriptorProto_Type.MESSAGE;
    field.typeName = '.fixture.Missing';
    await writeFile(join(dir, 'missing.pb'), toBinary(FileDescriptorSetSchema, set));
    await expect(importDescriptorSet(join(dir, 'missing.pb'), { roots: [dir] })).rejects.toThrow(
      'missing message descriptor fixture.Missing',
    );
    const file = set.file.find((item) => item.name === 'shared.proto');
    if (!file) throw new Error('fixture file missing');
    file.syntax = 'editions';
    await writeFile(join(dir, 'edition.pb'), toBinary(FileDescriptorSetSchema, set));
    await expect(importDescriptorSet(join(dir, 'edition.pb'), { roots: [dir] })).rejects.toThrow(
      'unsupported syntax editions',
    );
    file.syntax = 'proto3';
    file.name = '../escape.proto';
    await writeFile(join(dir, 'unsafe.pb'), toBinary(FileDescriptorSetSchema, set));
    await expect(importDescriptorSet(join(dir, 'unsafe.pb'), { roots: [dir] })).rejects.toThrow(
      'Invalid or duplicate descriptor file name',
    );
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});

it.each([
  [
    'method idempotency',
    (set: FileDescriptorSet) => {
      const method = set.file.find((file) => file.name === 'service.proto')?.service[0]?.method[0];
      if (!method) throw new Error('fixture method missing');
      method.options = create(MethodOptionsSchema, {
        idempotencyLevel: MethodOptions_IdempotencyLevel.NO_SIDE_EFFECTS,
      });
    },
    'fixture.Tree.Get: unsupported option idempotency_level',
  ],
  [
    'enum value options',
    (set: FileDescriptorSet) => {
      const value = set.file.find((file) => file.name === 'shared.proto')?.enumType[0]?.value[0];
      if (!value) throw new Error('fixture enum value missing');
      value.options = create(EnumValueOptionsSchema, { deprecated: true });
    },
    'fixture.Status.STATUS_UNSPECIFIED: unsupported option deprecated',
  ],
  [
    'field options',
    (set: FileDescriptorSet) => {
      const field = set.file.find((file) => file.name === 'shared.proto')?.messageType[0]?.field[0];
      if (!field) throw new Error('fixture field missing');
      field.options = create(FieldOptionsSchema, { jstype: FieldOptions_JSType.JS_STRING });
    },
    'fixture.Node.value: unsupported option jstype',
  ],
  [
    'oneof options',
    (set: FileDescriptorSet) => {
      const oneof = set.file.find((file) => file.name === 'shared.proto')?.messageType[0]
        ?.oneofDecl[0];
      if (!oneof) throw new Error('fixture oneof missing');
      oneof.options = create(OneofOptionsSchema, { features: {} });
    },
    'fixture.Node.choice: unsupported option features',
  ],
])('rejects unsupported %s instead of dropping it', async (_label, mutate, diagnostic) => {
  const dir = await mkdtemp(join(tmpdir(), 'tinfra-descriptors-'));
  try {
    const set = fromBinary(FileDescriptorSetSchema, await readFile(complete));
    mutate(set);
    const path = join(dir, 'input.pb');
    await writeFile(path, toBinary(FileDescriptorSetSchema, set));
    await expect(importDescriptorSet(path, { roots: [dir] })).rejects.toThrow(diagnostic);
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});

it('preserves explicit enum alias semantics', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'tinfra-descriptors-'));
  try {
    const set = fromBinary(FileDescriptorSetSchema, await readFile(complete));
    const item = set.file.find((file) => file.name === 'shared.proto')?.enumType[0];
    if (!item) throw new Error('fixture enum missing');
    item.options = create(EnumOptionsSchema, { allowAlias: true });
    const path = join(dir, 'input.pb');
    await writeFile(path, toBinary(FileDescriptorSetSchema, set));
    expect((await importDescriptorSet(path, { roots: [dir] })).enums[0]).toMatchObject({
      allowAlias: true,
    });
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});

it('enforces local roots and reports typed failures', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'tinfra-descriptors-'));
  try {
    await symlink(complete, join(dir, 'escape.pb'));
    await expect(
      importDescriptorSet(join(dir, 'escape.pb'), { roots: [dir] }),
    ).rejects.toBeInstanceOf(DescriptorImportError);
    await expect(importDescriptorSet(join(dir, 'escape.pb'), { roots: [dir] })).rejects.toThrow(
      'outside permitted roots',
    );
    await expect(
      importDescriptorSet('https://example.test/descriptor.pb', { roots: [dir] }),
    ).rejects.toThrow('Only local paths');
    await expect(importDescriptorSet(complete, { roots: [] })).rejects.toThrow(
      'explicit source root',
    );
    await writeFile(join(dir, 'bad.pb'), Uint8Array.of(255));
    await expect(importDescriptorSet(join(dir, 'bad.pb'), { roots: [dir] })).rejects.toBeInstanceOf(
      DescriptorImportError,
    );
    await writeFile(join(dir, 'large.pb'), new Uint8Array(1_048_577));
    await expect(importDescriptorSet(join(dir, 'large.pb'), { roots: [dir] })).rejects.toThrow(
      'oversized descriptor',
    );
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});
