import { X509Certificate } from 'node:crypto';
import { isIP } from 'node:net';
import { isAbsolute } from 'node:path';
import type { Client } from '@grpc/grpc-js';
import { transport } from './transport';
import type { DescMethodUnary, MessageInitShape, MessageShape } from '@bufbuild/protobuf';
import { UnaryCallError } from './errors';
import { execute } from './execute';
import type { GrpcClient, GrpcClientOptions, UnaryMethod } from './model';

function buffer(value: string | Uint8Array | undefined): Buffer | undefined {
  return value === undefined ? undefined : Buffer.from(value);
}

function channelSecurity(security: GrpcClientOptions['security'], hostname: string) {
  const { credentials } = transport();
  if (security.kind === 'insecure') return credentials.createInsecure();
  if ((security.cert === undefined) !== (security.key === undefined))
    throw new TypeError('TLS client certificate and key must be supplied together');
  const host = hostname.startsWith('[') ? hostname.slice(1, -1) : hostname;
  return credentials.createSsl(
    buffer(security.ca),
    buffer(security.key),
    buffer(security.cert),
    isIP(host)
      ? {
          checkServerIdentity: (_, cert) =>
            new X509Certificate(cert.raw).checkIP(host)
              ? undefined
              : new Error(`Certificate does not match IP address ${host}`),
        }
      : undefined,
  );
}

const channelOptions = {
  'grpc.enable_retries': 0,
  'grpc.max_receive_message_length': 4 * 1024 * 1024,
  'grpc.max_send_message_length': 4 * 1024 * 1024,
};

function openTcpChannel(baseUrl: string, security: GrpcClientOptions['security']): Client {
  const url = new URL(baseUrl);
  const secure = security.kind === 'tls';
  if (
    url.protocol !== (secure ? 'https:' : 'http:') ||
    url.username ||
    url.password ||
    url.pathname !== '/' ||
    url.search ||
    url.hash
  )
    throw new TypeError('Client URL must be an origin matching its explicit security mode');
  const { Client } = transport();
  return new Client(
    `${url.hostname}:${url.port || (secure ? '443' : '80')}`,
    channelSecurity(security, url.hostname),
    channelOptions,
  );
}

function openChannel(options: GrpcClientOptions): Client {
  if (options.socketPath === undefined) return openTcpChannel(options.baseUrl, options.security);
  if (options.baseUrl !== undefined || options.security.kind !== 'insecure')
    throw new TypeError('Unix socket transport cannot be combined with a TCP origin or TLS');
  if (process.platform === 'win32')
    throw new TypeError('Unix socket transport is not supported on Windows');
  if (!isAbsolute(options.socketPath) || options.socketPath.includes('\0'))
    throw new TypeError('Client socketPath must be an absolute Unix socket path');
  const { Client, credentials } = transport();
  return new Client(`unix:${options.socketPath}`, credentials.createInsecure(), channelOptions);
}

export const grpc = { client } as const;

function client(options: GrpcClientOptions): GrpcClient {
  const channel = openChannel(options);
  let closed = false;
  return {
    bind<M extends DescMethodUnary>(
      method: M,
    ): UnaryMethod<MessageInitShape<M['input']>, MessageShape<M['output']>> {
      const result: UnaryMethod<
        MessageInitShape<M['input']>,
        MessageShape<M['output']>
      >['result'] = (input, callOptions) => {
        if (closed) return Promise.reject(new Error('Client has been disposed'));
        return execute<M['input'], M['output']>(channel, method, input, callOptions);
      };
      return {
        result,
        async call(input, callOptions) {
          const response = await result(input, callOptions);
          if ('error' in response) throw new UnaryCallError(response);
          return response.data;
        },
      };
    },
    async [Symbol.asyncDispose]() {
      if (!closed) {
        closed = true;
        channel.close();
      }
    },
  };
}
