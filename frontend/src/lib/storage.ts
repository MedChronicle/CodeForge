export const ACCESS_TOKEN_KEY = 'algoforge.access';
export const REFRESH_TOKEN_KEY = 'algoforge.refresh';

type Listener = (accessToken: string | null) => void;

// Used only when localStorage is unavailable (SSR, blocked storage, quota exceeded).
const memory = new Map<string, string>();
const listeners = new Set<Listener>();

function read(key: string): string | null {
  const fallback = memory.get(key);
  if (fallback !== undefined) return fallback;
  try {
    return localStorage.getItem(key);
  } catch {
    return null;
  }
}

function remove(key: string): void {
  memory.delete(key);
  try {
    localStorage.removeItem(key);
  } catch {
    // Storage is unavailable, so there is nothing else to remove.
  }
}

function notify(): void {
  const token = readAccessToken();
  listeners.forEach((listener) => listener(token));
}

export function readAccessToken(): string | null {
  return read(ACCESS_TOKEN_KEY);
}

export function readRefreshToken(): string | null {
  return read(REFRESH_TOKEN_KEY);
}

export function saveTokens(access: string, refresh: string): void {
  if (!access || !refresh) throw new Error('Both access and refresh tokens are required.');

  memory.clear();
  try {
    // Access token last: other tabs react to it, so the refresh token must already be there.
    localStorage.setItem(REFRESH_TOKEN_KEY, refresh);
    localStorage.setItem(ACCESS_TOKEN_KEY, access);
  } catch {
    // Never leave a mismatched pair behind.
    remove(REFRESH_TOKEN_KEY);
    remove(ACCESS_TOKEN_KEY);
    memory.set(REFRESH_TOKEN_KEY, refresh);
    memory.set(ACCESS_TOKEN_KEY, access);
  }
  notify();
}

export function clearTokens(): void {
  remove(ACCESS_TOKEN_KEY);
  remove(REFRESH_TOKEN_KEY);
  notify();
}

/**
 * True if the JWT has expired, expires within `skewSeconds`, or cannot be read.
 * This does not verify the signature; the server must still do that.
 */
export function isTokenExpired(token: string | null = readAccessToken(), skewSeconds = 30): boolean {
  if (!token) return true;
  try {
    const payload = token.split('.')[1].replace(/-/g, '+').replace(/_/g, '/');
    const { exp } = JSON.parse(atob(payload)) as { exp?: unknown };
    return typeof exp !== 'number' || exp <= Date.now() / 1000 + skewSeconds;
  } catch {
    return true;
  }
}

/** Calls `listener` on login, refresh or logout, in this tab or another. Returns an unsubscribe function. */
export function subscribeToTokens(listener: Listener): () => void {
  listeners.add(listener);

  const onStorage = (event: StorageEvent) => {
    // `key` is null when another tab calls localStorage.clear().
    if (event.key === ACCESS_TOKEN_KEY || event.key === null) {
      memory.clear();
      listener(readAccessToken());
    }
  };
  if (typeof window !== 'undefined') window.addEventListener('storage', onStorage);

  return () => {
    listeners.delete(listener);
    if (typeof window !== 'undefined') window.removeEventListener('storage', onStorage);
  };
}
