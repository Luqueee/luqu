import type { FrontendAdapter, FrontendDiagnostic } from '@luqu/discovery';

const blockingCodes = ['FRONTEND_MANAGER_CONFLICT', 'FRONTEND_MANAGER_UNKNOWN'];

type StartInput = Parameters<FrontendAdapter['planStart']>[0];

function validateSelection(input: StartInput, diagnostics: FrontendDiagnostic[]): void {
  const { projectRoot, evidence, manager } = input;
  const managers = new Set(evidence.managers.map((item) => item.name));
  if (!projectRoot) {
    diagnostics.push({
      code: 'FRONTEND_PROJECT_ROOT_MISSING',
      message: 'A project root is required.',
    });
  }
  if (managers.size !== 1 || !managers.has(manager)) {
    diagnostics.push({
      code: 'FRONTEND_MANAGER_CONFLICT',
      message: 'The selected manager must match unambiguous manager evidence.',
    });
  }
}

function validateScript(
  script: string,
  scripts: StartInput['evidence']['scripts'],
  diagnostics: FrontendDiagnostic[],
): void {
  const fail = (code: string, message: string) => diagnostics.push({ code, message });
  if (!/^[A-Za-z0-9][A-Za-z0-9:._-]*$/.test(script)) {
    fail(
      'FRONTEND_SCRIPT_INVALID',
      'The selected script name cannot be safely passed to a package manager.',
    );
  }
  if (scripts.length !== 1) {
    fail(
      'FRONTEND_SCRIPT_CONFLICT',
      'The selected script must match exactly one script evidence item.',
    );
  }
  const fixedPort = scripts[0]?.fixedPort;
  if (scripts.length === 1 && fixedPort === undefined) {
    fail(
      'FRONTEND_SCRIPT_PORT_UNPROVEN',
      'The script evidence does not establish how to configure an allocated port.',
    );
  }
  if (
    fixedPort !== undefined &&
    (!Number.isInteger(fixedPort) || fixedPort < 1 || fixedPort > 65535)
  ) {
    fail('FRONTEND_SCRIPT_PORT_INVALID', 'The fixed port must be between 1 and 65535.');
  }
}

function blocksPlan(
  diagnostic: FrontendDiagnostic,
  scripts: StartInput['evidence']['scripts'],
): boolean {
  return (
    blockingCodes.includes(diagnostic.code) ||
    (diagnostic.code === 'FRONTEND_SCRIPT_PORT_UNKNOWN' &&
      (diagnostic.source === undefined ||
        scripts.some((candidate) => candidate.source === diagnostic.source)))
  );
}

export const planStart: FrontendAdapter['planStart'] = (input) => {
  const { projectRoot, evidence, manager, script } = input;
  const diagnostics: FrontendDiagnostic[] = [...evidence.diagnostics];
  const scripts = evidence.scripts.filter((item) => item.name === script);
  validateSelection(input, diagnostics);
  validateScript(script, scripts, diagnostics);
  const fixedPort = scripts[0]?.fixedPort;
  if (
    fixedPort === undefined ||
    diagnostics.length !== evidence.diagnostics.length ||
    diagnostics.some((item) => blocksPlan(item, scripts))
  ) {
    return { ok: false, diagnostics };
  }

  return {
    ok: true,
    plan: {
      command: [manager, 'run', script],
      cwd: projectRoot,
      env: {},
      port: { kind: 'fixed', value: fixedPort },
      readiness: { type: 'http', path: '/' },
      diagnostics,
    },
  };
};
