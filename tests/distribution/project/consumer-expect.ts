import { external, tinfra } from 'tinfra';

// `expect.used` receives the outputs of the resource and answers whether it was used.
export const stack = tinfra.bind('sim', external({ url: 'http://sim' }), {
  expect: {
    used: async ({ url }) => (await fetch(`${url}/requests`)).ok,
    reason: 'the client never reached the simulator',
  },
});
export const started: Promise<AsyncDisposable> = stack.start(['sim']);
// @ts-expect-error -- `used` must answer with a boolean
tinfra.bind('bad', external({ url: 'u' }), { expect: { used: () => 'yes' } });
