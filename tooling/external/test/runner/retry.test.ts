import {
  appendFileSync,
  chmodSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { expect, it } from 'vitest';
import { DockerError, executeNetwork, prepareContainer, retry } from '../../src/runner/docker';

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

const lines = (log: string) => readFileSync(log, 'utf8').trim().split('\n');
const execs = (log: string) => lines(log).filter((line) => / exec .*sh -c/.test(` ${line}`));

// Containers named in `failing` fail their network command with a recorded status (proof it ended);
// `rm` fails for those in `stuck`. Anything else succeeds.
function fakeScript(failing: string[], stuck: string[] = []): string {
  const fails = failing.map((id) => `*" ${id} env "*`).join('|') || '"-"';
  const rm = stuck.map((id) => `*" rm -f ${id}"*`).join('|') || '"-"';
  return `case "$*" in ${rm}) exit 1;; *" cat "*) echo 1; exit 0;; ${fails}) exit 1;; esac\nexit 0`;
}

function scenario(
  script: string,
  prepare: (container: string, log: string) => void,
  check: (outcome: { log: string; tracked: string[]; failed: number; error?: unknown }) => void,
  pause = 0,
): void {
  withFakeDocker(script, (log) => {
    let n = 0;
    const tracked: string[] = [];
    let failed = 0;
    let error: unknown;
    try {
      prepareContainer({
        create: () => {
          appendFileSync(log, `create c${n + 1}\n`);
          return `c${++n}`;
        },
        prepare: (container) => prepare(container, log),
        track: (container) => tracked.push(container),
        failed: () => failed++,
        pause,
      });
    } catch (caught) {
      error = caught;
    }
    check({ log, tracked, failed, error });
  });
}

const download = (container: string) => executeNetwork(container, '/work', ['true'], 5000);

it('retries a transient network failure on a new container, repeating the whole preparation', () => {
  scenario(
    fakeScript(['c1', 'c2']),
    (container, log) => {
      appendFileSync(log, `step-one ${container}\n`);
      download(container);
      appendFileSync(log, `step-two ${container}\n`);
    },
    ({ log, tracked, failed, error }) => {
      expect(error).toBeUndefined();
      expect(failed).toBe(2);
      expect(tracked.at(-1)).toBe('c3');
      const all = lines(log);
      const at = (needle: string) => all.findIndex((line) => line.includes(needle));
      // each failed container is removed before the next one exists, nothing else is removed
      expect(at('rm -f c1')).toBeLessThan(at('create c2'));
      expect(at('rm -f c2')).toBeLessThan(at('create c3'));
      expect(all.filter((line) => line.includes(' rm '))).toHaveLength(2);
      // the preparation ran from the start on every container and finished only on the last
      expect(all.filter((line) => line.startsWith('step-one'))).toHaveLength(3);
      expect(all.filter((line) => line.startsWith('step-two'))).toEqual(['step-two c3']);
    },
  );
});

it('gives up after three attempts, removing the failed containers but leaving the last tracked', () => {
  scenario(
    fakeScript(['c1', 'c2', 'c3']),
    (container) => download(container),
    ({ log, tracked, failed, error }) => {
      expect(String(error)).toContain('Docker command failed');
      expect(lines(log).filter((line) => line.startsWith('create'))).toHaveLength(3);
      for (const id of ['c1', 'c2'])
        expect(lines(log).filter((line) => line.includes(`rm -f ${id}`))).toHaveLength(1);
      expect(lines(log).some((line) => line.includes('rm -f c3'))).toBe(false);
      expect(failed).toBe(2); // only attempts that were actually retried
      expect(tracked.at(-1)).toBe('c3'); // the final cleanup removes it
    },
  );
});

it('does not retry a permanent failure and leaves its container for the final cleanup', () => {
  scenario(
    fakeScript([]),
    (container, log) => {
      download(container);
      appendFileSync(log, `after ${container}\n`);
      throw new Error('Fetched commit mismatch');
    },
    ({ log, tracked, failed, error }) => {
      expect(String(error)).toContain('mismatch');
      expect(lines(log).filter((line) => line.startsWith('create'))).toHaveLength(1);
      expect(lines(log).some((line) => line.includes(' rm '))).toBe(false);
      expect(tracked).toEqual(['c1']);
      expect(failed).toBe(0);
    },
  );
});

it('does not retry a timed-out command, which has no proof that it ended', () => {
  // `cat` of the marker fails: the command cannot be proven finished.
  scenario(
    'case "$*" in *" cat "*) exit 1;; esac\nexec sleep 5',
    (container) => executeNetwork(container, '/work', ['true'], 200),
    ({ log, tracked, error }) => {
      expect(String(error)).toContain('Docker command failed');
      expect(execs(log)).toHaveLength(1);
      expect(lines(log).some((line) => line.includes(' rm '))).toBe(false);
      expect(tracked).toEqual(['c1']);
    },
  );
});

it.each(['', '1', 'garbage\n'])('does not retry when the marker holds %j', (content) => {
  scenario(
    `case "$*" in *" cat "*) printf '%s' '${content.replace('\n', '\\n')}'; exit 0;; esac\nexit 1`,
    (container) => download(container),
    ({ log, error }) => {
      expect(String(error)).toContain('Docker command failed');
      expect(execs(log)).toHaveLength(1);
    },
  );
});

it('stops retrying and keeps the container tracked when the failed one cannot be removed', () => {
  scenario(
    fakeScript(['c1'], ['c1']),
    (container) => download(container),
    ({ log, tracked, error }) => {
      expect(String(error)).toContain('Container cleanup failed');
      expect(error instanceof Error ? error.cause : undefined).toBeInstanceOf(DockerError);
      expect(lines(log).filter((line) => line.startsWith('create'))).toHaveLength(1);
      expect(tracked).toEqual(['c1']);
    },
    0,
  );
}, 15_000);

it('executes a network command once per call', () => {
  withFakeDocker(fakeScript(['c1']), (log) => {
    expect(() => executeNetwork('c1', '/work', ['true'], 5000)).toThrow('Docker command failed');
    expect(execs(log)).toHaveLength(1);
  });
});
