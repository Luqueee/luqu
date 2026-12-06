import type { AcquireContext, Capabilities } from '../resources';
import type { SessionOptions } from './model';

/** What a provider receives to acquire the resource `id`; `report` feeds the session's `onProgress`. */
export function acquireContext(
  id: string,
  session: {
    readonly id: string;
    readonly signal: AbortSignal;
    readonly capabilities: Capabilities;
    readonly onProgress?: SessionOptions['onProgress'];
  },
): AcquireContext {
  const { onProgress, signal, capabilities } = session;
  return {
    id,
    session: session.id,
    signal,
    capabilities,
    report: (message, detail) =>
      onProgress?.({ resource: id, message, ...(detail ? { detail: true } : {}) }),
  };
}
