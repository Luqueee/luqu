import type { generateClients as generateClientsImpl } from './clients';
/** Load protobuf tooling only when RPC client generation is requested. */
export const generateClients = async (...args: Parameters<typeof generateClientsImpl>) =>
  (await import('./clients')).generateClients(...args);
