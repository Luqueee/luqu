import type { Detection, Facts, PortSetting } from './facts';

const maxUntrusted = 20;

function unique<T>(items: readonly T[], key: (item: T) => string): T[] {
  return [...new Map(items.map((item) => [key(item), item])).values()];
}

function words(items: readonly string[]): string[] {
  return [...new Set(items)].toSorted();
}

/** Puts what the detectors found together: lists joined, names sorted, duplicates dropped. */
export function combine(
  detections: readonly Detection[],
): Omit<Facts, 'classification' | 'skipped'> {
  const ports: PortSetting[] = unique(
    detections.flatMap((item) => item.portSettings ?? []),
    (port) => `${port.name}\0${port.default ?? ''}\0${port.file}`,
  );
  const webDiscovery = detections.find((item) => item.webDiscovery !== undefined)?.webDiscovery;
  const result: Omit<Facts, 'classification' | 'skipped'> = {
    frontend: {
      managers: detections.flatMap((item) => item.frontend?.managers ?? []),
      scripts: detections.flatMap((item) => item.frontend?.scripts ?? []),
      diagnostics: detections.flatMap((item) => item.frontend?.diagnostics ?? []),
    },
    found: words(detections.flatMap((item) => item.found ?? [])),
    starts: unique(
      detections.flatMap((item) => item.starts ?? []),
      (start) => `${start.via}\0${start.file}`,
    ).toSorted((a, b) => a.via.localeCompare(b.via) || a.file.localeCompare(b.file)),
    portSettings: ports.toSorted(
      (a, b) => a.name.localeCompare(b.name) || a.file.localeCompare(b.file),
    ),
    requiredEnv: words(detections.flatMap((item) => item.requiredEnv ?? [])),
    configured: words(detections.flatMap((item) => item.configured ?? [])),
    needs: words(detections.flatMap((item) => item.needs ?? [])),
    notes: words(detections.flatMap((item) => item.notes ?? [])),
    untrusted: unique(
      detections.flatMap((item) => item.untrusted ?? []),
      (item) => `${item.file}\0${item.excerpt}`,
    ).slice(0, maxUntrusted),
  };
  if (webDiscovery === undefined) return result;
  return { ...result, webDiscovery };
}
