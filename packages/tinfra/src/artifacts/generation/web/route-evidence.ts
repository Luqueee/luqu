import type { WebContract } from '../../../protocols/contracts/web';

type Evidence = NonNullable<WebContract['routeEvidence']>[number];
type Association = NonNullable<WebContract['routeAssociations']>[number];

const identity = (subject: string, source: string) => JSON.stringify([subject, source]);

type Diagnostic = {
  code: string;
  subject: string;
  source: string;
  pageId?: string;
  declared?: unknown;
  evidence?: Evidence;
};

function groupBy<T>(items: readonly T[], keyOf: (item: T) => string): Map<string, T[]> {
  const groups = new Map<string, T[]>();
  for (const item of items) {
    const key = keyOf(item);
    const group = groups.get(key) ?? [];
    group.push(item);
    groups.set(key, group);
  }
  return groups;
}

function compareAssociation(
  association: Association,
  contract: WebContract,
  matches: readonly Evidence[],
  assigned: readonly Association[],
): Diagnostic | undefined {
  const base = {
    subject: association.subject,
    source: association.source,
    pageId: association.pageId,
  };
  if (matches.length !== 1 || assigned.length !== 1)
    return { code: matches.length === 0 ? 'MISSING_EVIDENCE' : 'AMBIGUOUS_EVIDENCE', ...base };
  const page = contract.pages.find((item) => item.id === association.pageId);
  if (!page || page.provenance.kind !== 'declared' || !page.route)
    return { code: 'MISSING_DECLARED_ROUTE', ...base };
  const found = matches[0];
  if (found && page.route.pattern !== found.route.pattern)
    return {
      code: 'ROUTE_CONFLICT',
      ...base,
      declared: { route: page.route, provenance: page.provenance },
      evidence: found,
    };
  return undefined;
}

/** Compare only explicitly reviewed, unambiguous associations. */
export function routeDiagnostics(contract: WebContract): Diagnostic[] {
  const evidence = contract.routeEvidence ?? [];
  const associations = contract.routeAssociations ?? [];
  const byEvidence = groupBy(evidence, (item) => identity(item.subject, item.provenance.source));
  const byAssociation = groupBy(associations, (item) => identity(item.subject, item.source));
  const diagnostics: Diagnostic[] = [];
  for (const item of evidence) {
    if (!byAssociation.has(identity(item.subject, item.provenance.source)))
      diagnostics.push({
        code: 'UNASSOCIATED_EVIDENCE',
        subject: item.subject,
        source: item.provenance.source,
        evidence: item,
      });
  }
  for (const association of associations) {
    const key = identity(association.subject, association.source);
    const diagnostic = compareAssociation(
      association,
      contract,
      byEvidence.get(key) ?? [],
      byAssociation.get(key) ?? [],
    );
    if (diagnostic) diagnostics.push(diagnostic);
  }
  return diagnostics;
}

export function renderRouteFacts(contract: WebContract): string {
  if (contract.routeEvidence === undefined && contract.routeAssociations === undefined) return '';
  const routeEvidence = (contract.routeEvidence ?? []).toSorted((a, b) => {
    const left = JSON.stringify([
      a.subject,
      a.provenance.source,
      a.provenance.kind,
      a.route,
      a.file,
    ]);
    const right = JSON.stringify([
      b.subject,
      b.provenance.source,
      b.provenance.kind,
      b.route,
      b.file,
    ]);
    return left < right ? -1 : left > right ? 1 : 0;
  });
  const routeAssociations = (contract.routeAssociations ?? []).toSorted((a, b) => {
    const left = JSON.stringify([a.pageId, a.subject, a.source]);
    const right = JSON.stringify([b.pageId, b.subject, b.source]);
    return left < right ? -1 : left > right ? 1 : 0;
  });
  const diagnostics = routeDiagnostics({ ...contract, routeEvidence, routeAssociations });
  return `export const routeEvidence = ${JSON.stringify(routeEvidence, null, 2)} as const;\nexport const routeAssociations = ${JSON.stringify(routeAssociations, null, 2)} as const;\nexport const routeDiagnostics = ${JSON.stringify(diagnostics, null, 2)} as const;\n`;
}
