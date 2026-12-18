import type { Sweep, SweepOptions, SweepStep, sweep } from 'tinfra/vitest';

type Same<A, B> = [A] extends [B] ? ([B] extends [A] ? true : never) : never;

export type SweepExports = [typeof sweep, Sweep, SweepOptions, SweepStep];
export const sweepOptions: Same<Parameters<typeof sweep>[0], SweepOptions | undefined> = true;
export const sweepSteps: Same<Sweep['steps'], readonly SweepStep[]> = true;
