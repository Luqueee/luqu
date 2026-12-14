import type {
  DescMethodBiDiStreaming,
  DescMethodClientStreaming,
  DescMethodServerStreaming,
  DescMethodUnary,
} from '@bufbuild/protobuf';
import type {
  BidiStreamHandler,
  ClientStreamHandler,
  Handler,
  HandlerFunction,
  ServerStreamHandler,
  UnaryHandler,
} from './model';

/**
 * Pairs a method with the function that answers it. Pass the handlers to `grpc.serve`.
 *
 * @param method - A unary or streaming method descriptor.
 * @param run - Answers the call; throw `GrpcStatusError` to fail it with a status.
 * @returns The handler for `grpc.serve`.
 */
export function handle<M extends DescMethodUnary>(method: M, run: UnaryHandler<M>): Handler;
export function handle<M extends DescMethodServerStreaming>(
  method: M,
  run: ServerStreamHandler<M>,
): Handler;
export function handle<M extends DescMethodClientStreaming>(
  method: M,
  run: ClientStreamHandler<M>,
): Handler;
export function handle<M extends DescMethodBiDiStreaming>(
  method: M,
  run: BidiStreamHandler<M>,
): Handler;
export function handle(method: Handler['method'], run: HandlerFunction): Handler {
  return { method, run };
}
