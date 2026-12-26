import axios, { isAxiosError } from 'axios';
import { API_URL } from '../lib/constants';
import { readAccessToken } from '../lib/storage';

const DEFAULT_TIMEOUT_MS = 15_000; // individual requests can override this

// No fixed Content-Type: axios sets it from the body, so file uploads work too.
export const client = axios.create({
  baseURL: API_URL,
  timeout: DEFAULT_TIMEOUT_MS,
  headers: { Accept: 'application/json' },
});

type UnauthorizedHandler = () => void;
let onUnauthorized: UnauthorizedHandler | undefined;

/** Registers what to do when the session is rejected, e.g. log out and redirect. */
export function setUnauthorizedHandler(handler: UnauthorizedHandler): () => void {
  onUnauthorized = handler;
  return () => {
    if (onUnauthorized === handler) onUnauthorized = undefined;
  };
}

/** True if the request goes to the same origin as the API. */
function isApiRequest(url = ''): boolean {
  if (!/^([a-z][a-z\d+.-]*:)?\/\//i.test(url)) return true; // relative to baseURL
  const page = globalThis.location?.origin ?? 'http://localhost';
  try {
    return new URL(url, page).origin === new URL(API_URL || '/', page).origin;
  } catch {
    return false;
  }
}

client.interceptors.request.use((config) => {
  const token = readAccessToken();
  // Never send the token to another origin.
  if (token && isApiRequest(config.url)) {
    config.headers.Authorization = `Bearer ${token}`;
  }
  return config;
});

client.interceptors.response.use(undefined, (error: unknown) => {
  if (isAxiosError(error) && error.response?.status === 401) {
    const token = readAccessToken();
    // Ignore late failures from a token that has since been replaced.
    if (token && error.config?.headers.Authorization === `Bearer ${token}`) {
      onUnauthorized?.();
    }
  }
  return Promise.reject(error);
});
