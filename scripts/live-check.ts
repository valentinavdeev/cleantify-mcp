// Live checks C1 and C3 from TESTING.md against the real service.
// Usage: CLEANTIFY_KEY_FILE=path/to/key node scripts/live-check.ts
// Reads only web_fetch (no Yandex search) and never prints the key.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { fileURLToPath } from 'node:url';
import { Client, StreamableHTTPClientTransport } from '@modelcontextprotocol/client';
import { StdioClientTransport } from '@modelcontextprotocol/client/stdio';

const keyFile = process.env.CLEANTIFY_KEY_FILE;
if (!keyFile) throw new Error('Set CLEANTIFY_KEY_FILE');
const key = readFileSync(keyFile, 'utf8').trim();
const origin = process.env.CLEANTIFY_API_URL || 'https://cleantify.ru';
const entry = fileURLToPath(new URL('../dist/index.js', import.meta.url));

const local = new Client({ name: 'live-check', version: '0' });
// CLEANTIFY_LIVE_PACKAGE=cleantify-mcp@x.y.z checks the published package through npx instead of dist/.
const published = process.env.CLEANTIFY_LIVE_PACKAGE;
const launch = published ? { command: 'npx', args: ['-y', published], cwd: tmpdir() } : { command: process.execPath, args: [entry] };
await local.connect(new StdioClientTransport({ ...launch, env: { PATH: process.env.PATH ?? '', HOME: process.env.HOME ?? '', ...(process.env.npm_config_cache ? { npm_config_cache: process.env.npm_config_cache } : {}), CLEANTIFY_API_KEY: key, CLEANTIFY_API_URL: origin }, stderr: 'inherit' }));
const hosted = new Client({ name: 'live-check', version: '0' });
await hosted.connect(new StreamableHTTPClientTransport(new URL('/mcp', origin), { requestInit: { headers: { authorization: `Bearer ${key}` } } }));

try {
  const [mine, theirs] = await Promise.all([local.listTools(), hosted.listTools()]);
  assert.deepEqual(mine.tools, theirs.tools);
  console.log(`C3 tools/list matches the hosted server: ${mine.tools.map(tool => tool.name).join(', ')}`);

  const result = await local.callTool({ name: 'web_fetch', arguments: { url: 'https://example.com/', max_chars: 2000 } });
  const content = result.structuredContent as { status: string; error: { code: string } | null; data: { page?: { markdown?: string } } | null };
  console.log(`C1 web_fetch: status=${content.status} error=${content.error?.code ?? 'none'} markdown_chars=${content.data?.page?.markdown?.length ?? 0}`);
  assert.equal(content.status, 'succeeded');
  assert.ok((content.data?.page?.markdown?.length ?? 0) > 0);
} finally {
  await local.close();
  await hosted.close();
}
