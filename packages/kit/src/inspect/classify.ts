import type { Detection, Facts } from '../facts';

/**
 * The kind of project: a program loaded by another one wins, then anything that can be started,
 * then a library; the evidence is what the detectors saw.
 */
export function classify(detections: readonly Detection[]): Facts['classification'] {
  const hints = detections.flatMap((item) => item.hints ?? []);
  const evidence = (kind: string) =>
    hints.filter((hint) => hint.kind === kind).map((hint) => hint.evidence);
  const starts = detections.flatMap((item) => item.starts ?? []);
  // A package script (`npm run dev`, often a watcher) starts a library too: it is weak evidence.
  const strong = starts.filter((start) => !start.via.startsWith('npm run'));
  const startEvidence = (list: typeof starts) =>
    list.map((start) => `starts via ${start.via} (${start.file})`);
  if (evidence('module').length) return { kind: 'module', evidence: evidence('module') };
  if (strong.length || evidence('service').length)
    return { kind: 'service', evidence: [...evidence('service'), ...startEvidence(strong)] };
  if (evidence('library').length) return { kind: 'library', evidence: evidence('library') };
  if (starts.length) return { kind: 'service', evidence: startEvidence(starts) };
  return { kind: 'unknown', evidence: [] };
}
