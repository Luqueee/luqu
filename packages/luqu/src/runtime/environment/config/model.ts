import type {
  ExpressSourceOptions,
  FastifySourceOptions,
  FiberSourceOptions,
  GinSourceOptions,
} from '../../../sources/core';

export interface LuquSources {
  readonly express: ExpressSourceOptions;
  readonly fastify: FastifySourceOptions;
  readonly fiber: FiberSourceOptions;
  readonly gin: GinSourceOptions;
  readonly descriptor: { readonly path: string; readonly methods?: readonly string[] };
  readonly web: { readonly path?: string; readonly driver?: 'playwright' | 'puppeteer' };
}

export type ServiceSource = {
  readonly [K in keyof LuquSources]: { readonly kind: K } & LuquSources[K];
}[keyof LuquSources];
