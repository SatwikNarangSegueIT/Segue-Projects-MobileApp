import type { Query, RequestMethod } from './model';

export class ApiError extends Error {
  constructor(readonly status: number, message: string) {
    super(message);
  }
}

export type Request = <T>(path: string, method?: RequestMethod, body?: unknown, query?: Query) => Promise<T>;

export function apiPath(path: string, query?: Query): string {
  if (!/^\/[\w/-]+$/.test(path) || path.startsWith('//')) throw new Error('Invalid API path');
  const search = new URLSearchParams();
  Object.entries(query ?? {}).forEach(([key, value]) => {
    if (value !== undefined && value !== null && value !== '') search.set(key, String(value));
  });
  return '/api' + path + (search.toString() ? '?' + search.toString() : '');
}

export function bootstrapScript(origin: string, channel: string): string {
  return `
    (() => {
      if (window.top !== window || location.origin !== ${JSON.stringify(origin)}) return;
      if (window.__segueMobileChannel === ${JSON.stringify(channel)}) return;
      const channel = ${JSON.stringify(channel)};
      window.__segueMobileChannel = channel;
      const post = (message) => window.ReactNativeWebView.postMessage(JSON.stringify({ ...message, channel }));
      const report = () => post({ type: 'route', href: location.href });
      for (const action of ['pushState', 'replaceState']) {
        const original = history[action];
        history[action] = function (...args) {
          const result = original.apply(this, args);
          report();
          return result;
        };
      }
      addEventListener('popstate', report);
      addEventListener('hashchange', report);

      let refresh;
      let generation = 0;
      const networkFetch = window.fetch.bind(window);
      const refreshSession = (input, options) => {
        refresh ??= networkFetch(input, options).then((result) => {
          if (result.ok) generation++;
          return result;
        }).finally(() => { refresh = undefined; });
        return refresh.then((result) => result.clone());
      };
      window.fetch = (input, options) => {
        const request = input instanceof Request ? input : undefined;
        const method = (options?.method ?? request?.method ?? 'GET').toUpperCase();
        if (method === 'POST' && new URL(request?.url ?? input, location.href).href === location.origin + '/api/auth/refresh') {
          return refreshSession(input, options);
        }
        return networkFetch(input, options);
      };
      const send = (path, method, body) => fetch(path, {
        method, body: body === undefined ? undefined : JSON.stringify(body),
        headers: body === undefined ? undefined : { 'Content-Type': 'application/json' },
        credentials: 'same-origin', redirect: 'error', cache: 'no-store',
      });

      window.__segueMobileRequest = async (id, path, method, body) => {
        try {
          if (!path.startsWith('/api/') || new URL(path, location.href).origin !== location.origin) return;
          const initialGeneration = generation;
          let response = await send(path, method, body);
          if (response.status === 401 && generation !== initialGeneration) response = await send(path, method, body);
          if (response.status === 401) {
            const result = await send('/api/auth/refresh', 'POST');
            if (result.ok) response = await send(path, method, body);
            else response = result;
          }
          const text = await response.text();
          let data;
          try { data = text ? JSON.parse(text) : null; }
          catch { throw new Error('The server returned an unexpected response.'); }
          post({ type: 'response', id, status: response.status, data });
        } catch (error) {
          post({ type: 'response', id, status: 0, data: { message: error.message || 'Connection failed.' } });
        }
      };

      const isDownload = (link) => link?.hasAttribute('download') && link.href.startsWith('blob:' + location.origin + '/');
      const download = async (link) => {
        try {
          const blob = await (await fetch(link.href)).blob();
          if (blob.size > 5 * 1024 * 1024) throw new Error('The download exceeds 5 MB.');
          const reader = new FileReader();
          reader.onload = () => post({ type: 'download', name: link.download, data: reader.result });
          reader.onerror = () => post({ type: 'downloadError', message: 'The file could not be read.' });
          reader.readAsDataURL(blob);
        } catch (error) {
          post({ type: 'downloadError', message: error.message });
        }
      };
      const click = HTMLAnchorElement.prototype.click;
      HTMLAnchorElement.prototype.click = function () {
        if (isDownload(this)) void download(this);
        else click.call(this);
      };
      document.addEventListener('click', (event) => {
        const link = event.target instanceof Element && event.target.closest('a[download]');
        if (!isDownload(link)) return;
        event.preventDefault();
        void download(link);
      }, true);
      report();
    })();
    true;
  `;
}
