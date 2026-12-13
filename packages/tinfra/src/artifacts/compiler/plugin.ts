import { Effect } from 'effect';
import type { PortableHttpContract } from '../../protocols/contracts/http';
import { generateClient } from '../generation';

import { HttpGenerationError } from './errors';

export const httpGenerator = {
  id: 'tinfra.http-client',
  version: '1',
  generate: (contract: PortableHttpContract) =>
    Effect.tryPromise({
      try: () => generateClient(contract),
      catch: (cause) => new HttpGenerationError(cause),
    }),
};
