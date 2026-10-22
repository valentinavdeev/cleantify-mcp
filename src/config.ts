import { closeSync, constants, fstatSync, openSync, readFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { join } from 'node:path';

export interface Config { apiUrl: URL; apiKey: string }

export class ConfigError extends Error {}

const loopback = new Set(['127.0.0.1', 'localhost', '[::1]']);
const keyFileLabel = '~/.config/cleantify/api-key';

// Clients may launch stdio servers with a filtered environment (Agent Plugins §9.1),
// so a key file in the home directory is the one location every client reaches.
function readKeyFile(): string | undefined {
  const path = join(homedir(), '.config', 'cleantify', 'api-key');
  let fd: number;
  try { fd = openSync(path, constants.O_RDONLY | (constants.O_NOFOLLOW ?? 0)); }
  catch (cause) {
    if ((cause as NodeJS.ErrnoException).code === 'ENOENT') return undefined;
    throw new ConfigError(`${keyFileLabel} cannot be read; it must be a regular file, not a link.`);
  }
  try {
    const info = fstatSync(fd);
    if (!info.isFile() || info.size > 4096) throw new ConfigError(`${keyFileLabel} must be a small regular file.`);
    if (process.platform !== 'win32' && (info.mode & 0o077)) throw new ConfigError(`${keyFileLabel} is readable by other users; run: chmod 600 ${keyFileLabel}`);
    return readFileSync(fd, 'utf8').trim();
  } finally { closeSync(fd); }
}

export function readConfig(env: NodeJS.ProcessEnv): Config {
  const apiKey = env.CLEANTIFY_API_KEY || readKeyFile() || '';
  // Same shape the service accepts; rejecting early beats a 401 on every call.
  if (!/^ct_[A-Za-z0-9_-]{43}$/.test(apiKey))
    throw new ConfigError(`Set CLEANTIFY_API_KEY or put the key into ${keyFileLabel}. Keys start with ct_ and are created at https://cleantify.ru/cabinet.`);
  let apiUrl: URL;
  try { apiUrl = new URL(env.CLEANTIFY_API_URL || 'https://cleantify.ru'); }
  catch { throw new ConfigError('CLEANTIFY_API_URL is not a valid URL.'); }
  const secure = apiUrl.protocol === 'https:' || (apiUrl.protocol === 'http:' && loopback.has(apiUrl.hostname));
  if (!secure || apiUrl.username || apiUrl.password || apiUrl.search || apiUrl.hash || apiUrl.pathname !== '/')
    throw new ConfigError('CLEANTIFY_API_URL must be an https origin such as https://cleantify.ru (plain http only for localhost).');
  return { apiUrl, apiKey };
}
