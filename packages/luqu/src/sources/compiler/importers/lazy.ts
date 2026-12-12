import type { OpenApiImportOptions } from './openapi';
// Protocol parsers load only when their standalone capability is invoked.
export async function importOpenApi(path: string, options: OpenApiImportOptions) {
  return (await import('./openapi')).importOpenApi(path, options);
}
