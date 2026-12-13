import { isAbsolute } from 'node:path';
import { httpMethods, parseRoutePattern, validateSelections } from '../../core';
import type { GoSourceOptions } from './model';
import type { GoLocation, GoReport } from './report';

function validatePaths(input: GoSourceOptions): void {
  if (!isAbsolute(input.root) || (input.analyzer !== undefined && !isAbsolute(input.analyzer)))
    throw new Error('Root and analyzer must be absolute paths');
}

function validateRoute(path: string): void {
  if (!parseRoutePattern(path, { trailingSlash: true }))
    throw new Error(`Invalid route path: ${path}`);
}

export function validateOptions(input: GoSourceOptions): void {
  validatePaths(input);
  const problem = validateSelections(input.operations);
  if (problem) throw new Error(problem);
  for (const { path, method = 'POST' } of input.operations) {
    if (!httpMethods.includes(method)) throw new Error(`Invalid method: ${method}`);
    validateRoute(path);
  }
}

function hasControlCharacter(path: string): boolean {
  for (let i = 0; i < path.length; i++) {
    const code = path.charCodeAt(i);
    if (code < 32 || code === 127) return true;
  }
  return false;
}

function safePath(path: string): boolean {
  return (
    path.length > 0 &&
    !/[\\#]/.test(path) &&
    !hasControlCharacter(path) &&
    !isAbsolute(path) &&
    !/^[A-Za-z]:/.test(path) &&
    path.split('/').every((part) => part !== '' && part !== '.' && part !== '..')
  );
}

function validateLocation(at: GoLocation, sources: ReadonlySet<string>): void {
  if (!sources.has(at.file) || !Number.isSafeInteger(at.offset) || at.offset < 0)
    throw new Error(`Invalid source location: ${at.file}:${at.offset}`);
}

// validateHeaders comprueba nombres y evidencia de cabeceras informadas.
function validateHeaders(
  operation: GoReport['operations'][number],
  sources: ReadonlySet<string>,
): void {
  const headers = new Set<string>();
  for (const header of operation.headers ?? []) {
    validateLocation(header.at, sources);
    if (
      !/^[!#$%&'*+.^_`|~0-9A-Za-z-]+$/.test(header.name) ||
      headers.has(header.name.toLowerCase())
    )
      throw new Error(`Invalid or duplicate header: ${header.name}`);
    headers.add(header.name.toLowerCase());
  }
}

function validateParameters(
  operation: GoReport['operations'][number],
  sources: ReadonlySet<string>,
): void {
  const expected = operation.path
    .split('/')
    .filter((part) => part.startsWith(':'))
    .map((part) => part.slice(1));
  const params = operation.params ?? [];
  if (
    params.length !== expected.length ||
    params.some((param, index) => param.name !== expected[index])
  )
    throw new Error(`Invalid path parameters: ${operation.id}`);
  for (const param of params) validateLocation(param.at, sources);
  const names = new Set<string>();
  for (const query of operation.query ?? []) {
    validateLocation(query.at, sources);
    if (!/^[A-Za-z0-9_-]+$/.test(query.name) || names.has(query.name))
      throw new Error(`Invalid or duplicate query: ${query.name}`);
    names.add(query.name);
  }
}

function validateOperation(
  operation: GoReport['operations'][number],
  sources: ReadonlySet<string>,
): void {
  validateLocation(operation.route, sources);
  const needsBody = ['POST', 'PUT', 'PATCH'].includes(operation.method);
  if (needsBody !== (operation.body !== undefined))
    throw new Error(`Invalid body: ${operation.id}`);
  if (operation.body) validateLocation(operation.body.at, sources);
  validateParameters(operation, sources);
  validateHeaders(operation, sources);
  const statuses = new Set<number>();
  for (const response of operation.responses) {
    validateLocation(response.at, sources);
    if (
      !Number.isInteger(response.status) ||
      response.status < 200 ||
      response.status > 599 ||
      statuses.has(response.status)
    )
      throw new Error(`Invalid response status for ${operation.id}: ${response.status}`);
    statuses.add(response.status);
  }
  if (!operation.responses.some(({ status }) => status >= 200 && status < 300))
    throw new Error(`Missing success response: ${operation.id}`);
}

function reportSources(report: GoReport): Set<string> {
  const sources = new Set<string>();
  for (const source of report.sources) {
    if (!safePath(source.path) || !/^[a-f0-9]{64}$/.test(source.sha256) || sources.has(source.path))
      throw new Error(`Invalid or duplicate source: ${source.path}`);
    sources.add(source.path);
  }
  return sources;
}

export function validateReport(report: GoReport, input: GoSourceOptions): void {
  const sources = reportSources(report);
  const selected = new Map(input.operations.map((entry) => [entry.id, entry]));
  const seen = new Set<string>();
  for (const operation of report.operations) {
    const requested = selected.get(operation.id);
    if (
      seen.has(operation.id) ||
      requested?.path !== operation.path ||
      (requested.method ?? 'POST') !== operation.method
    )
      throw new Error(`Unexpected or duplicate operation: ${operation.id}`);
    seen.add(operation.id);
    validateOperation(operation, sources);
  }
  if (seen.size !== selected.size)
    throw new Error('Analyzer did not return every selected operation');
}
