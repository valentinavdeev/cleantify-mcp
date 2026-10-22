export interface Config { apiUrl: URL; apiKey: string }

export class ConfigError extends Error {}

const loopback = new Set(['127.0.0.1', 'localhost', '[::1]']);

export function readConfig(env: NodeJS.ProcessEnv): Config {
  const apiKey = env.CLEANTIFY_API_KEY ?? '';
  // Same shape the service accepts; rejecting early beats a 401 on every call.
  if (!/^ct_[A-Za-z0-9_-]{43}$/.test(apiKey))
    throw new ConfigError('CLEANTIFY_API_KEY is missing or is not a Cleantify key (ct_…). Create one at https://cleantify.ru/cabinet.');
  let apiUrl: URL;
  try { apiUrl = new URL(env.CLEANTIFY_API_URL || 'https://cleantify.ru'); }
  catch { throw new ConfigError('CLEANTIFY_API_URL is not a valid URL.'); }
  const secure = apiUrl.protocol === 'https:' || (apiUrl.protocol === 'http:' && loopback.has(apiUrl.hostname));
  if (!secure || apiUrl.username || apiUrl.password || apiUrl.search || apiUrl.hash || apiUrl.pathname !== '/')
    throw new ConfigError('CLEANTIFY_API_URL must be an https origin such as https://cleantify.ru (plain http only for localhost).');
  return { apiUrl, apiKey };
}
