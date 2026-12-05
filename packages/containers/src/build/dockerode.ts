import { relative, resolve } from 'node:path';
import type { BuildSpec } from '@luqu/runtime';
import { buildFailure } from '@luqu/runtime';
import { contextFiles } from './context';

/** The part of a Docker client that builds an image; Dockerode and Testcontainers' client have it. */
export interface BuildClient {
  buildImage(
    context: { readonly context: string; readonly src: string[] },
    options: object,
  ): Promise<NodeJS.ReadableStream>;
}

/** The `stream` text and the `error` of the JSON lines a build prints. */
function output(data: string): { readonly text: string; readonly error?: string } {
  let text = '';
  let error: string | undefined;
  for (const line of data.split('\n').filter(Boolean)) {
    const value: unknown = JSON.parse(line);
    if (typeof value !== 'object' || value === null) continue;
    if ('stream' in value && typeof value.stream === 'string') text += value.stream;
    if ('error' in value && typeof value.error === 'string') error = value.error;
  }
  return error === undefined ? { text } : { text, error };
}

async function read(stream: NodeJS.ReadableStream): Promise<string> {
  const chunks: Buffer[] = [];
  for await (const chunk of stream)
    chunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk));
  return Buffer.concat(chunks).toString();
}

function dockerfileIn(spec: BuildSpec): string | undefined {
  if (spec.dockerfile === undefined) return undefined;
  const inside = relative(spec.context, resolve(spec.context, spec.dockerfile));
  if (inside.startsWith('..'))
    throw new Error(`The Dockerfile ${spec.dockerfile} is outside the build context`);
  return inside;
}

/**
 * Builds a context under `tag` through the Docker API: sends the files `.dockerignore` keeps and
 * rejects with the end of the builder's output when the build fails.
 *
 * @param client - A Docker client.
 * @param spec - The build; `context` is absolute.
 * @param tag - The reference to build.
 * @param signal - Cancels the build.
 */
export async function buildWithClient(
  client: BuildClient,
  spec: BuildSpec,
  tag: string,
  signal: AbortSignal,
): Promise<void> {
  signal.throwIfAborted();
  const dockerfile = dockerfileIn(spec);
  const stream = await client.buildImage(
    { context: spec.context, src: await contextFiles(spec.context) },
    {
      t: tag,
      ...(dockerfile === undefined ? {} : { dockerfile }),
      ...(spec.target === undefined ? {} : { target: spec.target }),
      ...(spec.args === undefined ? {} : { buildargs: { ...spec.args } }),
      abortSignal: signal,
    },
  );
  const { text, error } = output(await read(stream));
  signal.throwIfAborted();
  if (error !== undefined) throw buildFailure(tag, `${text}\n${error}`);
}
