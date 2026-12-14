import { create, createFileRegistry, fromBinary, toBinary } from '@bufbuild/protobuf';
import type {
  DescMethod,
  Message,
  DescMethodBiDiStreaming,
  DescMethodClientStreaming,
  DescMethodServerStreaming,
  DescMethodUnary,
} from '@bufbuild/protobuf';
import type { GenMessage } from '@bufbuild/protobuf/codegenv2';
import {
  FieldDescriptorProto_Label,
  FieldDescriptorProto_Type,
  FileDescriptorProtoSchema,
  FileDescriptorSetSchema,
} from '@bufbuild/protobuf/wkt';
import { Server, ServerCredentials, status } from '@grpc/grpc-js';
import type {
  ServerDuplexStream,
  ServerReadableStream,
  ServerWritableStream,
  UntypedServiceImplementation,
  sendUnaryData,
} from '@grpc/grpc-js';

const file = create(FileDescriptorProtoSchema, {
  name: 'stream.proto',
  package: 'fixture.stream',
  syntax: 'proto3',
  messageType: [
    {
      name: 'Number',
      field: [
        {
          name: 'value',
          number: 1,
          jsonName: 'value',
          type: FieldDescriptorProto_Type.INT64,
          label: FieldDescriptorProto_Label.OPTIONAL,
        },
      ],
    },
  ],
  service: [
    {
      name: 'Counter',
      method: [
        {
          name: 'Double',
          inputType: '.fixture.stream.Number',
          outputType: '.fixture.stream.Number',
        },
        {
          name: 'Count',
          inputType: '.fixture.stream.Number',
          outputType: '.fixture.stream.Number',
          serverStreaming: true,
        },
        {
          name: 'Sum',
          inputType: '.fixture.stream.Number',
          outputType: '.fixture.stream.Number',
          clientStreaming: true,
        },
        {
          name: 'Echo',
          inputType: '.fixture.stream.Number',
          outputType: '.fixture.stream.Number',
          clientStreaming: true,
          serverStreaming: true,
        },
      ],
    },
  ],
});
export const registry = createFileRegistry(create(FileDescriptorSetSchema, { file: [file] }));
const methods = registry.getService('fixture.stream.Counter')?.methods ?? [];

function find(name: string): DescMethod {
  const found = methods.find((item) => item.name === name);
  if (!found) throw new Error(`Missing fixture method ${name}`);
  return found;
}

type NumDesc = GenMessage<Message<'fixture.stream.Number'> & Num>;

const kinds = {
  unary: 'unary',
  server: 'server_streaming',
  client: 'client_streaming',
  bidi: 'bidi_streaming',
} as const;
const isUnary = (m: DescMethod): m is DescMethodUnary<NumDesc, NumDesc> =>
  m.methodKind === kinds.unary;
const isServer = (m: DescMethod): m is DescMethodServerStreaming<NumDesc, NumDesc> =>
  m.methodKind === kinds.server;
const isClient = (m: DescMethod): m is DescMethodClientStreaming<NumDesc, NumDesc> =>
  m.methodKind === kinds.client;
const isBidi = (m: DescMethod): m is DescMethodBiDiStreaming<NumDesc, NumDesc> =>
  m.methodKind === kinds.bidi;

function serverStreaming(method: DescMethod) {
  if (!isServer(method)) throw new Error('not server streaming');
  return method;
}
function clientStreaming(method: DescMethod) {
  if (!isClient(method)) throw new Error('not client streaming');
  return method;
}
function bidiStreaming(method: DescMethod) {
  if (!isBidi(method)) throw new Error('not bidirectional');
  return method;
}

function unary(method: DescMethod) {
  if (!isUnary(method)) throw new Error('not unary');
  return method;
}

export const double = unary(find('Double'));
export const count = serverStreaming(find('Count'));
export const sum = clientStreaming(find('Sum'));
export const echo = bidiStreaming(find('Echo'));

type Num = { value: bigint };

/** Reads `value` of a decoded `Number` message. */
function numberOf(message: unknown): Num {
  const value: unknown =
    typeof message === 'object' && message !== null && Reflect.get(message, 'value');
  if (typeof value !== 'bigint') throw new Error('not a Number message');
  return { value };
}

function definition(method: DescMethod) {
  return {
    path: `/fixture.stream.Counter/${method.name}`,
    requestStream:
      method.methodKind === 'client_streaming' || method.methodKind === 'bidi_streaming',
    responseStream:
      method.methodKind === 'server_streaming' || method.methodKind === 'bidi_streaming',
    requestSerialize: (value: Num) =>
      Buffer.from(toBinary(method.input, create(method.input, value))),
    requestDeserialize: (bytes: Buffer) => numberOf(fromBinary(method.input, bytes)),
    responseSerialize: (value: Num) =>
      Buffer.from(toBinary(method.output, create(method.output, value))),
    responseDeserialize: (bytes: Buffer) => numberOf(fromBinary(method.output, bytes)),
  };
}

export interface Peer {
  readonly address: string;
  /** Metadata values `x-bot-id` that arrived, one per call. */
  readonly seen: string[];
  /** Calls the server saw cancelled by the client. */
  readonly cancelled: () => number;
  close(): Promise<void>;
}

interface Trace {
  readonly seen: string[];
  cancelled: number;
}

/** Records the metadata of a call and whether the client cancelled it. */
function trace(
  call: {
    metadata: { get(key: string): (string | Buffer)[] };
    on(event: 'cancelled', listener: () => void): unknown;
  },
  log: Trace,
) {
  log.seen.push(call.metadata.get('x-bot-id')[0]?.toString() ?? '');
  call.on('cancelled', () => (log.cancelled += 1));
}

/** Count(n) sends 1..n; n < 0 fails with INVALID_ARGUMENT; n = 0 sends 1 and then waits for the client. */
function countHandler(log: Trace) {
  return (call: ServerWritableStream<Num, Num>) => {
    trace(call, log);
    const n = Number(call.request.value);
    if (n < 0)
      return call.emit('error', { code: status.INVALID_ARGUMENT, details: 'negative count' });
    if (n === 0) return void call.write({ value: 1n });
    for (let i = 1; i <= n; i++) call.write({ value: BigInt(i) });
    return call.end();
  };
}

/** Sum answers the total of what it receives; -1 makes it fail with FAILED_PRECONDITION. */
function sumHandler(log: Trace) {
  return (call: ServerReadableStream<Num, Num>, callback: sendUnaryData<Num>) => {
    trace(call, log);
    let total = 0n;
    call.on('data', (message: Num) => {
      if (message.value === -1n)
        return callback({
          code: status.FAILED_PRECONDITION,
          details: 'bad value',
          name: 'x',
          message: 'x',
        });
      total += message.value;
    });
    call.on('end', () => callback(null, { value: total }));
  };
}

/** Echo answers each value with value + 1000 and ends when the client does. */
function echoHandler(log: Trace) {
  return (call: ServerDuplexStream<Num, Num>) => {
    trace(call, log);
    call.on('data', (message: Num) => call.write({ value: message.value + 1000n }));
    call.on('end', () => call.end());
  };
}

/** An in-process server for the three kinds of streaming call. */
export async function peer(): Promise<Peer> {
  const server = new Server();
  const log: Trace = { seen: [], cancelled: 0 };
  const implementation: UntypedServiceImplementation = {
    count: countHandler(log),
    sum: sumHandler(log),
    echo: echoHandler(log),
  };
  server.addService(
    { count: definition(count), sum: definition(sum), echo: definition(echo) },
    implementation,
  );
  const port = await new Promise<number>((resolve, reject) =>
    server.bindAsync('127.0.0.1:0', ServerCredentials.createInsecure(), (error, bound) =>
      error ? reject(error) : resolve(bound),
    ),
  );
  return {
    address: `http://127.0.0.1:${port}`,
    seen: log.seen,
    cancelled: () => log.cancelled,
    close: () => new Promise<void>((resolve) => server.tryShutdown(() => resolve())),
  };
}

/** Reads a stream to its end. */
export async function collect(stream: AsyncIterable<Num>): Promise<bigint[]> {
  const values: bigint[] = [];
  for await (const message of stream) values.push(message.value);
  return values;
}
