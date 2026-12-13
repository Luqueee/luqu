import { spawn } from 'node:child_process';
import { Data, Effect } from 'effect';
import type { Topology } from '../../../../sources/compose/topology';

export class ComposeCommandError extends Data.TaggedError('ComposeCommandError')<{
  readonly message: string;
}> {}

export function argumentsFor(
  project: string,
  files: readonly string[],
  action: readonly string[],
): string[] {
  return ['compose', '-p', project, ...files.flatMap((file) => ['-f', file]), ...action];
}

export function override(topology: Topology, session: string): string {
  const services = Object.fromEntries(
    Object.values(topology.services).map((service) => [
      service.name,
      {
        labels: { 'tinfra.session': session },
        ...(service.ports.length ? { ports: service.ports.map(String) } : {}),
      },
    ]),
  );
  // JSON strings quote service names and labels safely; the tag replaces pinned host ports.
  return `services:\n${Object.entries(services)
    .map(
      ([name, service]) =>
        `  ${JSON.stringify(name)}:\n    labels:\n      tinfra.session: ${JSON.stringify(service.labels['tinfra.session'])}\n${service.ports ? `    ports: !override ${JSON.stringify(service.ports)}\n` : ''}`,
    )
    .join('')}`;
}

export function portNumber(value: string, service: string, port: number): string {
  const match = /:(\d+)\s*$/.exec(value);
  if (!match?.[1])
    throw new Error(`Compose service ${service} port ${port}: invalid published address`);
  return match[1];
}

export function command(args: readonly string[], topology: Topology) {
  return Effect.tryPromise({
    try: (signal) =>
      new Promise<string>((resolve, reject) => {
        const child = spawn('docker', args, {
          env: {
            PATH: process.env.PATH,
            HOME: process.env.HOME,
            DOCKER_HOST: process.env.DOCKER_HOST,
            ...topology.env,
          },
          signal,
        });
        let stdout = '';
        let stderr = '';
        child.stdout.on('data', (data: Buffer) => {
          stdout += data.toString();
        });
        child.stderr.on('data', (data: Buffer) => {
          stderr = (stderr + data.toString()).slice(-8192);
        });
        child.on('error', reject);
        child.on('close', (code) => {
          if (code === 0) return resolve(stdout);
          const secrets = [
            ...Object.values(topology.env),
            ...Object.values(topology.services).flatMap((service) =>
              Object.values(service.environment),
            ),
          ];
          for (const secret of secrets)
            if (secret) stderr = stderr.replaceAll(secret, '[redacted]');
          reject(
            new Error(
              `docker ${args.filter((arg) => !arg.includes('/')).join(' ')} failed (${code}): ${stderr.split('\n').slice(-12).join('\n')}`,
            ),
          );
        });
      }),
    catch: (error) =>
      new ComposeCommandError({ message: error instanceof Error ? error.message : String(error) }),
  });
}
