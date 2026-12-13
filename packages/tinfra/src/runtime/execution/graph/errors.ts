import { TinfraError } from '../../resources';

/** The resources of an environment reference each other in a loop; `message` shows the loop. */
export class CycleError extends TinfraError {
  constructor(path: readonly string[]) {
    super('dependency_cycle', `Resource dependency cycle: ${path.join(' -> ')}`);
    this.name = 'CycleError';
  }
}
