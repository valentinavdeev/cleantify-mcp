import type { Config } from './config.ts';

export interface ApiResult {
  request_id: string;
  status: 'succeeded' | 'partial' | 'failed';
  data: unknown;
  error: { code: string; message: string; retry_at?: string; limit?: number } | null;
  usage: unknown;
}

// The service gives each operation 240 s; the extra 20 s covers the network.
export const timeoutMs = 260_000;

const routes: Record<string, string> = {
  web_results: 'search',
  web_fetch: 'fetch',
  web_search: 'search-and-fetch',
  image_search: 'images',
  wordstat: 'wordstat',
};

export const isTool = (name: string) => Object.hasOwn(routes, name);

/** Maps a tool call onto the REST body; web_search reads as many pages as it finds. */
export function restRequest(name: string, args: Record<string, unknown>) {
  const path = routes[name];
  if (!path) throw new Error(`Unknown tool ${name}`);
  if (name !== 'web_search') return { path, body: args };
  const { limit, ...rest } = args;
  const count = limit ?? 3;
  return { path, body: { ...rest, limit: count, fetch_count: count } };
}

function failure(code: string, message: string): ApiResult {
  return { request_id: crypto.randomUUID(), status: 'failed', data: null, error: { code, message }, usage: null };
}

function isApiResult(value: unknown): value is ApiResult {
  if (!value || typeof value !== 'object') return false;
  const status = (value as { status?: unknown }).status;
  return status === 'succeeded' || status === 'partial' || status === 'failed';
}

export async function callApi(config: Config, name: string, args: Record<string, unknown>, signal: AbortSignal): Promise<ApiResult> {
  const { path, body } = restRequest(name, args);
  let response: Response;
  try {
    response = await fetch(new URL(`/api/v1/${path}`, config.apiUrl), {
      method: 'POST',
      headers: { authorization: `Bearer ${config.apiKey}`, 'content-type': 'application/json', accept: 'application/json' },
      body: JSON.stringify(body),
      redirect: 'error',
      signal: AbortSignal.any([AbortSignal.timeout(timeoutMs), signal]),
    });
  } catch (cause) {
    if (signal.aborted) throw cause;
    if (cause instanceof DOMException && cause.name === 'TimeoutError') return failure('deadline_exceeded', 'Cleantify did not answer in time.');
    return failure('network_error', 'Cleantify is unreachable.');
  }
  let payload: unknown;
  try { payload = await response.json(); }
  catch (cause) {
    if (signal.aborted) throw cause;
    return failure('invalid_response', `Cleantify answered HTTP ${response.status} without a result.`);
  }
  return isApiResult(payload) ? payload : failure('invalid_response', `Cleantify answered HTTP ${response.status} without a result.`);
}
