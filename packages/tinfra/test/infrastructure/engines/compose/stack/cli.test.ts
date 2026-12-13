import { describe, expect, it } from 'vitest';
import {
  argumentsFor,
  override,
  portNumber,
} from '../../../../../src/infrastructure/engines/compose/stack/cli';
import type { Topology } from '../../../../../src/sources/compose/topology';

const topology: Topology = {
  files: [],
  env: {},
  services: {
    db: {
      name: 'db',
      image: 'redis:7',
      ports: [6379, 6380],
      environment: {},
      dependsOn: [],
      healthcheck: false,
      hints: {},
    },
    worker: {
      name: 'worker',
      image: 'busybox:1.36',
      ports: [],
      environment: {},
      dependsOn: [],
      healthcheck: false,
      hints: {},
    },
  },
};

describe('compose CLI', () => {
  it('overrides published ports and labels every service', () => {
    expect(override(topology, 'session')).toBe(
      'services:\n  "db":\n    labels:\n      tinfra.session: "session"\n    ports: !override ["6379","6380"]\n  "worker":\n    labels:\n      tinfra.session: "session"\n',
    );
  });
  it('constructs arguments and parses IPv4 and IPv6 published addresses', () => {
    expect(argumentsFor('tinfra-test', ['/tmp/a', '/tmp/b'], ['port', 'db', '6379'])).toEqual([
      'compose',
      '-p',
      'tinfra-test',
      '-f',
      '/tmp/a',
      '-f',
      '/tmp/b',
      'port',
      'db',
      '6379',
    ]);
    expect(portNumber('0.0.0.0:49153\n', 'db', 6379)).toBe('49153');
    expect(portNumber('[::]:49154\n', 'db', 6379)).toBe('49154');
    expect(() => portNumber('invalid', 'db', 6379)).toThrow('db port 6379');
  });
});
