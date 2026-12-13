import { chmodSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { expect, it } from 'vitest';
import { DockerError, executeRetrying, retry } from '../../src/runner/docker';

it('does not repeat an action whose error is not retryable', () => {
  let calls = 0;
  expect(() =>
    retry(
      3,
      () => {
        calls++;
        throw new DockerError('timed out', false);
      },
      0,
      (error) => !(error instanceof DockerError) || error.finished,
    ),
  ).toThrow('timed out');
  expect(calls).toBe(1);
});

it('returns the first success after transient failures', () => {
  let calls = 0;
  const value = retry(
    3,
    () => {
      calls++;
      if (calls < 3) throw new Error(`network ${calls}`);
      return 'ok';
    },
    0,
  );
  expect(value).toBe('ok');
  expect(calls).toBe(3);
});

it('rethrows the last error once the attempts are spent', () => {
  let calls = 0;
  expect(() =>
    retry(
      3,
      () => {
        throw new Error(`failure ${++calls}`);
      },
      0,
    ),
  ).toThrow('failure 3');
  expect(calls).toBe(3);
});

function withFakeDocker(script: string, run: (log: string) => void): void {
  const root = mkdtempSync(join(tmpdir(), 'tinfra-fake-docker-'));
  const path = process.env.PATH;
  try {
    const log = join(root, 'calls');
    const bin = join(root, 'docker');
    writeFileSync(bin, `#!/bin/sh\necho "$@" >> '${log}'\n${script}\n`);
    chmodSync(bin, 0o755);
    process.env.PATH = `${root}:${path}`;
    run(log);
  } finally {
    process.env.PATH = path;
    rmSync(root, { recursive: true, force: true });
  }
}

const execs = (log: string) =>
  readFileSync(log, 'utf8')
    .trim()
    .split('\n')
    .filter((line) => / exec .*sh -c/.test(` ${line}`)).length;

it('runs a timed-out docker exec once instead of overlapping retries', () => {
  // `cat` of the marker fails: the command cannot be proven finished.
  withFakeDocker('case "$*" in *" cat "*) exit 1;; esac\nexec sleep 5', (log) => {
    expect(() => executeRetrying('id', '/work', ['true'], 200)).toThrow('Docker command failed');
    expect(execs(log)).toBe(1);
  });
});

it('does not retry a transport error that exits with a status but leaves no proof', () => {
  withFakeDocker('case "$*" in *" cat "*) exit 1;; esac\nexit 1', (log) => {
    expect(() => executeRetrying('id', '/work', ['true'], 5000)).toThrow('Docker command failed');
    expect(execs(log)).toBe(1);
  });
});

it.each(['', '1', 'garbage\n'])('does not retry when the marker holds %j', (content) => {
  withFakeDocker(
    `case "$*" in *" cat "*) printf '%s' '${content.replace('\n', '\\n')}'; exit 0;; esac\nexit 1`,
    (log) => {
      expect(() => executeRetrying('id', '/work', ['true'], 5000)).toThrow('Docker command failed');
      expect(execs(log)).toBe(1);
    },
  );
});

const proven = 'case "$*" in *" cat "*) echo 1; exit 0;; esac\n';

it('retries only after the proof and a restart that kills leftover processes', () => {
  withFakeDocker(
    `${proven}case "$*" in *" inspect "*) echo true; exit 0;; *" restart "*) exit 0;; esac\nexit 1`,
    (log) => {
      expect(() => executeRetrying('id', '/work', ['true'], 5000)).toThrow('Docker command failed');
      expect(execs(log)).toBe(3);
      const lines = readFileSync(log, 'utf8').trim().split('\n');
      const restarts = lines.filter((line) => line.includes(' restart --signal KILL --time 0 id'));
      expect(restarts).toHaveLength(2); // none after the last attempt
      // every restart precedes the next attempt
      lines.forEach((line, index) => {
        if (/ exec .*sh -c/.test(` ${line}`) && index > 0)
          expect(lines.slice(0, index).some((l) => l.includes(' restart '))).toBe(true);
      });
    },
  );
}, 15_000);

it.each([
  ['restart fails', 'case "$*" in *" restart "*) exit 1;; esac\nexit 1'],
  [
    'container not running after restart',
    'case "$*" in *" inspect "*) echo false; exit 0;; *" restart "*) exit 0;; esac\nexit 1',
  ],
])('does not retry when %s', (_name, script) => {
  withFakeDocker(`${proven}${script}`, (log) => {
    expect(() => executeRetrying('id', '/work', ['true'], 5000)).toThrow('Docker command failed');
    expect(execs(log)).toBe(1);
  });
});
