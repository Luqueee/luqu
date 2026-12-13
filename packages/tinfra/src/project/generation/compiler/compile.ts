import { Effect } from 'effect';
import type { PortableContract } from '../../../protocols/contracts/portable';
import type { ContractImporter, ImportDiagnostic, ImportResult } from '../../../sources/core';
import type { ArtifactPlan, ContractGenerator } from '../../../artifacts/compiler';

export type EffectContractImporter<
  TOptions,
  TContract,
  TError,
  TRequirements = never,
> = ContractImporter<TOptions, Effect.Effect<ImportResult<TContract>, TError, TRequirements>>;

export interface CompilationRequest<
  TInput,
  TContract extends PortableContract,
  TImportError,
  TImportRequirements,
  TOptions,
  TGenerateError,
  TGenerateRequirements,
> {
  readonly importer: EffectContractImporter<TInput, TContract, TImportError, TImportRequirements>;
  readonly generator: ContractGenerator<
    NoInfer<TContract>,
    TOptions,
    TGenerateError,
    TGenerateRequirements
  >;
  readonly input: TInput;
  readonly outputOptions: TOptions;
}

export interface CompilationResult<TContract extends PortableContract> {
  readonly contract: TContract;
  readonly diagnostics: readonly ImportDiagnostic[];
  readonly artifacts: ArtifactPlan;
}

export function compile<
  TInput,
  TContract extends PortableContract,
  TImportError,
  TImportRequirements,
  TOptions,
  TGenerateError,
  TGenerateRequirements,
>(
  request: CompilationRequest<
    TInput,
    TContract,
    TImportError,
    TImportRequirements,
    TOptions,
    TGenerateError,
    TGenerateRequirements
  >,
): Effect.Effect<
  CompilationResult<TContract>,
  TImportError | TGenerateError,
  TImportRequirements | TGenerateRequirements
> {
  return Effect.flatMap(request.importer.load(request.input), ({ contract, diagnostics }) =>
    Effect.map(request.generator.generate(contract, request.outputOptions), (artifacts) => ({
      contract,
      diagnostics,
      artifacts,
    })),
  );
}
