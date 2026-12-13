import { client } from './client';
import { handle, serve } from './server';

/** Talks to gRPC services (`client`) and plays one inside a test (`serve`, `handle`). */
export const grpc = { client, serve, handle } as const;
