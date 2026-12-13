export interface RoutePattern {
  readonly params: readonly string[];
  readonly template: string;
}

export function parseRoutePattern(
  pattern: string,
  options?: { readonly trailingSlash?: boolean },
): RoutePattern | undefined {
  if (pattern === '/') return { params: [], template: '/' };
  if (!pattern.startsWith('/')) return undefined;
  const path = options?.trailingSlash && pattern.endsWith('/') ? pattern.slice(0, -1) : pattern;
  const params: string[] = [];
  const segments = path.slice(1).split('/');
  for (const segment of segments) {
    if (/^[A-Za-z0-9_-]+$/.test(segment)) continue;
    if (!/^:[A-Za-z_][A-Za-z0-9_]*$/.test(segment)) return undefined;
    const name = segment.slice(1);
    if (params.includes(name)) return undefined;
    params.push(name);
  }
  return {
    params,
    template: pattern.replace(/:([A-Za-z_][A-Za-z0-9_]*)/g, '{$1}'),
  };
}
