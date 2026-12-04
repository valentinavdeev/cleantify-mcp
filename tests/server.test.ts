import assert from 'node:assert/strict';
import { spawn, spawnSync } from 'node:child_process';
import { chmodSync, mkdirSync, mkdtempSync, readFileSync, renameSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { after, before, describe, test } from 'node:test';
import { connect, entry, json, startStub, succeeded, testKey } from './helpers.ts';
import type { Recorded } from './helpers.ts';

const serviceTools = JSON.parse(readFileSync(new URL('./fixtures/service-tools.json', import.meta.url), 'utf8')).tools;

describe('tools (A1)', () => {
  test('lists exactly the service tools with identical schemas', async () => {
    const stub = await startStub((_, response) => json(response, 500, {}));
    const session = await connect({ CLEANTIFY_API_KEY: testKey, CLEANTIFY_API_URL: stub.url });
    try {
      const { tools } = await session.client.listTools();
      assert.deepEqual(tools, serviceTools);
      assert.equal(stub.requests.length, 0, 'listing tools must not call the API');
    } finally { await session.close(); await stub.close(); }
  });
});

describe('routing, auth and pass-through (A2–A4)', () => {
  let stub: Awaited<ReturnType<typeof startStub>>;
  let session: Awaited<ReturnType<typeof connect>>;
  before(async () => {
    stub = await startStub((request, response) => json(response, 200, succeeded({ echo: request.path })));
    session = await connect({ CLEANTIFY_API_KEY: testKey, CLEANTIFY_API_URL: stub.url });
  });
  after(async () => { await session.close(); await stub.close(); });
  const last = (): Recorded => stub.requests.at(-1)!;

  const cases: [string, Record<string, unknown>, string, Record<string, unknown>][] = [
    ['web_results', { query: 'postgres', limit: 4, search_type: 'ru' }, '/api/v1/search', { query: 'postgres', limit: 4, search_type: 'ru' }],
    ['web_fetch', { url: 'https://example.com/', max_chars: 5000 }, '/api/v1/fetch', { url: 'https://example.com/', max_chars: 5000 }],
    ['web_search', { query: 'postgres' }, '/api/v1/search-and-fetch', { query: 'postgres', limit: 3, fetch_count: 3 }],
    ['web_search', { query: 'postgres', limit: 5, page: 1 }, '/api/v1/search-and-fetch', { query: 'postgres', page: 1, limit: 5, fetch_count: 5 }],
    ['image_search', { query: 'кот', size: 'large' }, '/api/v1/images', { query: 'кот', size: 'large' }],
    ['wordstat', { phrase: 'купить велосипед', regions: [213], limit: 20 }, '/api/v1/wordstat', { phrase: 'купить велосипед', regions: [213], limit: 20 }],
  ];
  for (const [name, args, path, body] of cases) {
    test(`${name} ${JSON.stringify(args)} → POST ${path}`, async () => {
      const result = await session.client.callTool({ name, arguments: args });
      const request = last();
      assert.equal(request.method, 'POST');
      assert.equal(request.path, path);
      assert.deepEqual(request.body, body);
      assert.equal(request.headers.authorization, `Bearer ${testKey}`);
      assert.equal(request.headers['content-type'], 'application/json');
      assert.equal(request.headers.origin, undefined);
      assert.equal(result.isError, false);
      assert.deepEqual(result.structuredContent, succeeded({ echo: path }));
      assert.deepEqual(JSON.parse((result.content as { text: string }[])[0]!.text), result.structuredContent);
    });
  }
});

describe('service failures pass through (A4)', () => {
  for (const [status, code] of [[401, 'unauthorized'], [429, 'rate_limited'], [503, 'service_paused'], [400, 'invalid_input']] as const) {
    test(`HTTP ${status} ${code}`, async () => {
      const failure = { request_id: 'r2', status: 'failed', data: null, error: { code, message: 'сообщение сервиса' }, usage: null };
      const stub = await startStub((_, response) => json(response, status, failure));
      const session = await connect({ CLEANTIFY_API_KEY: testKey, CLEANTIFY_API_URL: stub.url });
      try {
        const result = await session.client.callTool({ name: 'web_results', arguments: { query: 'x' } });
        assert.equal(result.isError, true);
        assert.deepEqual(result.structuredContent, failure);
      } finally { await session.close(); await stub.close(); }
    });
  }
  test('partial result is not an error', async () => {
    const partial = { ...succeeded({ pages: [] }), status: 'partial' };
    const stub = await startStub((_, response) => json(response, 200, partial));
    const session = await connect({ CLEANTIFY_API_KEY: testKey, CLEANTIFY_API_URL: stub.url });
    try {
      const result = await session.client.callTool({ name: 'web_search', arguments: { query: 'x' } });
      assert.equal(result.isError, false);
      assert.deepEqual(result.structuredContent, partial);
    } finally { await session.close(); await stub.close(); }
  });
});

describe('local failures (A5–A7)', () => {
  const failedWith = (result: Awaited<ReturnType<Awaited<ReturnType<typeof connect>>['client']['callTool']>>, code: string) => {
    assert.equal(result.isError, true);
    const content = result.structuredContent as { status: string; error: { code: string; message: string } };
    assert.equal(content.status, 'failed');
    assert.equal(content.error.code, code);
    assert.doesNotMatch(JSON.stringify(result), /Error:|at |ECONN|fetch failed/);
  };
  test('non-JSON response', async () => {
    const stub = await startStub((_, response) => { response.writeHead(502, { 'content-type': 'text/html' }); response.end('<html>bad gateway</html>'); });
    const session = await connect({ CLEANTIFY_API_KEY: testKey, CLEANTIFY_API_URL: stub.url });
    try { failedWith(await session.client.callTool({ name: 'web_fetch', arguments: { url: 'https://example.com/' } }), 'invalid_response'); }
    finally { await session.close(); await stub.close(); }
  });
  test('JSON that is not an API result', async () => {
    const stub = await startStub((_, response) => json(response, 200, { hello: 'world' }));
    const session = await connect({ CLEANTIFY_API_KEY: testKey, CLEANTIFY_API_URL: stub.url });
    try { failedWith(await session.client.callTool({ name: 'web_fetch', arguments: { url: 'https://example.com/' } }), 'invalid_response'); }
    finally { await session.close(); await stub.close(); }
  });
  test('service unreachable', async () => {
    const stub = await startStub((_, response) => json(response, 200, {}));
    const url = stub.url;
    await stub.close();
    const session = await connect({ CLEANTIFY_API_KEY: testKey, CLEANTIFY_API_URL: url });
    try { failedWith(await session.client.callTool({ name: 'web_fetch', arguments: { url: 'https://example.com/' } }), 'network_error'); }
    finally { await session.close(); }
  });
  test('client cancellation aborts the HTTP request', async () => {
    let aborted!: () => void;
    const closed = new Promise<void>(resolve => { aborted = resolve; });
    const stub = await startStub((_, response) => { response.on('close', aborted); });
    const session = await connect({ CLEANTIFY_API_KEY: testKey, CLEANTIFY_API_URL: stub.url });
    try {
      const controller = new AbortController();
      const call = session.client.callTool({ name: 'web_fetch', arguments: { url: 'https://example.com/' } }, { signal: controller.signal });
      while (stub.requests.length === 0) await new Promise(resolve => setTimeout(resolve, 10));
      controller.abort();
      await assert.rejects(call);
      await closed;
    } finally { await session.close(); await stub.close(); }
  });
  test('unknown tool makes no request', async () => {
    const stub = await startStub((_, response) => json(response, 200, succeeded({})));
    const session = await connect({ CLEANTIFY_API_KEY: testKey, CLEANTIFY_API_URL: stub.url });
    try {
      const result = await session.client.callTool({ name: 'crawl', arguments: {} }).catch((cause: unknown) => cause);
      assert.ok(result instanceof Error || (result as { isError?: boolean }).isError === true);
      assert.equal(stub.requests.length, 0);
    } finally { await session.close(); await stub.close(); }
  });
});

describe('startup configuration (A8–A9)', () => {
  // An empty HOME keeps a real ~/.config/cleantify/api-key out of these cases.
  const emptyHome = mkdtempSync(join(tmpdir(), 'cleantify-empty-'));
  after(() => rmSync(emptyHome, { recursive: true }));
  const run = (env: Record<string, string>) => spawnSync(process.execPath, [entry], { env: { PATH: process.env.PATH ?? '', HOME: emptyHome, ...env }, input: '', encoding: 'utf8', timeout: 10000 });
  const bad: [string, Record<string, string>][] = [
    ['missing key', {}],
    ['malformed key', { CLEANTIFY_API_KEY: 'sk-not-a-cleantify-key' }],
    ['key with whitespace', { CLEANTIFY_API_KEY: `${testKey} ` + 'x' }],
    ['plain http to a remote host', { CLEANTIFY_API_KEY: testKey, CLEANTIFY_API_URL: 'http://cleantify.ru' }],
    ['credentials in URL', { CLEANTIFY_API_KEY: testKey, CLEANTIFY_API_URL: 'https://user:pass@cleantify.ru' }],
    ['query in URL', { CLEANTIFY_API_KEY: testKey, CLEANTIFY_API_URL: 'https://cleantify.ru/?a=1' }],
    ['not a URL', { CLEANTIFY_API_KEY: testKey, CLEANTIFY_API_URL: 'cleantify' }],
  ];
  for (const [label, env] of bad) {
    test(`refuses to start: ${label}`, () => {
      const result = run(env);
      assert.notEqual(result.status, 0);
      assert.equal(result.stdout, '');
      assert.match(result.stderr, /CLEANTIFY_API_(KEY|URL)/);
      assert.ok(!result.stderr.includes(testKey), 'stderr must not echo the key');
      if (env.CLEANTIFY_API_KEY) assert.ok(!result.stderr.includes(env.CLEANTIFY_API_KEY));
    });
  }
});

describe('key file (A11)', () => {
  const home = () => mkdtempSync(join(tmpdir(), 'cleantify-home-'));
  const writeKey = (dir: string, content: string, mode: number) => {
    mkdirSync(join(dir, '.config', 'cleantify'), { recursive: true });
    const file = join(dir, '.config', 'cleantify', 'api-key');
    writeFileSync(file, content, { mode });
    chmodSync(file, mode);
    return file;
  };
  const otherKey = `ct_${'Z'.repeat(43)}`;

  test('reads the key from ~/.config/cleantify/api-key when the variable is absent', async () => {
    const dir = home();
    writeKey(dir, `${testKey}\n`, 0o600);
    const stub = await startStub((_, response) => json(response, 200, succeeded({})));
    const session = await connect({ HOME: dir, CLEANTIFY_API_URL: stub.url });
    try {
      await session.client.callTool({ name: 'web_fetch', arguments: { url: 'https://example.com/' } });
      assert.equal(stub.requests[0]!.headers.authorization, `Bearer ${testKey}`);
    } finally { await session.close(); await stub.close(); rmSync(dir, { recursive: true }); }
  });
  test('the variable wins over the file', async () => {
    const dir = home();
    writeKey(dir, otherKey, 0o600);
    const stub = await startStub((_, response) => json(response, 200, succeeded({})));
    const session = await connect({ HOME: dir, CLEANTIFY_API_KEY: testKey, CLEANTIFY_API_URL: stub.url });
    try {
      await session.client.callTool({ name: 'web_fetch', arguments: { url: 'https://example.com/' } });
      assert.equal(stub.requests[0]!.headers.authorization, `Bearer ${testKey}`);
    } finally { await session.close(); await stub.close(); rmSync(dir, { recursive: true }); }
  });
  const refuse = (dir: string) => spawnSync(process.execPath, [entry], { env: { PATH: process.env.PATH ?? '', HOME: dir }, input: '', encoding: 'utf8', timeout: 10000 });
  test('refuses a key file readable by others', { skip: process.platform === 'win32' }, () => {
    const dir = home();
    writeKey(dir, testKey, 0o644);
    const result = refuse(dir);
    rmSync(dir, { recursive: true });
    assert.notEqual(result.status, 0);
    assert.match(result.stderr, /chmod 600/);
    assert.ok(!result.stderr.includes(testKey));
  });
  test('refuses a symlinked key file', { skip: process.platform === 'win32' }, () => {
    const dir = home();
    const real = writeKey(dir, testKey, 0o600);
    const link = join(dir, '.config', 'cleantify', 'api-key');
    renameSync(real, join(dir, 'real-key'));
    symlinkSync(join(dir, 'real-key'), link);
    const result = refuse(dir);
    rmSync(dir, { recursive: true });
    assert.notEqual(result.status, 0);
    assert.ok(!result.stderr.includes(testKey));
  });
  test('without variable and file the message names both', () => {
    const dir = home();
    const result = refuse(dir);
    rmSync(dir, { recursive: true });
    assert.notEqual(result.status, 0);
    assert.match(result.stderr, /CLEANTIFY_API_KEY/);
    assert.match(result.stderr, /\.config\/cleantify\/api-key/);
  });
});

describe('stdout carries only MCP (A10)', () => {
  test('every stdout line is JSON-RPC and the key never leaks', async () => {
    const stub = await startStub((_, response) => json(response, 200, succeeded({ page: { markdown: '# hi' } })));
    const child = spawn(process.execPath, [entry], { env: { PATH: process.env.PATH ?? '', CLEANTIFY_API_KEY: testKey, CLEANTIFY_API_URL: stub.url }, stdio: ['pipe', 'pipe', 'pipe'] });
    let stdout = '', stderr = '';
    child.stdout.on('data', chunk => { stdout += chunk; });
    child.stderr.on('data', chunk => { stderr += chunk; });
    const send = (message: unknown) => child.stdin.write(JSON.stringify(message) + '\n');
    send({ jsonrpc: '2.0', id: 1, method: 'initialize', params: { protocolVersion: '2025-06-18', capabilities: {}, clientInfo: { name: 't', version: '0' } } });
    send({ jsonrpc: '2.0', method: 'notifications/initialized' });
    send({ jsonrpc: '2.0', id: 2, method: 'tools/call', params: { name: 'web_fetch', arguments: { url: 'https://example.com/' } } });
    while (!stdout.includes('"id":2')) await new Promise(resolve => setTimeout(resolve, 10));
    child.stdin.end();
    await new Promise(resolve => child.once('exit', resolve));
    await stub.close();
    for (const line of stdout.split('\n').filter(Boolean)) assert.equal(JSON.parse(line).jsonrpc, '2.0');
    assert.ok(!stdout.includes(testKey) && !stderr.includes(testKey));
  });
});
