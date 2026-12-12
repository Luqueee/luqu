import { http } from 'luqu/http';
import { nestlet, workspaces } from 'luqu/workspaces';
import { luqu, service } from 'luqu';
import { z } from 'zod';
import { nestletHost } from './host';

const env = { EXTRA: JSON.stringify('hello from Luqu') };
const port = 8080;
const input = process.env.LUQU_NESTLET_INPUT;
const command = process.env.LUQU_OCI_HTTP_WORKLOAD;

function application() {
  if (input !== undefined) {
    return workspaces(nestlet(nestletHost(input)))(
      { imageId: 'http', argv: ['/workload', 'serve-http'], guestTcpPort: port, env },
      { readyPath: '/health' },
    );
  }
  if (!command) {
    throw new Error(
      'Set LUQU_NESTLET_INPUT for KVM or LUQU_OCI_HTTP_WORKLOAD for a local process.',
    );
  }
  return service({
    command: [command, 'serve-http'],
    env,
    port,
    ready: { type: 'http', path: '/health' },
  });
}

const contract = http.define({ health: { method: 'GET', path: '/health', response: z.string() } });

export default luqu.bind('api', application(), { contract });
