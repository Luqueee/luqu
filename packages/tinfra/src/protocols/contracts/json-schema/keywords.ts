export const scalarKeys: Readonly<Record<string, true>> = Object.fromEntries(
  [
    'type',
    'title',
    'description',
    'default',
    'examples',
    'deprecated',
    'enum',
    'const',
    'minimum',
    'maximum',
    'exclusiveMinimum',
    'exclusiveMaximum',
    'multipleOf',
    'minLength',
    'maxLength',
    'pattern',
    'format',
    'minItems',
    'maxItems',
    'uniqueItems',
    'minProperties',
    'maxProperties',
    'required',
  ].map((key) => [key, true]),
);
export const schemaKeys: Readonly<Record<string, true>> = {
  items: true,
  additionalProperties: true,
  not: true,
};
export const listKeys: Readonly<Record<string, true>> = { allOf: true, anyOf: true, oneOf: true };
export const mapKeys: Readonly<Record<string, true>> = {
  properties: true,
  $defs: true,
  patternProperties: true,
};
const keywordGroups = [scalarKeys, schemaKeys, listKeys, mapKeys];

export function supportedKeyword(key: string): boolean {
  return key === '$ref' || keywordGroups.some((keys) => Object.hasOwn(keys, key));
}
