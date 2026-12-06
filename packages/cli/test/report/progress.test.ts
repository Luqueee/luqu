import { LogLevels } from 'consola';
import { afterEach, describe, expect, it } from 'vitest';
import { log, reportProgress } from '../../src/report';

const reporters = [...log.options.reporters];
afterEach(() => {
  log.level = LogLevels.info;
  log.setReporters(reporters);
});

describe('reportProgress', () => {
  it('shows the steps always and the lines of a step only with --verbose', () => {
    const lines: string[] = [];
    log.setReporters([{ log: ({ type, args }) => lines.push(`${type}: ${args.join(' ')}`) }]);
    const events = [
      { resource: 'api', message: 'Building api from /app' },
      { resource: 'api', message: '#5 RUN npm ci', detail: true as const },
    ];
    events.forEach(reportProgress);
    expect(lines).toEqual(['info: Building api from /app']);
    log.level = LogLevels.debug;
    events.forEach(reportProgress);
    expect(lines.slice(1)).toEqual(['info: Building api from /app', 'debug: #5 RUN npm ci']);
  });
});
