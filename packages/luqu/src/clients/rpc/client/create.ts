import { X509Certificate } from 'node:crypto';
import { isIP } from 'node:net';
import { Client, credentials } from '@grpc/grpc-js';
import type { DescMethodUnary, MessageInitShape, MessageShape } from '@bufbuild/protobuf';
import { UnaryCallError } from './errors';
import { execute } from './execute';
import type { GrpcClient, GrpcClientOptions, UnaryMethod } from './model';

function buffer(value: string | Uint8Array | undefined): Buffer | undefined {
  return value === undefined ? undefined : Buffer.from(value);
}

function channelSecurity(security: GrpcClientOptions['security'], hostname: string) {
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

export function grpcJs(options: GrpcClientOptions): GrpcClient {
  const url = new URL(options.baseUrl);
  const secure = options.security.kind === 'tls';
  if (
    url.protocol !== (secure ? 'https:' : 'http:') ||
    url.username ||
    url.password ||
    url.pathname !== '/' ||
    url.search ||
    url.hash
  )
    throw new TypeError('Client URL must be an origin matching its explicit security mode');
  const channel = new Client(
    `${url.hostname}:${url.port || (secure ? '443' : '80')}`,
    channelSecurity(options.security, url.hostname),
    {
      'grpc.enable_retries': 0,
      'grpc.max_receive_message_length': 4 * 1024 * 1024,
      'grpc.max_send_message_length': 4 * 1024 * 1024,
    },
  );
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
