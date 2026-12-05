import type {
  ExpressSourceOptions,
  FastifySourceOptions,
  FiberSourceOptions,
  GinSourceOptions,
} from '@luqu/discovery';

export interface LuquSources {
  readonly express: ExpressSourceOptions;
  readonly fastify: FastifySourceOptions;
  readonly fiber: FiberSourceOptions;
  readonly gin: GinSourceOptions;
}

export type ServiceSource = {
  readonly [K in keyof LuquSources]: { readonly kind: K } & LuquSources[K];
}[keyof LuquSources];
