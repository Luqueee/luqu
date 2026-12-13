import type { OperationSelection } from '../selection';

/** Where an Express service is read from; the single operation is the one to import. */
export interface ExpressSourceOptions {
  readonly root: string;
  readonly entry: string;
  readonly operation: OperationSelection;
}

export interface FastifySourceOptions {
  readonly root: string;
  readonly entry: string;
  readonly operations: readonly OperationSelection[];
}

/** What the Go analyzer needs; Fiber and Gin read the same shape. */
export interface GoSourceOptions {
  readonly root: string;
  readonly analyzer?: string;
  readonly operations: readonly OperationSelection[];
}

export type FiberSourceOptions = GoSourceOptions;
export type GinSourceOptions = GoSourceOptions;
