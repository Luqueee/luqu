// Examples based on the repository's examples and HTTP documentation.
export const repo = 'https://github.com/Luqueee/luqu';

export const links = {
  examples: `${repo}/tree/main/examples`,
  httpExample: `${repo}/tree/main/examples/http`,
  databaseExample: `${repo}/tree/main/examples/database`,
  rawHttp: '/docs/guides/http-contracts/#raw-http',
  spec: `${repo}/blob/main/docs/specification/LUQU-SPECIFICATION.md`,
};

export const raw = `import { http } from 'luqu/http';

export const client = http.client({ baseUrl: 'http://127.0.0.1:3000' });`;

export const rawTest = `import { expect, test } from 'vitest';
import { client } from './health';

test('the service is healthy', async () => {
  const response = await client.get('/health');
  expect(response.status).toBe(200);
});`;

export const openapi = `openapi: 3.1.0
info:
  title: Users API
  version: 1.0.0
paths:
  /users/{id}:
    get:
      operationId: getUser
      parameters:
        - name: id
          in: path
          required: true
          schema: { type: string }
      responses:
        '200':
          description: A user
          content:
            application/json:
              schema:
                type: object
                required: [id, name]
                properties:
                  id: { type: string }
                  name: { type: string }
        '404':
          description: User not found
          content:
            application/json:
              schema:
                type: object
                required: [message]
                properties:
                  message: { type: string }`;

export const openapiScript = `import { generateClient } from 'luqu/artifacts';
import { importOpenApi } from 'luqu/sources';

const contract = await importOpenApi('./openapi.yaml', { roots: [process.cwd()] });
const { files } = await generateClient(contract);

for (const path of Object.keys(files)) console.log(path);`;
