import { randomUUID } from 'node:crypto';
import type { ContainerConformanceCheck, ContainerRuntime } from './model';

export function abortCheck(runtime: ContainerRuntime, image: string): ContainerConformanceCheck {
  return {
    name: 'aborted run leaves no labeled container',
    async run() {
      const label = { key: 'tinfra.conformance', value: randomUUID() };
      const controller = new AbortController();
      const pending = runtime.run(
        { image, labels: { [label.key]: label.value }, ports: [], command: ['sleep', '60'] },
        { signal: controller.signal },
      );
      controller.abort(new Error('conformance abort'));
      let succeeded = false;
      try {
        const container = await pending;
        succeeded = true;
        await container.remove({ signal: new AbortController().signal });
      } catch {
        /* expected cancellation */
      }
      if (succeeded) throw new Error('Aborted run resolved');
      if ((await runtime.listByLabel(label)).length !== 0)
        throw new Error('Aborted run leaked a labeled container');
    },
  };
}

export function neverPullCheck(runtime: ContainerRuntime): ContainerConformanceCheck {
  return {
    name: 'never pull rejects missing image',
    async run() {
      const image = `tinfra-missing:${randomUUID()}`;
      let error: unknown;
      try {
        const container = await runtime.run(
          { image, pull: 'never', ports: [], labels: {} },
          { signal: new AbortController().signal },
        );
        await container.remove({ signal: new AbortController().signal });
      } catch (cause) {
        error = cause;
      }
      if (!(error instanceof Error) || !error.message.includes(image))
        throw new Error(`Expected missing image ${image} in error`);
    },
  };
}
