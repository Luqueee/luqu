import type { SourceAdapter, SourceAdapterDefinition } from './model';

export function defineSourceAdapter<TOptions, TContract>(
  definition: SourceAdapterDefinition<TOptions, TContract>,
): SourceAdapter<TContract> {
  return {
    kind: definition.kind,
    version: definition.version,
    ...(definition.dependsOn === undefined ? {} : { dependsOn: definition.dependsOn }),
    discover: (source, context) => definition.discover(definition.decode(source), context),
    fingerprint: (source, context) => definition.fingerprint(definition.decode(source), context),
  };
}
