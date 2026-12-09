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
  input: StartInput,
  scripts: StartInput['evidence']['scripts'],
  diagnostics: FrontendDiagnostic[],
): void {
  const { script } = input;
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
}

function validPort(port: number): boolean {
  return Number.isInteger(port) && port >= 1 && port <= 65535;
}

function validatePort(
  input: StartInput,
  scripts: StartInput['evidence']['scripts'],
  diagnostics: FrontendDiagnostic[],
): void {
  const selectedPort = input.fixedPort;
  const fail = (code: string, message: string) => diagnostics.push({ code, message });
  const evidencedPort = scripts[0]?.fixedPort;
  const fixedPort = selectedPort ?? evidencedPort;
  if (fixedPort === undefined) {
    if (scripts.length === 1)
      fail('FRONTEND_SCRIPT_PORT_UNPROVEN', 'Confirm the fixed port used by the selected script.');
    return;
  }
  if (!validPort(fixedPort)) {
    fail('FRONTEND_SCRIPT_PORT_INVALID', 'The fixed port must be between 1 and 65535.');
  }
  if (selectedPort !== undefined && evidencedPort !== undefined && selectedPort !== evidencedPort) {
    fail('FRONTEND_SCRIPT_PORT_CONFLICT', 'The selected port conflicts with script evidence.');
  }
}

function blocksPlan(diagnostic: FrontendDiagnostic, input: StartInput): boolean {
  return (
    blockingCodes.includes(diagnostic.code) ||
    (input.fixedPort === undefined &&
      diagnostic.code === 'FRONTEND_SCRIPT_PORT_UNKNOWN' &&
      (diagnostic.source === undefined ||
        input.evidence.scripts.some(
          (candidate) => candidate.name === input.script && candidate.source === diagnostic.source,
        )))
  );
}

export const planStart: FrontendAdapter['planStart'] = (input) => {
  const { projectRoot, evidence, manager, script } = input;
  const diagnostics: FrontendDiagnostic[] = [...evidence.diagnostics];
  const scripts = evidence.scripts.filter((item) => item.name === script);
  validateSelection(input, diagnostics);
  validateScript(input, scripts, diagnostics);
  validatePort(input, scripts, diagnostics);
  const fixedPort = input.fixedPort ?? scripts[0]?.fixedPort;
  if (
    fixedPort === undefined ||
    diagnostics.length !== evidence.diagnostics.length ||
    diagnostics.some((item) => blocksPlan(item, input))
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
