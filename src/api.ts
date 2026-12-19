import type { Query, RequestMethod } from './model';

export class ApiError extends Error {
  constructor(readonly status: number, message: string) {
    super(message);
  }
}

export type Request = <T>(path: string, method?: RequestMethod, body?: unknown, query?: Query) => Promise<T>;

export function apiPath(path: string, query?: Query): string {
  if (!/^\/(?:[\w-]+|%[\da-f]{2})(?:(?:[\w-]|%[\da-f]{2})|\/(?!\/))*$/i.test(path)) {
    throw new Error('Invalid API path');
  }
  if (path.split('/').some((segment) => /[/\\]/.test(decodeURIComponent(segment)) || /^(?:\.|\.\.)$/.test(decodeURIComponent(segment)))) {
    throw new Error('Invalid API path');
  }
  const search = new URLSearchParams();
  for (const [key, value] of Object.entries(query ?? {})) {
    if (value !== undefined && value !== null && value !== '') search.set(key, String(value));
  }
  const params = search.toString();
  return '/api' + path + (params ? '?' + params : '');
}

async function result<T>(response: Response): Promise<T> {
  const body = await response.text();
  let data;
  try {
    data = body ? JSON.parse(body) : null;
  } catch {
    if (response.ok) throw new ApiError(response.status, 'The Segue API returned an unexpected response.');
  }
  if (!response.ok) {
    const issue = data?.message;
    throw new ApiError(response.status, Array.isArray(issue) ? issue.join('. ') :
      typeof issue === 'string' ? issue : `The Segue API returned HTTP ${response.status}.`);
  }
  return data;
}

export function createApi(origin: string, onExpired: () => void, fetcher = fetch) {
  let refreshing: Promise<Response> | undefined;
  let generation = 0;

  async function send(path: string, method: RequestMethod = 'GET', body?: unknown, query?: Query) {
    const signal = new AbortController();
    const timeout = setTimeout(() => signal.abort(), 20000);
    const binary = body instanceof Blob;
    try {
      return await fetcher(origin + apiPath(path, query), {
        method, signal: signal.signal, credentials: 'include',
        headers: body === undefined && method === 'GET' ? { Accept: 'application/json' } :
          { Accept: 'application/json', 'Content-Type': binary ? body.type : 'application/json' },
        body: binary ? body : body === undefined ? undefined : JSON.stringify(body),
      });
    } catch {
      throw new ApiError(0, 'Could not reach Segue. Check your connection and try again.');
    } finally {
      clearTimeout(timeout);
    }
  }

  const publicRequest: Request = async <T>(path: string, method?: RequestMethod, body?: unknown, query?: Query) => result<T>(await send(path, method, body, query));

  const request: Request = async <T>(path: string, method?: RequestMethod, body?: unknown, query?: Query) => {
    const initialGeneration = generation;
    let response = await send(path, method, body, query);
    if (response.status === 401 && generation !== initialGeneration) response = await send(path, method, body, query);
    if (response.status === 401) {
      refreshing ??= send('/auth/refresh', 'POST').then((renewed) => {
        if (renewed.ok) generation++;
        return renewed;
      }).finally(() => { refreshing = undefined; });
      const renewed = await refreshing;
      response = renewed.ok ? await send(path, method, body, query) : renewed.clone();
    }
    if (response.status === 401) onExpired();
    return result<T>(response);
  };

  return { request, publicRequest };
}
