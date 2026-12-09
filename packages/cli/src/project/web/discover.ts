import { decodeWebContract } from '@luqu/contracts';
import { resolveWebDiscovery } from '@luqu/discovery';
import type { WebEvidence } from '@luqu/discovery';
import { nextAppRouter, reactRouterFramework } from '@luqu/discovery-ts';

function routeCandidate(fact: WebEvidence) {
  const value = fact.value;
  if (fact.kind !== 'route' || !value || typeof value !== 'object' || Array.isArray(value))
    throw new Error('Unsupported web discovery evidence');
  return {
    subject: fact.subject,
    ...('file' in value ? { file: value.file } : {}),
    route: {
      pattern: 'pattern' in value ? value.pattern : undefined,
      parameters: 'parameters' in value ? value.parameters : undefined,
    },
    provenance: fact.provenance,
  };
}
/** Produce reviewable evidence without changing the project's contract or generated files. */
export async function discoverWeb(cwd: string, signal: AbortSignal) {
  const result = await resolveWebDiscovery([nextAppRouter(), reactRouterFramework()], {
    cwd,
    signal,
    levelCap: 'N1',
  });
  const candidates = result.evidence.map(routeCandidate);
  const contract = decodeWebContract({
    version: 1,
    protocol: 'web',
    pages: [],
    routeEvidence: candidates,
  });
  return {
    level: result.level,
    routeEvidence: contract.routeEvidence ?? [],
    diagnostics: result.diagnostics,
    conflicts: result.conflicts,
  };
}
