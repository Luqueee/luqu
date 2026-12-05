import type { DiscoveryMethod } from '../selection';

export interface ExpressSourceOptions {
  readonly root: string;
  readonly entry: string;
  readonly operation: {
    readonly id: string;
    readonly path: string;
    readonly method?: DiscoveryMethod;
  };
}

export interface ExpressSourceConfig extends ExpressSourceOptions {
  readonly kind: 'express';
}

export interface FastifySourceOptions {
  readonly root: string;
  readonly entry: string;
  readonly operations: readonly {
    readonly id: string;
    readonly path: string;
    readonly method?: DiscoveryMethod;
  }[];
}

export interface FastifySourceConfig extends FastifySourceOptions {
  readonly kind: 'fastify';
}

export interface FiberSourceOptions {
  readonly root: string;
  readonly analyzer?: string;
  readonly operations: readonly {
    readonly id: string;
    readonly path: string;
    readonly method?: DiscoveryMethod;
  }[];
}

export interface FiberSourceConfig extends FiberSourceOptions {
  readonly kind: 'fiber';
}

export interface GinSourceOptions {
  readonly root: string;
  readonly analyzer?: string;
  readonly operations: readonly {
    readonly id: string;
    readonly path: string;
    readonly method?: DiscoveryMethod;
  }[];
}

export interface GinSourceConfig extends GinSourceOptions {
  readonly kind: 'gin';
}
