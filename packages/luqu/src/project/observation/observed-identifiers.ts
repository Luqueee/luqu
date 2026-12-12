import { createHash } from 'node:crypto';
import type { WebDiscoveryDiagnostic } from '../../sources/core';

export type ObservedPage = {
  id: string;
  path: string;
  provenance: { kind: 'observed'; source: string };
  elements: {
    id: string;
    provenance: { kind: 'observed'; source: string };
    locator: { by: 'role'; role: string; name: string; exact: true } | { by: 'testId'; id: string };
  }[];
};

export function identifierPart(value: string): string {
  return value
    .normalize('NFKC')
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]+/gu, '-')
    .replace(/^-|-$/g, '');
}

export function elementIdentifier(role: string, name: string): string {
  return `element-${[role, name].map(identifierPart).filter(Boolean).join('-') || 'unknown'}`;
}

export function testIdIdentifier(id: string): string {
  const name = identifierPart(id).split('-').slice(0, 4).join('-') || 'unknown';
  return `element-testid-${name}-${createHash('sha256').update(id).digest('hex').slice(0, 12)}`;
}

function shortenedElementIdentifier(element: ObservedPage['elements'][number]): string {
  if (element.locator.by === 'testId') return element.id;
  const { role, name } = element.locator;
  return elementIdentifier(role, identifierPart(name).split('-').slice(0, 4).join('-'));
}

export function locatorCollision(id: string, page: ObservedPage): WebDiscoveryDiagnostic {
  return {
    code: 'WEB-LOCATOR-ID-COLLISION',
    message: `Observed locators collide at semantic identifier "${id}"; affected locators were omitted.`,
    source: page.path,
  };
}

export function shortenedGroups(
  page: ObservedPage,
  groups: Map<string, ObservedPage['elements'][number][]>,
  diagnostics: WebDiscoveryDiagnostic[],
) {
  const shortened = new Map<string, ObservedPage['elements'][number][]>();
  for (const [id, group] of groups) {
    if (group.length > 1) {
      diagnostics.push(locatorCollision(id, page));
      continue;
    }
    const element = group[0];
    if (!element) continue;
    const shortId = shortenedElementIdentifier(element);
    const matches = shortened.get(shortId) ?? [];
    matches.push(element);
    shortened.set(shortId, matches);
  }
  return shortened;
}

export function assignedGroups(shortened: Map<string, ObservedPage['elements'][number][]>) {
  const assigned = new Map<string, ObservedPage['elements'][number][]>();
  for (const [id, group] of shortened) {
    for (const element of group) {
      const suffix =
        group.length > 1
          ? `-${createHash('sha256').update(JSON.stringify(element.locator)).digest('hex').slice(0, 12)}`
          : '';
      const finalId = `${id}${suffix}`;
      const matches = assigned.get(finalId) ?? [];
      matches.push({ ...element, id: finalId });
      assigned.set(finalId, matches);
    }
  }
  return assigned;
}
