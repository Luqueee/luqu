import type { ComposeDiagnostic } from './model';

/** A collection of problems in Compose inputs. */
export class ComposeError extends Error {
  /** Problems found while reading or validating the inputs. */
  readonly diagnostics: readonly ComposeDiagnostic[];

  /**
   * Creates an error for all discovered problems.
   * @param diagnostics - The problems to report.
   */
  constructor(diagnostics: readonly ComposeDiagnostic[]) {
    super(
      diagnostics
        .map((item) =>
          [item.service && `service "${item.service}"`, item.key, item.message]
            .filter(Boolean)
            .join(': '),
        )
        .join('\n'),
    );
    this.name = 'ComposeError';
    this.diagnostics = diagnostics;
  }
}
