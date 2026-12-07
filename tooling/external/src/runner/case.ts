export const cases: Readonly<Record<string, string>> = Object.fromEntries(
  ['Express', 'Fiber', 'Fastify', 'Gin', 'GrpcHealth'].map((name) => [
    `external${name}`,
    `tests/projects/external/${name === 'GrpcHealth' ? 'grpc-health' : name.toLowerCase()}`,
  ]),
);

export interface ExternalCase {
  readonly repository: string;
  readonly commit: string;
  readonly mode: 'generate' | 'e2e';
  readonly goModule?: string;
  readonly goPackage?: string;
  readonly toolchain?: 'go1.26.0';
  readonly prepare: readonly never[];
}

function repository(value: unknown): string {
  if (
    typeof value !== 'string' ||
    !/^https:\/\/github\.com\/[A-Za-z0-9][A-Za-z0-9_.-]*\/[A-Za-z0-9][A-Za-z0-9_.-]*\.git$/.test(
      value,
    )
  )
    throw new Error('Repository must be a public GitHub HTTPS URL');
  return value;
}

function commit(value: unknown): string {
  if (typeof value !== 'string' || !/^[0-9a-f]{40}$/.test(value))
    throw new Error('Commit must be a full lowercase SHA');
  return value;
}

function checkFields(value: object): void {
  if (
    Object.keys(value).some(
      (key) =>
        !['repository', 'commit', 'mode', 'prepare', 'goModule', 'goPackage', 'toolchain'].includes(
          key,
        ),
    )
  )
    throw new Error('Unknown case field');
  if ('prepare' in value && (!Array.isArray(value.prepare) || value.prepare.length !== 0))
    throw new Error('External provisioning is not supported');
}

function goPath(value: unknown): string {
  if (
    typeof value !== 'string' ||
    (value !== '.' &&
      (!/^[A-Za-z0-9_.-]+(?:\/[A-Za-z0-9_.-]+)*$/.test(value) ||
        value.split('/').some((part) => part === '.' || part === '..')))
  )
    throw new Error('Invalid Go module path');
  return value;
}

function goTarget(value: object): Pick<ExternalCase, 'goModule' | 'goPackage'> {
  if ('goPackage' in value && (typeof value.goPackage !== 'string' || value.goPackage === '.'))
    throw new Error('Invalid Go package path');
  return {
    ...('goModule' in value ? { goModule: goPath(value.goModule) } : {}),
    ...('goPackage' in value ? { goPackage: goPath(value.goPackage) } : {}),
  };
}

function sourceContract(value: object): Pick<ExternalCase, 'goModule' | 'goPackage' | 'toolchain'> {
  if ('toolchain' in value && value.toolchain !== 'go1.26.0')
    throw new Error('Invalid case toolchain');
  if (('goModule' in value || 'goPackage' in value) && !('toolchain' in value))
    throw new Error('Go module requires a toolchain');
  return {
    ...goTarget(value),
    ...('toolchain' in value ? { toolchain: 'go1.26.0' as const } : {}),
  };
}

export function parseCase(value: unknown): ExternalCase {
  if (!value || typeof value !== 'object' || Array.isArray(value)) throw new Error('Invalid case');
  checkFields(value);
  if (!('repository' in value) || !('commit' in value) || !('mode' in value))
    throw new Error('Missing case field');
  if (value.mode !== 'generate' && value.mode !== 'e2e') throw new Error('Invalid case mode');
  return {
    repository: repository(value.repository),
    commit: commit(value.commit),
    mode: value.mode,
    ...sourceContract(value),
    prepare: [],
  };
}
