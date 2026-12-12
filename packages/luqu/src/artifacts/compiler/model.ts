import type { Effect } from 'effect';
import type { PortableContract } from '@luqu/contracts';

export interface ArtifactPlan {
  readonly files: Readonly<Record<string, string>>;
}

export interface ContractGenerator<
  TContract extends PortableContract,
  TOptions,
  TError,
  TRequirements = never,
> {
  readonly id: string;
  readonly version: string;
  readonly generate: (
    contract: TContract,
    options: TOptions,
  ) => Effect.Effect<ArtifactPlan, TError, TRequirements>;
}
