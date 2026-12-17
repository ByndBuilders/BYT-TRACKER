/**
 * API client — dual mode:
 *   SERVER mode: realtime Node server reachable on the same origin (:8787 proxied locally).
 *   LOCAL mode:  no server (Netlify static deploy). All calls handled by localStorage via localDb.ts.
 *
 * Detection: we probe /api/bootstrap and check the response is valid JSON from OUR server
 * (contains the "users" key). Netlify's own 404 HTML page fails that check → LOCAL mode.
 */
import { localApiCall } from './localDb';

const TOKEN_KEY = 'bynd_token';

export function getToken(): string | null {
  return localStorage.getItem(TOKEN_KEY);
}
export function setToken(token: string | null) {
  if (token) localStorage.setItem(TOKEN_KEY, token);
  else localStorage.removeItem(TOKEN_KEY);
}

export class ApiError extends Error {
  status: number;
  constructor(message: string, status: number) {
    super(message);
    this.status = status;
  }
}

// ── Mode detection ──────────────────────────────────────────────────────────
// Cached across the whole session. Never changes once set.
let _mode: 'server' | 'local' | null = null;
let _probePromise: Promise<'server' | 'local'> | null = null;

function detectMode(): Promise<'server' | 'local'> {
  if (_mode) return Promise.resolve(_mode);
  if (_probePromise) return _probePromise;

  _probePromise = (async () => {
    try {
      const res = await fetch('/api/bootstrap', {
        method: 'GET',
        signal: AbortSignal.timeout(1500),
        headers: getToken() ? { Authorization: `Bearer ${getToken()}` } : {},
      });
      // Must be JSON and must come from our server.
      // Netlify 404 returns HTML — that parse will throw → local mode.
      const contentType = res.headers.get('content-type') || '';
      if (!contentType.includes('application/json')) {
        _mode = 'local';
        return 'local';
      }
      const data = await res.json();
      // Our server always returns either { users:[] } (200) or { error:string } (401).
      // Netlify's CDN never returns either of those.
      if ('users' in data || 'error' in data) {
        _mode = 'server';
        return 'server';
      }
      _mode = 'local';
      return 'local';
    } catch {
      // Network error, timeout, or JSON parse failure → no server
      _mode = 'local';
      return 'local';
    }
  })();

  return _probePromise;
}

export interface Snapshot {
  users: any[];
  teams: any[];
  tasks: any[];
  projects: any[];
  reports: any[];
  notifications: any[];
  activityFeed: any[];
  me: any | null;
}

// Exported so main.tsx can kick off detection before any form submission
export { detectMode };
export async function api<T = any>(
  path: string,
  options: { method?: string; body?: unknown } = {},
): Promise<T> {
  const method = options.method || (options.body !== undefined ? 'POST' : 'GET');
  const token  = getToken();

  const mode = await detectMode();

  if (mode === 'server') {
    // ── Real realtime server ────────────────────────────────────────────────
    const headers: Record<string, string> = { 'Content-Type': 'application/json' };
    if (token) headers.Authorization = `Bearer ${token}`;

    let res: Response;
    try {
      res = await fetch(path, {
        method,
        headers,
        body: options.body !== undefined ? JSON.stringify(options.body) : undefined,
      });
    } catch {
      // Server disappeared mid-session → fall back to local for this request
      _mode = 'local';
      return api<T>(path, options);
    }

    let data: any = {};
    try { data = await res.json(); } catch {}

    if (!res.ok) {
      if (res.status === 401 && !path.startsWith('/api/auth')) {
        setToken(null);
        if (!window.location.pathname.startsWith('/login')) window.location.assign('/login');
      }
      throw new ApiError(data.error || `Request failed (${res.status})`, res.status);
    }
    return data as T;

  } else {
    // ── localStorage backend (Netlify / offline) ───────────────────────────
    const { status, data } = localApiCall(path, method, options.body ?? {}, token);

    if (status >= 400) {
      if (status === 401 && !path.startsWith('/api/auth')) {
        setToken(null);
        if (!window.location.pathname.startsWith('/login')) window.location.assign('/login');
      }
      throw new ApiError(data.error || `Request failed (${status})`, status);
    }
    return data as T;
  }
}

// ── SSE / local realtime ─────────────────────────────────────────────────────
export function subscribeRealtime(handlers: {
  onSnapshot?: () => void;
  onNotification?: (payload: { userId: string; notification: any }) => void;
  onDown?: () => void;
}): () => void {
  if (_mode !== 'server') {
    // Local mode: re-hydrate on focus or storage changes (multi-tab sync)
    const refresh = () => handlers.onSnapshot?.();
    window.addEventListener('focus', refresh);
    window.addEventListener('storage', refresh);
    return () => {
      window.removeEventListener('focus', refresh);
      window.removeEventListener('storage', refresh);
    };
  }

  const token = getToken();
  if (!token) return () => {};

  let es: EventSource | null = null;
  let closed = false;
  let retryTimer: ReturnType<typeof setTimeout> | null = null;

  const connect = () => {
    if (closed) return;
    es = new EventSource(`/events?token=${encodeURIComponent(token)}`);

    es.addEventListener('snapshot', () => handlers.onSnapshot?.());
    es.addEventListener('notification', e => {
      try { handlers.onNotification?.(JSON.parse((e as MessageEvent).data)); } catch {}
    });
    es.onerror = () => {
      es?.close();
      if (!closed) {
        handlers.onDown?.();
        retryTimer = setTimeout(connect, 3000);
      }
    };
  };

  connect();

  return () => {
    closed = true;
    if (retryTimer) clearTimeout(retryTimer);
    es?.close();
  };
}
