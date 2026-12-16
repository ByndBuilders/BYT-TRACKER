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

export async function api<T = any>(path: string, options: { method?: string; body?: unknown } = {}): Promise<T> {
  const headers: Record<string, string> = { 'Content-Type': 'application/json' };
  const token = getToken();
  if (token) headers.Authorization = `Bearer ${token}`;
  let res: Response;
  try {
    res = await fetch(path, {
      method: options.method || (options.body ? 'POST' : 'GET'),
      headers,
      body: options.body !== undefined ? JSON.stringify(options.body) : undefined,
    });
  } catch {
    throw new ApiError('Cannot reach the realtime server. Is it running (npm run server)?', 0);
  }
  let data: any = {};
  try { data = await res.json(); } catch { /* empty body */ }
  if (!res.ok) {
    if (res.status === 401 && !path.startsWith('/api/auth')) {
      setToken(null);
      if (!window.location.pathname.startsWith('/login')) window.location.assign('/login');
    }
    throw new ApiError(data.error || `Request failed (${res.status})`, res.status);
  }
  return data as T;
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

/** Subscribe to realtime server events. Returns a closer. */
export function subscribeRealtime(handlers: {
  onSnapshot?: () => void;
  onNotification?: (payload: { userId: string; notification: any }) => void;
  onDown?: () => void;
}): () => void {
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
    es.addEventListener('hello', () => {/* connected */});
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
