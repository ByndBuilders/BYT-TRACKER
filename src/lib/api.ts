/**
 * API client — dual mode:
 *   SERVER mode: Render backend reachable (VITE_API_URL set) or local dev proxy.
 *   LOCAL mode:  no server reachable → localStorage via localDb.ts.
 */
import { localApiCall } from './localDb';

const TOKEN_KEY = 'bynd_token';

// VITE_API_URL is set at Netlify build time to the Render service URL.
// e.g. https://bynd-track.onrender.com
// Empty string = same-origin (local dev, Vite proxy).
const API_BASE = (import.meta.env.VITE_API_URL || '').replace(/\/$/, '');

// When a backend is configured, it is the only source of truth. The
// per-browser localStorage copy is a static-demo fallback and must never take
// over silently: two people would then see two different teams.
const BACKEND_CONFIGURED = API_BASE.length > 0;

const PROBE_TIMEOUT_MS = 15000;
const PROBE_ATTEMPTS = BACKEND_CONFIGURED ? 4 : 1;
const PROBE_GAP_MS = 3000;

export const SERVER_UNREACHABLE =
  'Cannot reach the server. It may be waking up from sleep, which takes about a minute — try again shortly.';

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

// ── Mode detection ────────────────────────────────────────────────────────────
let _mode: 'server' | 'local' | null = null;
let _probePromise: Promise<'server' | 'local'> | null = null;

export function detectMode(): Promise<'server' | 'local'> {
  if (_mode) return Promise.resolve(_mode);
  if (_probePromise) return _probePromise;

  _probePromise = (async () => {
    for (let attempt = 0; attempt < PROBE_ATTEMPTS; attempt++) {
      if (attempt) await new Promise(r => setTimeout(r, PROBE_GAP_MS));
      try {
        const probeUrl = API_BASE ? `${API_BASE}/health` : '/health';
        const res = await fetch(probeUrl, {
          method: 'GET',
          signal: AbortSignal.timeout(PROBE_TIMEOUT_MS),
        });
        const ct = res.headers.get('content-type') || '';
        if (!ct.includes('application/json')) continue;
        const data = await res.json();
        if (data?.ok === true) { _mode = 'server'; return 'server'; }
      } catch {
        // host asleep or offline — try again
      }
    }
    if (BACKEND_CONFIGURED) {
      // Do not fall back to localStorage: allow a later call to re-probe.
      _probePromise = null;
      throw new Error(SERVER_UNREACHABLE);
    }
    _mode = 'local';
    return 'local';
  })();

  return _probePromise;
}

export interface Snapshot {
  users: any[]; teams: any[]; tasks: any[]; projects: any[];
  reports: any[]; tickets: any[]; notifications: any[]; activityFeed: any[]; me: any | null;
}

// ── Main API caller ───────────────────────────────────────────────────────────
export async function api<T = any>(
  path: string,
  options: { method?: string; body?: unknown } = {},
): Promise<T> {
  const method = options.method || (options.body !== undefined ? 'POST' : 'GET');
  const token = getToken();
  const mode = await detectMode();

  if (mode === 'server') {
    const url = API_BASE ? `${API_BASE}${path}` : path;
    const headers: Record<string, string> = { 'Content-Type': 'application/json' };
    if (token) headers.Authorization = `Bearer ${token}`;

    const send = () => fetch(url, {
      method,
      headers,
      body: options.body !== undefined ? JSON.stringify(options.body) : undefined,
    });

    let res: Response;
    try {
      res = await send();
    } catch {
      // One retry: the API host may be waking from sleep.
      try {
        await new Promise(r => setTimeout(r, 1500));
        res = await send();
      } catch {
        throw new ApiError(SERVER_UNREACHABLE, 0);
      }
    }

    const contentType = res.headers.get('content-type') || '';
    if (!contentType.includes('application/json')) {
      // A host that is still booting answers with its own HTML page.
      throw new ApiError(SERVER_UNREACHABLE, 503);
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
    // localStorage backend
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

// ── SSE / realtime ────────────────────────────────────────────────────────────
export function subscribeRealtime(handlers: {
  onSnapshot?: () => void;
  onNotification?: (payload: { userId: string; notification: any }) => void;
  onDown?: () => void;
}): () => void {
  if (_mode !== 'server') {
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

  // SSE endpoint — use API_BASE if set
  const sseUrl = API_BASE
    ? `${API_BASE}/events?token=${encodeURIComponent(token)}`
    : `/events?token=${encodeURIComponent(token)}`;

  let es: EventSource | null = null;
  let closed = false;
  let retryTimer: ReturnType<typeof setTimeout> | null = null;

  const connect = () => {
    if (closed) return;
    es = new EventSource(sseUrl);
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
