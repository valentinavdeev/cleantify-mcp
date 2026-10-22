import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { readdirSync, readFileSync } from 'node:fs';
import { describe, test } from 'node:test';
import { Ajv, addFormats } from '@modelcontextprotocol/server/validators/ajv';

const root = new URL('../', import.meta.url);
const read = (path: string) => readFileSync(new URL(path, root), 'utf8');
const json = (path: string) => JSON.parse(read(path));
const hostedUrl = 'https://cleantify.ru/mcp';

// The SDK's Ajv speaks draft-07; the Agent Plugins schemas use no 2020-12-only keywords,
// so dropping their $schema dialect marker validates the same constraints.
function validator(schemaPath: string) {
  const schema = json(schemaPath);
  delete schema.$schema;
  const ajv = new Ajv({ strict: false, allErrors: true });
  addFormats(ajv);
  const validate = ajv.compile(schema);
  return (document: unknown) => { assert.ok(validate(document), JSON.stringify(validate.errors, null, 2)); };
}

describe('Agent Plugins 1.0.0 (B1)', () => {
  test('plugin.json matches the schema', () => validator('tests/fixtures/schemas/plugin.schema.json')(json('plugin.json')));
  test('mcp.json matches the schema', () => validator('tests/fixtures/schemas/mcp.schema.json')(json('mcp.json')));
  test('mcp.json carries no headers, env or client fields', () => {
    for (const server of Object.values(json('mcp.json').mcpServers) as Record<string, unknown>[]) {
      assert.deepEqual(Object.keys(server).sort(), ['args', 'command', 'type']);
    }
  });
});

describe('MCP Registry (B2)', () => {
  test('server.json matches the 2025-12-11 schema', () => validator('tests/fixtures/schemas/server.schema.json')(json('server.json')));
  test('npm ownership marker matches the registry name', () => assert.equal(json('package.json').mcpName, json('server.json').name));
});

describe('skills (B3)', () => {
  for (const name of readdirSync(new URL('skills/', root))) {
    test(`skills/${name}/SKILL.md frontmatter`, () => {
      const text = read(`skills/${name}/SKILL.md`);
      const front = /^---\n([\s\S]*?)\n---\n/.exec(text)?.[1];
      assert.ok(front, 'frontmatter is missing');
      const field = (key: string) => new RegExp(`^${key}: (.+)$`, 'm').exec(front)?.[1]?.trim();
      assert.equal(field('name'), name);
      assert.match(name, /^[a-z0-9]+(-[a-z0-9]+)*$/);
      const description = field('description') ?? '';
      assert.ok(description.length > 0 && description.length <= 1024);
    });
  }
});

describe('one version everywhere (B4)', () => {
  test('manifests, package and server agree', () => {
    const version = json('package.json').version;
    assert.equal(json('plugin.json').version, version);
    assert.equal(json('.claude-plugin/plugin.json').version, version);
    assert.equal(json('.claude-plugin/marketplace.json').metadata.version, version);
    for (const plugin of json('.claude-plugin/marketplace.json').plugins) assert.equal(plugin.version, version);
    assert.equal(json('gemini-extension.json').version, version);
    assert.equal(json('server.json').version, version);
    for (const pkg of json('server.json').packages) assert.equal(pkg.version, version);
    assert.match(read('src/index.ts'), new RegExp(`export const version = '${version.replaceAll('.', '\\.')}'`));
    assert.deepEqual(json('mcp.json').mcpServers.cleantify.args, ['-y', `cleantify-mcp@${version}`]);
  });
});

describe('no secrets in the repository (B5)', () => {
  test('nothing tracked looks like a Cleantify key', () => {
    const files = execFileSync('git', ['ls-files', '--cached', '--others', '--exclude-standard'], { cwd: root, encoding: 'utf8' }).split('\n').filter(Boolean);
    for (const file of files) {
      if (file === 'package-lock.json') continue;
      const text = read(file);
      // The test helper builds its fake key at runtime, so no literal key exists anywhere.
      assert.doesNotMatch(text, /ct_[A-Za-z0-9_-]{43}(?![A-Za-z0-9_-])/, file);
    }
  });
});

describe('client key handling (B6)', () => {
  test('Claude Code asks for a sensitive key and sends it as Bearer', () => {
    const manifest = json('.claude-plugin/plugin.json');
    assert.equal(manifest.userConfig.api_key.sensitive, true);
    assert.equal(manifest.userConfig.api_key.required, true);
    assert.deepEqual(manifest.mcpServers.cleantify, { type: 'http', url: hostedUrl, headers: { Authorization: 'Bearer ${user_config.api_key}' } });
  });
  test('Gemini CLI stores the key as a sensitive setting', () => {
    const manifest = json('gemini-extension.json');
    assert.deepEqual(manifest.settings.map((setting: { envVar: string; sensitive: boolean }) => [setting.envVar, setting.sensitive]), [['CLEANTIFY_API_KEY', true]]);
    assert.deepEqual(manifest.mcpServers.cleantify, { httpUrl: hostedUrl, headers: { Authorization: 'Bearer ${CLEANTIFY_API_KEY}' } });
  });
  test('MCP Registry marks the key secret on both transports', () => {
    const manifest = json('server.json');
    assert.equal(manifest.remotes[0].url, hostedUrl);
    assert.deepEqual(manifest.remotes[0].headers.map((header: { isSecret: boolean }) => header.isSecret), [true]);
    assert.deepEqual(manifest.packages[0].environmentVariables.map((variable: { name: string; isSecret: boolean }) => [variable.name, variable.isSecret]), [['CLEANTIFY_API_KEY', true]]);
  });
});
