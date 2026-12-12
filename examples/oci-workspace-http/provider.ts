import { Effect, Result } from 'effect';
import type { Lease, Provider, Resource } from '@luqu/runtime';
import type { NestletClient, WorkspaceLease } from '@nestlet/client';
import { ready, readyMs } from './lifecycle';

export interface WorkspaceServiceOptions {
  readonly imageId: string;
  readonly argv: readonly string[];
  readonly guestTcpPort: number;
  readonly env?: Record<string, string>;
  readonly readyPath?: string;
}

type Outputs = { url: string };
type Client = { connection: Promise<NestletClient>; references: number };

function combine(primary: unknown, cleanup: unknown): AggregateError {
  return new AggregateError([primary, cleanup], 'Workspace operation and cleanup failed');
}

export function workspaceServices(
  connect: () => Promise<NestletClient>,
): (config: WorkspaceServiceOptions) => Resource<Outputs, WorkspaceServiceOptions> {
  const clients = new Map<string, Client>();

  function reserve(session: string, signal: AbortSignal): Client {
    let client = clients.get(session);
    if (!client) {
      const entry: Client = {
        connection: Promise.resolve().then(() => {
          if (entry.references === 1) signal.throwIfAborted();
          return connect();
        }),
        references: 0,
      };
      client = entry;
      clients.set(session, client);
    }
    client.references++;
    return client;
  }

  async function unreserve(session: string, client: Client): Promise<void> {
    if (--client.references !== 0) return;
    clients.delete(session);
    const connection = await client.connection.catch(() => undefined);
    if (connection) await connection.close();
  }

  async function release(session: string, client: Client, lease: WorkspaceLease): Promise<void> {
    let error: unknown;
    let failed = false;
    try {
      await lease.release();
    } catch (cause) {
      failed = true;
      error = cause;
    }
    try {
      await unreserve(session, client);
    } catch (cause) {
      if (failed) throw combine(error, cause);
      throw cause;
    }
    if (failed) throw error;
  }

  const provider: Provider<WorkspaceServiceOptions, Outputs> = {
    kind: 'oci-workspace-http',
    ownership: 'owned',
    outputs: ['url'],
    async acquire(config, _inputs, context) {
      const { signal, session } = context;
      signal.throwIfAborted();
      const path = config.readyPath ?? '/';
      if (!path.startsWith('/') || path.startsWith('//') || path.includes('\\'))
        throw new Error('Invalid readiness path');
      const client = reserve(session, signal);
      let lease: WorkspaceLease | undefined;
      try {
        const connection = await client.connection;
        signal.throwIfAborted();
        const { readyPath: _readyPath, ...workspace } = config;
        lease = await connection.acquire(workspace, { signal });
        void lease.failed.catch(() => {});
        signal.throwIfAborted();
      } catch (error) {
        try {
          if (lease) await release(session, client, lease);
          else await unreserve(session, client);
        } catch (cleanup) {
          throw combine(error, cleanup);
        }
        throw error;
      }
      const acquired = lease;
      const outputs: Outputs = { url: '' };
      const stop = new AbortController();
      let releasing: Promise<void> | undefined;
      let failure: unknown;
      let hasFailed = false;
      void acquired.failed.catch((error: unknown) => {
        hasFailed = true;
        failure = error;
      });
      return {
        outputs,
        failed: acquired.failed,
        async ready({ signal }) {
          const active = AbortSignal.any([signal, stop.signal]);
          const result = await Effect.runPromise(Effect.result(ready(acquired, path)), {
            signal: active,
          }).catch((error: unknown) => {
            if (active.aborted) throw active.reason;
            throw error;
          });
          if (Result.isFailure(result)) throw result.failure;
          active.throwIfAborted();
          if (hasFailed) throw failure;
          outputs.url = result.success;
        },
        release() {
          stop.abort();
          return (releasing ??= release(session, client, acquired));
        },
      } satisfies Lease<Outputs>;
    },
  };
  return (config) => ({ kind: provider.kind, provider, config, inputs: {}, timeoutMs: readyMs });
}
