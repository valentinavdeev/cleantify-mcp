import { createServer } from 'node:http';
import type { IncomingMessage, ServerResponse } from 'node:http';
import type { AddressInfo } from 'node:net';
import { fileURLToPath } from 'node:url';
import { Client } from '@modelcontextprotocol/client';
import { StdioClientTransport } from '@modelcontextprotocol/client/stdio';

export const entry = fileURLToPath(new URL(process.env.CLEANTIFY_MCP_ENTRY ?? '../src/index.ts', import.meta.url));
export const testKey = `ct_${'A'.repeat(20)}_${'b'.repeat(22)}`;

export interface Recorded { method: string; path: string; headers: IncomingMessage['headers']; body: unknown }
export type Reply = (request: Recorded, response: ServerResponse) => void | Promise<void>;

/** Local stand-in for the Cleantify REST API; records every request it receives. */
export async function startStub(reply: Reply) {
  const requests: Recorded[] = [];
  const server = createServer(async (request, response) => {
    const chunks: Buffer[] = [];
    for await (const chunk of request) chunks.push(chunk as Buffer);
    const text = Buffer.concat(chunks).toString('utf8');
    const recorded = { method: request.method ?? '', path: request.url ?? '', headers: request.headers, body: text ? JSON.parse(text) : undefined };
    requests.push(recorded);
    await reply(recorded, response);
  });
  await new Promise<void>(resolve => server.listen(0, '127.0.0.1', resolve));
  const { port } = server.address() as AddressInfo;
  return {
    url: `http://127.0.0.1:${port}`,
    requests,
    close: () => new Promise<void>(resolve => { server.closeAllConnections(); server.close(() => resolve()); }),
  };
}

export function json(response: ServerResponse, status: number, body: unknown) {
  response.writeHead(status, { 'content-type': 'application/json' });
  response.end(JSON.stringify(body));
}

export const succeeded = (data: unknown) => ({ request_id: 'r1', status: 'succeeded', data, error: null, usage: { search: 0, read: 1 } });

export async function connect(env: Record<string, string>) {
  const stderr: Buffer[] = [];
  const transport = new StdioClientTransport({ command: process.execPath, args: [entry], env: { PATH: process.env.PATH ?? '', ...env }, stderr: 'pipe' });
  transport.stderr?.on('data', (chunk: Buffer) => stderr.push(chunk));
  const client = new Client({ name: 'test', version: '0' });
  await client.connect(transport);
  return { client, stderr: () => Buffer.concat(stderr).toString('utf8'), close: () => client.close() };
}
