import { randomUUID } from 'node:crypto';
import { lstat, readFile, rename, rm, writeFile } from 'node:fs/promises';
import { Schema } from 'effect';
import type { PortableHttpContract } from '@luqu/contracts';
import { digest, missing } from './inputs';

const parameter = Schema.Struct({
  name: Schema.String,
  in: Schema.Literals(['path', 'query', 'header']),
  required: Schema.Boolean,
  schema: Schema.String,
  style: Schema.optionalKey(Schema.Literal('form')),
  explode: Schema.optionalKey(Schema.Literal(true)),
});
const contractSchema = Schema.Struct({
  version: Schema.Literal(1),
  protocol: Schema.Literal('http'),
  sources: Schema.Array(Schema.Struct({ id: Schema.String, sha256: Schema.String })),
  schemas: Schema.Array(
    Schema.Struct({
      id: Schema.String,
      source: Schema.String,
      pointer: Schema.String,
      schema: Schema.Json,
    }),
  ),
  operations: Schema.Array(
    Schema.Struct({
      id: Schema.String,
      method: Schema.Literals(['GET', 'POST', 'PUT', 'PATCH', 'DELETE']),
      path: Schema.String,
      parameters: Schema.Array(parameter),
      requestBody: Schema.optionalKey(
        Schema.Struct({ required: Schema.Boolean, schema: Schema.String }),
      ),
      responses: Schema.Array(
        Schema.Struct({ status: Schema.Number, schema: Schema.optionalKey(Schema.String) }),
      ),
      source: Schema.String,
      pointer: Schema.String,
    }),
  ),
});
const decodeContract = Schema.decodeUnknownSync(contractSchema, { onExcessProperty: 'error' });
const decodeEntry = Schema.decodeUnknownSync(
  Schema.Struct({
    key: Schema.String,
    content: Schema.String,
    checksum: Schema.String,
  }),
  { onExcessProperty: 'error' },
);

export async function readCached(
  path: string,
  key: string,
): Promise<PortableHttpContract | undefined> {
  try {
    if ((await lstat(path)).isSymbolicLink()) return undefined;
    const entry = decodeEntry(JSON.parse(await readFile(path, 'utf8')));
    if (entry.key !== key || entry.checksum !== digest(entry.content)) return undefined;
    const value = decodeContract(JSON.parse(entry.content));
    return value.operations.length ? value : undefined;
  } catch {
    return undefined;
  }
}

async function writeAtomic(path: string, content: string): Promise<void> {
  const temporary = `${path}.${randomUUID()}.tmp`;
  try {
    await writeFile(temporary, content, { flag: 'wx' });
    await rename(temporary, path);
  } finally {
    await rm(temporary, { force: true });
  }
}

export async function writeCached(
  path: string,
  key: string,
  contract: PortableHttpContract,
): Promise<void> {
  const content = JSON.stringify(contract);
  await writeAtomic(path, JSON.stringify({ key, content, checksum: digest(content) }));
}

export async function writeChanged(path: string, content: string): Promise<void> {
  try {
    if (!(await lstat(path)).isSymbolicLink() && (await readFile(path, 'utf8')) === content) return;
  } catch (error) {
    if (!missing(error)) throw error;
  }
  await writeAtomic(path, content);
}

/** Reads a generated file without following symbolic links; undefined when absent or linked. */
export async function readOwned(path: string): Promise<string | undefined> {
  try {
    if ((await lstat(path)).isSymbolicLink()) return undefined;
    return await readFile(path, 'utf8');
  } catch (error) {
    if (missing(error)) return undefined;
    throw error;
  }
}
