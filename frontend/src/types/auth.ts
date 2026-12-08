import type { User } from './api';

export interface AuthTokens {
  readonly access_token: string;
  readonly refresh_token: string;
  readonly token_type: string;
}

export interface AuthResponse extends AuthTokens {
  readonly user: User;
}

export interface LoginRequest {
  email: string;
  password: string;
}

export type RefreshRequest = Pick<AuthTokens, 'refresh_token'>;

export type AuthState =
  | { status: 'loading' }
  | { status: 'anonymous' }
  | { status: 'authenticated'; user: User; tokens: AuthTokens };

const isObject = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null;

// Checks data from the network or storage before trusting it
export function isAuthTokens(value: unknown): value is AuthTokens {
  return (
    isObject(value) &&
    typeof value.access_token === 'string' &&
    typeof value.refresh_token === 'string' &&
    typeof value.token_type === 'string'
  );
}

export function toAuthHeader({ access_token }: AuthTokens) {
  return { Authorization: `Bearer ${access_token}` };
}
