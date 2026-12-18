/** Values shorter than this are not redacted: they would match everywhere (`1`, `dev`) and spoil the logs. */
export const minSecretLength = 8;

export interface Redactor {
  /** Replaces every secret value in `text` with `<NAME>`. */
  readonly redact: (text: string) => string;
  /** Names that were asked for but have no value of at least `minSecretLength` characters. */
  readonly skipped: readonly string[];
}

/**
 * Builds a redactor from the values of the environment variables `names`. The values are never
 * stored anywhere but in the returned closure. Longer values go first, so one that contains
 * another is replaced whole instead of leaving the rest of it behind.
 */
export function redactor(
  names: readonly string[],
  env: Readonly<Record<string, string | undefined>> = process.env,
): Redactor {
  const known = names.flatMap((name) => {
    const value = env[name];
    return value !== undefined && value.length >= minSecretLength ? [{ name, value }] : [];
  });
  const secrets = known.toSorted((a, b) => b.value.length - a.value.length);
  return {
    // shortcut: matches the literal value only, not its JSON-escaped, URL-encoded or base64 forms.
    redact: (text) =>
      secrets.reduce((result, { name, value }) => result.replaceAll(value, `<${name}>`), text),
    skipped: names.filter((name) => !known.some((secret) => secret.name === name)),
  };
}
