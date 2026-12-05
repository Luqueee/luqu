import type {
  ExpressSourceConfig,
  FastifySourceConfig,
  FiberSourceConfig,
  GinSourceConfig,
} from '@luqu/discovery';

export interface LuquSources {
  readonly express: ExpressSourceConfig;
  readonly fastify: FastifySourceConfig;
  readonly fiber: FiberSourceConfig;
  readonly gin: GinSourceConfig;
}

export type ServiceSource = {
  readonly [K in keyof LuquSources]: { readonly kind: K } & LuquSources[K];
}[keyof LuquSources];
