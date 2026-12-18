import assert from 'node:assert/strict';
import { container, validateHostPorts } from 'tinfra';

// The host network publishes nothing, and the options no engine should receive are refused.
assert.throws(
  () => validateHostPorts({ image: 'x', labels: {}, ports: [80], network: 'host' }),
  /host network/,
);
validateHostPorts({ image: 'x', labels: {}, ports: [], network: 'host', capDrop: ['ALL'] });
assert.throws(() => container({ image: 'x', network: 'host', port: 80, hostPort: 80 }), /hostPort/);
assert.throws(() => container({ image: 'x', binds: { '/a': 'b' } }), /absolute path/);
assert.throws(() => container({ image: 'x', capAdd: ['--privileged'] }), /capability name/);
