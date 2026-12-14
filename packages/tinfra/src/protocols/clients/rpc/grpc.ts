import { client } from './client';
import { bidiStream, clientStream, serverStream, unary } from './methods';
import { handle, serve } from './server';

/** Talks to gRPC services (`client`), plays one inside a test (`serve`, `handle`) and types methods found at runtime. */
export const grpc = {
  client,
  serve,
  handle,
  unary,
  serverStream,
  clientStream,
  bidiStream,
} as const;
