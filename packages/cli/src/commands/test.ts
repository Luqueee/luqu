import { testProjects as test } from 'luqu/project';
import type { SessionOutputs } from 'luqu';
import type { TestOptions } from 'luqu/project';
import { log, reportProgress, waitForKept } from '../report';
import { askWebConsent } from './options';

const hooks = {
  onWebConsent: askWebConsent,
  onProgress: reportProgress,
  onStart: () => log.start('Starting resources'),
  onReady: (outputs: SessionOutputs) => {
    const ready = Object.entries(outputs).filter(([, values]) => Object.keys(values).length > 0);
    log.success(`Ready: ${ready.map(([name]) => name).join(', ') || 'no resources'}`);
  },
  onWaitForKept: waitForKept,
  onWarning: (message: string) => log.warn(message),
  onOutput: (stream: 'stdout' | 'stderr', chunk: string) => {
    process[stream].write(chunk);
  },
};
export const testProjects = (options: TestOptions = {}) => test({ ...options, ...hooks });
