import { readFileSync } from 'node:fs';
import { create, createFileRegistry, fromBinary, toBinary } from '@bufbuild/protobuf';
import { FileDescriptorSetSchema } from '@bufbuild/protobuf/wkt';
import { Server, ServerCredentials } from '@grpc/grpc-js';

const registry = createFileRegistry(
  fromBinary(FileDescriptorSetSchema, readFileSync('complete.pb')),
);
const method = registry.getService('fixture.Tree')?.methods.find((item) => item.name === 'Get');
if (!method || method.methodKind !== 'unary') throw new Error('Missing unary fixture method');
const server = new Server();
server.addService(
  {
    get: {
      path: '/fixture.Tree/Get',
      requestStream: false,
      responseStream: false,
      /** @param {import('@bufbuild/protobuf').Message} value */
      requestSerialize: (value) => Buffer.from(toBinary(method.input, value)),
      requestDeserialize: (bytes) => fromBinary(method.input, bytes),
      /** @param {import('@bufbuild/protobuf').Message} value */
      responseSerialize: (value) => Buffer.from(toBinary(method.output, value)),
      responseDeserialize: (bytes) => fromBinary(method.output, bytes),
    },
  },
  {
    /** @param {import('@grpc/grpc-js').ServerUnaryCall<import('@bufbuild/protobuf').Message & { value: bigint }, import('@bufbuild/protobuf').Message>} call
     * @param {import('@grpc/grpc-js').sendUnaryData<import('@bufbuild/protobuf').Message>} callback */
    get: (call, callback) => {
      callback(null, create(method.output, { value: call.request.value + 1n }));
    },
  },
);
server.bindAsync(`127.0.0.1:${process.env.PORT}`, ServerCredentials.createInsecure(), (error) => {
  if (error) throw error;
  console.log(`PID ${process.pid}`);
});
