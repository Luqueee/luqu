import { Data } from 'effect';

export class DescriptorImportFailure extends Data.TaggedError('DescriptorImportFailure')<{
  readonly message: string;
  readonly cause: unknown;
}> {}

export class DescriptorImportError extends Error {
  readonly _tag = 'DescriptorImportError';

  constructor(message: string, cause: unknown) {
    super(message, { cause });
    this.name = 'DescriptorImportError';
  }
}
