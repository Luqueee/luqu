import type { WebDiscoveryDiagnostic, WebEvidence } from '@luqu/discovery';
import type { WebPageFacts } from '../driver';
import type { WebObservationNotice } from './model';

export interface Crawl {
  readonly notice: WebObservationNotice;
  readonly origin: string;
  readonly containsProtected: (text: string) => boolean;
  readonly evidence: WebEvidence[];
  readonly diagnostics: WebDiscoveryDiagnostic[];
  readonly queue: { url: string; depth: number }[];
  pageCount: number;
  readonly seen: Set<string>;
}

/** Public evidence never contains URL credentials, query parameters, or fragments. */
export function publicUrl(raw: string): string {
  const url = new URL(raw);
  url.username = '';
  url.password = '';
  url.search = '';
  url.hash = '';
  return url.href;
}

export function diagnostic(crawl: Crawl, code: string, message: string, source?: string): void {
  const safeSource = source === undefined ? undefined : publicUrl(source);
  crawl.diagnostics.push({
    code,
    message,
    ...(safeSource === undefined || crawl.containsProtected(safeSource)
      ? {}
      : { source: safeSource }),
  });
}

function elementCounts(crawl: Crawl, elements: WebPageFacts['elements'], url: string) {
  const counts = new Map<string, number>();
  for (const element of elements) {
    if (crawl.containsProtected(element.role) || crawl.containsProtected(element.name)) continue;
    const key = JSON.stringify([element.role, element.name]);
    counts.set(key, (counts.get(key) ?? 0) + 1);
  }
  for (const count of counts.values()) {
    if (count > 1)
      diagnostic(
        crawl,
        'WEB-LOCATOR-AMBIGUOUS',
        'A semantic locator matched multiple elements.',
        url,
      );
  }
  return counts;
}

export function recordElements(
  crawl: Crawl,
  target: { readonly url: string; readonly source: string; readonly subject: string },
  elements: WebPageFacts['elements'],
): void {
  const counts = elementCounts(crawl, elements, target.url);
  for (const element of elements) {
    if (crawl.containsProtected(element.role) || crawl.containsProtected(element.name)) {
      diagnostic(crawl, 'WEB-PROTECTED-OMITTED', 'A protected element was omitted.', target.url);
      continue;
    }
    const key = JSON.stringify([element.role, element.name]);
    if (counts.get(key) !== 1) continue;
    crawl.evidence.push({
      kind: 'element',
      subject: `${target.subject}-element-${encodeURIComponent(key)}`,
      value: { role: element.role, name: element.name },
      provenance: { kind: 'observed', source: target.source },
    });
  }
}
