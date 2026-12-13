import { defineHttpContract } from '../../../contracts/http';
import { createHttpClient } from './client';

export const http = {
  client: createHttpClient,
  define: defineHttpContract,
} as const;
