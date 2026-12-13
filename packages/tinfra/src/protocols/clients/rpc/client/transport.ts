import type * as Grpc from '@grpc/grpc-js';

type Transport = Pick<
  typeof Grpc,
  'Client' | 'credentials' | 'Metadata' | 'InterceptingCall' | 'status'
>;

function isTransport(value: unknown): value is Transport {
  return (
    typeof value === 'object' &&
    value !== null &&
    'Client' in value &&
    'credentials' in value &&
    'Metadata' in value &&
    'InterceptingCall' in value &&
    'status' in value
  );
}

let loaded: Transport | undefined;

export function transport(): Transport {
  if (!loaded) {
    // A literal require keeps the patched transport in the bundle but defers its initialization.
    const sdk: unknown = require('@grpc/grpc-js');
    if (!isTransport(sdk)) throw new TypeError('Unsupported @grpc/grpc-js module');
    loaded = sdk;
  }
  return loaded;
}
