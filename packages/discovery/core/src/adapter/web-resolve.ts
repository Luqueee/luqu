import type {
  WebDiscoveryAdapter,
  WebDiscoveryContext,
  WebDiscoveryDiagnostic,
  WebDiscoveryLevel,
  WebDiscoveryResult,
  WebEvidence,
  WebEvidenceConflict,
} from './web-model';

function canonical(value: WebEvidence['value']): string {
  return JSON.stringify(value, (_key, item: unknown) => {
    if (item === null || typeof item !== 'object' || Array.isArray(item)) return item;
    return Object.fromEntries(Object.entries(item).toSorted(([a], [b]) => a.localeCompare(b)));
  });
}

function conflicts(evidence: readonly WebEvidence[]): WebEvidenceConflict[] {
  const groups = new Map<string, WebEvidence[]>();
  for (const fact of evidence) {
    const key = JSON.stringify([fact.kind, fact.subject]);
    const group = groups.get(key);
    if (group) group.push(fact);
    else groups.set(key, [fact]);
  }
  return Array.from(groups.values()).flatMap((group) => {
    const first = group[0];
    if (!first || new Set(group.map((fact) => canonical(fact.value))).size < 2) return [];
    return [{ kind: first.kind, subject: first.subject, evidence: group }];
  });
}

interface Accumulated {
  level: WebDiscoveryLevel | undefined;
  evidence: WebEvidence[];
  diagnostics: WebDiscoveryDiagnostic[];
  fingerprints: { adapter: string; fingerprint: string | undefined }[];
}

function validateAdapters(adapters: readonly WebDiscoveryAdapter[]): void {
  const ids = new Set<string>();
  for (const adapter of adapters) {
    if (adapter.level !== 'N0' && adapter.level !== 'N1')
      throw new Error(`Unsupported web discovery level for ${adapter.id}`);
    if (!adapter.id || ids.has(adapter.id))
      throw new Error(`Duplicate or empty web adapter id: ${adapter.id}`);
    ids.add(adapter.id);
  }
}

function collectEvidence(
  adapter: WebDiscoveryAdapter,
  evidence: readonly WebEvidence[],
  output: Accumulated,
): void {
  for (const fact of evidence) {
    if (fact.provenance.kind !== (adapter.level === 'N1' ? 'static' : 'observed'))
      throw new Error(`Web adapter ${adapter.id} returned evidence with incorrect provenance`);
    output.evidence.push(fact);
  }
}

async function runAdapter(
  adapter: WebDiscoveryAdapter,
  context: WebDiscoveryContext,
  output: Accumulated,
): Promise<void> {
  const detection = await adapter.detect(context);
  context.signal.throwIfAborted();
  output.diagnostics.push(...detection.diagnostics);
  if (!detection.matched) return;
  const before = adapter.level === 'N1' ? await adapter.fingerprint?.(context) : undefined;
  context.signal.throwIfAborted();
  const result = await adapter.discover(context);
  context.signal.throwIfAborted();
  const after = adapter.level === 'N1' ? await adapter.fingerprint?.(context) : undefined;
  context.signal.throwIfAborted();
  if (adapter.level === 'N1')
    output.fingerprints.push({
      adapter: adapter.id,
      fingerprint: before === after ? after : undefined,
    });
  collectEvidence(adapter, result.evidence, output);
  output.diagnostics.push(...result.diagnostics);
  if (adapter.level === 'N1' || output.level === undefined) output.level = adapter.level;
}

/** Resolve explicitly supplied capabilities; it never caches or promotes facts to declarations. */
export async function resolveWebDiscovery(
  adapters: readonly WebDiscoveryAdapter[],
  options: WebDiscoveryContext & { readonly levelCap: WebDiscoveryLevel },
): Promise<WebDiscoveryResult> {
  options.signal.throwIfAborted();
  if (options.levelCap !== 'N0' && options.levelCap !== 'N1')
    throw new Error(`Unsupported web discovery level cap: ${String(options.levelCap)}`);
  validateAdapters(adapters);
  const context: WebDiscoveryContext = { cwd: options.cwd, signal: options.signal };
  const output: Accumulated = { level: undefined, evidence: [], diagnostics: [], fingerprints: [] };
  for (const adapter of adapters) {
    context.signal.throwIfAborted();
    if (options.levelCap === 'N0' && adapter.level === 'N1') continue;
    await runAdapter(adapter, context, output);
  }
  return { ...output, conflicts: conflicts(output.evidence) };
}
