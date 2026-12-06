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
  if (evidence('module').length) return { kind: 'module', evidence: evidence('module') };
  if (starts.length || evidence('service').length)
    return {
      kind: 'service',
      evidence: [
        ...evidence('service'),
        ...starts.map((start) => `starts via ${start.via} (${start.file})`),
      ],
    };
  if (evidence('library').length) return { kind: 'library', evidence: evidence('library') };
  return { kind: 'unknown', evidence: [] };
}
