import type { PackageRecord } from './model';
const profileNames = [
  'foundation',
  'contracts',
  'engine',
  'driver',
  'adapter',
  'integration',
  'facade',
  'cli',
  'tooling',
];

export function object(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}
export function exactKeys(value: Record<string, unknown>, keys: string[]): boolean {
  return Object.keys(value).every((key) => keys.includes(key)) && keys.every((key) => key in value);
}
export function stringArray(value: unknown): value is string[] {
  return Array.isArray(value) && value.every((item) => typeof item === 'string');
}
function validExportNames(value: unknown): boolean {
  return (
    value === undefined ||
    (object(value) &&
      Object.values(value).every((name) => typeof name === 'string' && /^\.\/[\w/-]+$/.test(name)))
  );
}
function packageProperties(value: Record<string, unknown>): boolean {
  const keys = [
    'name',
    'profile',
    'path',
    'dependencies',
    'entryPoints',
    'exportNames',
    'modules',
    'generatedRoots',
    'nativeGoAnalyzer',
  ];
  return (
    Object.keys(value).every((key) => keys.includes(key)) &&
    typeof value.name === 'string' &&
    typeof value.path === 'string' &&
    stringArray(value.dependencies) &&
    stringArray(value.entryPoints) &&
    stringArray(value.modules)
  );
}
export function validPackage(value: unknown): value is PackageRecord {
  return (
    object(value) &&
    packageProperties(value) &&
    (value.profile === undefined || typeof value.profile === 'string') &&
    validExportNames(value.exportNames) &&
    (value.generatedRoots === undefined || stringArray(value.generatedRoots)) &&
    (value.nativeGoAnalyzer === undefined || value.nativeGoAnalyzer === true)
  );
}
export function validProfiles(value: unknown): boolean {
  if (!object(value) || !exactKeys(value, profileNames)) return false;
  return Object.values(value).every(
    (profile: unknown) =>
      object(profile) &&
      exactKeys(profile, ['allowedProfiles', 'tests', 'typeTests', 'apiReports']) &&
      stringArray(profile.allowedProfiles) &&
      profile.allowedProfiles.every((name) => profileNames.includes(name)) &&
      profile.tests === 'when-applicable' &&
      profile.typeTests === 'when-applicable' &&
      (profile.apiReports === 'when-exported' || profile.apiReports === 'private'),
  );
}
export function validTooling(value: Record<string, unknown>): boolean {
  if (value.toolingRoots !== undefined && !stringArray(value.toolingRoots)) return false;
  if (value.toolingProfiles === undefined) return true;
  return (
    object(value.toolingProfiles) &&
    Object.values(value.toolingProfiles).every((item) => typeof item === 'string')
  );
}
