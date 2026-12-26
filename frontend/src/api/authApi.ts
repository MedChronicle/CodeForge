import { client } from './client';
import { readWithRetry, toApiError, type RequestOptions } from './http';
import type { AuthResponse } from '../types/auth';
import type { Profile, User } from '../types/api';
import type { OnboardingDraft } from '../types/onboarding';

export interface LoginPayload {
  email: string;
  password: string;
}

export interface RegisterPayload extends LoginPayload {
  display_name: string;
}

async function post<T>(url: string, body: unknown, fallback: string): Promise<T> {
  try {
    return (await client.post<T>(url, body)).data;
  } catch (error) {
    throw toApiError(error, fallback);
  }
}

// Refreshes still running, so simultaneous callers share one request.
const pendingRefreshes = new Map<string, Promise<AuthResponse>>();

export const authApi = {
  register(payload: RegisterPayload): Promise<AuthResponse> {
    const body = {
      ...payload,
      email: payload.email.trim(),
      display_name: payload.display_name.trim(),
    };
    return post('/auth/register', body, 'Could not create your account.');
  },

  login(payload: LoginPayload): Promise<AuthResponse> {
    // The password is sent exactly as typed.
    const body = { ...payload, email: payload.email.trim() };
    return post('/auth/login', body, 'Could not sign you in.');
  },

  /** Calls made with the same token while one is running share its result. */
  refresh(refresh_token: string): Promise<AuthResponse> {
    let request = pendingRefreshes.get(refresh_token);
    if (!request) {
      request = post<AuthResponse>(
        '/auth/refresh',
        { refresh_token },
        'Your session could not be renewed.',
      ).finally(() => pendingRefreshes.delete(refresh_token));
      pendingRefreshes.set(refresh_token, request);
    }
    return request;
  },

  // `any` matches the original untyped response.
  logout(refresh_token: string): Promise<any> {
    return post('/auth/logout', { refresh_token }, 'Could not sign you out on the server.');
  },

  me({ signal }: RequestOptions = {}): Promise<User> {
    return readWithRetry(
      (config) => client.get<User>('/auth/me', config),
      'Could not load your account.',
      signal,
    );
  },

  profile({ signal }: RequestOptions = {}): Promise<Profile> {
    return readWithRetry(
      (config) => client.get<Profile>('/users/me/profile', config),
      'Could not load your profile.',
      signal,
    );
  },

  onboard(payload: OnboardingDraft): Promise<Profile> {
    return post('/users/me/onboarding', payload, 'Could not save your onboarding details.');
  },
};
