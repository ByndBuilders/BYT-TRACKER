/**
 * API client that works in two modes:
 * 1. LOCAL mode  — no server detected (Netlify static deploy). All calls go to localStorage via localDb.ts.
 * 2. SERVER mode — realtime Node server on :8787 is reachable. Full realtime SSE sync.
 *
 * Mode is auto-detected on the first call and cached for the session.
 */
import { localApiCall } from './localDb';

const TOKEN_KEY = 'bynd_token';
const MODE_KEY  = 'bynd_mode'; // 'server' | 'local' | undefined (not yet probed)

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

/** Returns true if we know the realtime server is up. */
function isServerMode(): boolean {
  return sessionStorage.getItem(MODE_KEY) === 'server';
}

/** Probe the server exactly once per session. */
let probePromise: Promise<boolean> | null = null;
function probeServer(): Promise<boolean> {
  if (probePromise) return probePromise;
  probePromise = fetch('/api/bootstrap', {
    method: 'GET',
    signal: AbortSignal.timeout(2500),
    headers: getToken() ? { Authorization: `Bearer ${getToken()}` } : {},
  }).then(r => {
    // Even a 401 means the server is running
    const up = r.status !== 0;
    sessionStorage.setItem(MODE_KEY, up ? 'server' : 'local');
    return up;
  }).catch(() => {
    sessionStorage.setItem(MODE_KEY, 'local');
    return false;
  });
  return probePromise;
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

/** Unified API caller — routes to server or localStorage. */
export async function api<T = any>(path: string, options: { method?: string; body?: unknown } = {}): Promise<T> {
  const method = options.method || (options.body !== undefined ? 'POST' : 'GET');
  const token  = getToken();

  // Probe on first real call if mode not yet decided
  if (!sessionStorage.getItem(MODE_KEY)) await probeServer();

  if (isServerMode()) {
    // ── real server ────────────────────────────────────────────────────────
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
      // Server went away mid-session — fall back to local for this call
      sessionStorage.setItem(MODE_KEY, 'local');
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
    // ── localStorage (Netlify / offline) ──────────────────────────────────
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

/** Subscribe to realtime server events. No-op in local mode. Returns a closer. */
export function subscribeRealtime(handlers: {
  onSnapshot?: () => void;
  onNotification?: (payload: { userId: string; notification: any }) => void;
  onDown?: () => void;
}): () => void {
  if (!isServerMode()) {
    // In local mode, trigger a lightweight "snapshot" on window focus so the
    // UI stays fresh when multiple tabs are open.
    const onFocus = () => handlers.onSnapshot?.();
    window.addEventListener('focus', onFocus);
    window.addEventListener('storage', onFocus);
    return () => { window.removeEventListener('focus', onFocus); window.removeEventListener('storage', onFocus); };
  }

  const token = getToken();
  if (!token) return () => {};
  let es: EventSource | null = null;
  let closed = false;
  let retry: ReturnType<typeof setTimeout> | null = null;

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
        retry = setTimeout(connect, 3000);
      }
    };
  };
  connect();
  return () => {
    closed = true;
    if (retry) clearTimeout(retry);
    es?.close();
  };
}
