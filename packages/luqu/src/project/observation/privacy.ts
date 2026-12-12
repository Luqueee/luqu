import type { WebDiscoveryAdapter } from '../../sources/core';

export function protectedValue(value: unknown, contains: (text: string) => boolean): boolean {
  if (typeof value === 'string') return contains(value);
  if (Array.isArray(value)) return value.some((item: unknown) => protectedValue(item, contains));
  if (value && typeof value === 'object')
    return Object.values(value).some((item: unknown) => protectedValue(item, contains));
  return false;
}

function protectFailure<T>(promise: Promise<T>, contains: (text: string) => boolean): Promise<T> {
  return promise.catch((error: unknown) => {
    if (
      !(error instanceof Error) ||
      contains(error.message) ||
      contains(error.stack ?? '') ||
      error.cause !== undefined
    )
      throw new Error('Web discovery failed; details withheld for privacy.');
    throw error;
  });
}

export function protectAdapter(
  adapter: WebDiscoveryAdapter,
  contains: (text: string) => boolean,
): WebDiscoveryAdapter {
  const filter = <T>(items: readonly T[]): T[] =>
    items.filter((item) => !protectedValue(item, contains));
  const omission = {
    code: 'WEB-PROTECTED-OMITTED',
    message: 'Protected discovery data was omitted.',
  };
  const fingerprint = adapter.fingerprint;
  return {
    ...adapter,
    detect: async (context) => {
      const result = await protectFailure(adapter.detect(context), contains);
      const diagnostics = filter(result.diagnostics);
      return {
        ...result,
        diagnostics:
          diagnostics.length === result.diagnostics.length
            ? diagnostics
            : [...diagnostics, omission],
      };
    },
    discover: async (context) => {
      const result = await protectFailure(adapter.discover(context), contains);
      const evidence = filter(result.evidence);
      const diagnostics = filter(result.diagnostics);
      return {
        evidence,
        diagnostics:
          evidence.length === result.evidence.length &&
          diagnostics.length === result.diagnostics.length
            ? diagnostics
            : [...diagnostics, omission],
      };
    },
    ...(fingerprint
      ? {
          fingerprint: (context: Parameters<typeof fingerprint>[0]) =>
            protectFailure(fingerprint(context), contains),
        }
      : {}),
  };
}
