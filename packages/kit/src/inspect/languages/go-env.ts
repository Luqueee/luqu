/** An environment variable a Go program reads. */
export interface GoEnv {
  readonly name: string;
  readonly default: string | undefined;
  readonly required: boolean;
  /** The file that declares or reads it. */
  readonly file: string;
}

interface Field {
  readonly file: string;
  readonly type: string;
  readonly env: string | undefined;
  readonly prefix: string | undefined;
  readonly default: string | undefined;
  readonly required: boolean;
}

const struct = /type\s+(\w+)\s+struct\s*\{([^{}]*)\}/g;
const field = /^\s*\w+\s+([*[\]\w.]+)\s+`([^`]*)`/;

function tag(tags: string, key: string): string | undefined {
  return new RegExp(`${key}:"([^"]*)"`).exec(tags)?.[1];
}

function parseField(line: string, file: string): Field | undefined {
  const match = field.exec(line);
  if (!match) return undefined;
  const [, type = '', tags = ''] = match;
  const [name, ...options] = (tag(tags, 'env') ?? tag(tags, 'envconfig') ?? '').split(',');
  const fallback = tag(tags, 'envDefault') ?? tag(tags, 'default');
  const prefix = tag(tags, 'envPrefix');
  return {
    file,
    type: type.replace(/^[*[\]]+/, '').replace(/^.*\./, ''),
    env: name || undefined,
    prefix,
    default: fallback,
    required: options.includes('required') || tag(tags, 'required') === 'true',
  };
}

function structs(text: string, file: string): Map<string, Field[]> {
  const found = new Map<string, Field[]>();
  for (const match of text.matchAll(struct)) {
    const fields = (match[2] ?? '').split('\n').flatMap((line) => parseField(line, file) ?? []);
    found.set(match[1] ?? '', fields);
  }
  return found;
}

function walk(
  all: Map<string, Field[]>,
  name: string,
  prefix: string,
  seen: readonly string[],
): GoEnv[] {
  if (seen.includes(name)) return [];
  return (all.get(name) ?? []).flatMap((item) => {
    if (item.env !== undefined)
      return [
        {
          name: prefix + item.env,
          default: item.default,
          required: item.required,
          file: item.file,
        },
      ];
    return item.prefix === undefined
      ? []
      : walk(all, item.type, prefix + item.prefix, [...seen, name]);
  });
}

/**
 * The environment variables of configuration structs (`env:"HOST"`, `envPrefix:"DATABASE_"`,
 * `envDefault`, `required`) with the prefixes of the structs that nest them applied, which is
 * where `HOST` becomes `DATABASE_MONGO_HOST`, plus the names read with `os.Getenv`.
 */
export function goEnv(code: readonly { readonly path: string; readonly text: string }[]): GoEnv[] {
  const all = new Map<string, Field[]>();
  for (const { path, text } of code)
    for (const [name, fields] of structs(text, path)) all.set(name, fields);
  const nested = new Set([...all.values()].flatMap((fields) => fields.map((item) => item.type)));
  const roots = [...all.keys()].filter((name) => !nested.has(name));
  const fromStructs = (roots.length ? roots : [...all.keys()]).flatMap((name) =>
    walk(all, name, '', []),
  );
  const read = code.flatMap(({ path, text }) =>
    [...text.matchAll(/os\.(?:Getenv|LookupEnv)\(\s*"(\w+)"/g)].map((match) => ({
      name: match[1] ?? '',
      default: undefined,
      required: false,
      file: path,
    })),
  );
  const byName = new Map<string, GoEnv>();
  for (const item of [...read, ...fromStructs]) byName.set(item.name, item);
  return [...byName.values()].toSorted((a, b) => a.name.localeCompare(b.name));
}
