function scalar(value: unknown): string {
  if (typeof value === 'string' || typeof value === 'boolean') return String(value);
  if (
    typeof value === 'number' &&
    Number.isFinite(value) &&
    (!Number.isInteger(value) || Number.isSafeInteger(value))
  )
    return String(value);
  throw new TypeError('HTTP parameters must be finite scalar values');
}

function encode(value: string): string {
  return encodeURIComponent(value).replace(
    /[!'()*]/g,
    (char) => `%${char.charCodeAt(0).toString(16).toUpperCase()}`,
  );
}

function entries(value: unknown): [string, unknown][] {
  if (typeof value !== 'object' || value === null || Array.isArray(value))
    throw new TypeError('HTTP parameter locations must be objects');
  return Object.entries(value);
}

export function interpolatePath(path: string, params: unknown): string {
  return path.replace(
    /:([A-Za-z0-9_]+)|\{([^{}]+)\}/g,
    (_match, colon: string | undefined, brace: string | undefined) => {
      const key = colon ?? brace ?? '';
      if (typeof params !== 'object' || params === null || !Object.hasOwn(params, key))
        throw new TypeError(`Missing HTTP path parameter: ${key}`);
      const value: unknown = Reflect.get(params, key);
      const parts = Array.isArray(value) ? value.map(scalar) : [scalar(value)];
      if (parts.some((part) => part === '.' || part === '..'))
        throw new TypeError('Unsafe HTTP path segment');
      return parts.map(encode).join(',');
    },
  );
}

export function serializeQuery(value: unknown): string {
  if (value === undefined) return '';
  const pairs: string[] = [];
  for (const [key, item] of entries(value)) {
    if (item === undefined) continue;
    const parts: readonly unknown[] = Array.isArray(item) ? item : [item];
    for (const part of parts) pairs.push(`${encode(key)}=${encode(scalar(part))}`);
  }
  return pairs.join('&');
}

export function serializeHeaders(value: unknown): Headers {
  const headers = new Headers();
  if (value === undefined) return headers;
  for (const [key, item] of entries(value)) {
    if (item !== undefined)
      headers.append(key, (Array.isArray(item) ? item : [item]).map(scalar).join(','));
  }
  return headers;
}

export function serializeBody(value: unknown): string | undefined {
  if (value === undefined) return undefined;
  const result = JSON.stringify(value, (_key, item: unknown) => {
    if (
      typeof item === 'number' &&
      (!Number.isFinite(item) || (Number.isInteger(item) && !Number.isSafeInteger(item)))
    )
      throw new TypeError('Unsafe JSON number');
    return item;
  });
  if (result === undefined) throw new TypeError('HTTP body is not JSON serializable');
  return result;
}
