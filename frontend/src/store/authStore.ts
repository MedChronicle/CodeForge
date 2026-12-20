import { create } from 'zustand';
import { devtools } from 'zustand/middleware';
import { authApi } from '../api/authApi';
import {
  clearTokens,
  readAccessToken,
  readRefreshToken,
  saveTokens,
} from '../lib/storage';
import type { Profile, User } from '../types/api';

/* -------------------------------------------------------------------------- */
/* Types                                                                      */
/* -------------------------------------------------------------------------- */

export type AuthStatus = 'idle' | 'loading' | 'authenticated' | 'unauthenticated';

interface AuthState {
  status: AuthStatus;
  user: User | null;
  profile: Profile | null;
  accessToken: string | null;
  error: string | null;

  /** Kept for backwards compatibility with existing components. */
  isLoading: boolean;

  signIn: (email: string, password: string) => Promise<void>;
  signUp: (email: string, password: string, displayName: string) => Promise<void>;
  hydrate: () => Promise<void>;
  refreshProfile: () => Promise<void>;
  setProfile: (profile: Profile) => void;
  updateProfile: (patch: Partial<Profile>) => void;
  clearError: () => void;
  signOut: () => Promise<void>;
}

/* -------------------------------------------------------------------------- */
/* Helpers                                                                    */
/* -------------------------------------------------------------------------- */

const SESSION_EXPIRED_EVENT = 'auth:expired';
const STORAGE_PREFIX = 'algoforge.';

const EMPTY_SESSION = {
  user: null,
  profile: null,
  accessToken: null,
  status: 'unauthenticated' as AuthStatus,
  isLoading: false,
};

function getErrorMessage(error: unknown, fallback: string): string {
  if (error instanceof Error && error.message) return error.message;
  if (typeof error === 'object' && error !== null) {
    const e = error as { response?: { data?: { message?: string; detail?: string } }; message?: string };
    return e.response?.data?.message ?? e.response?.data?.detail ?? e.message ?? fallback;
  }
  return fallback;
}

/** Shared in-flight promise so concurrent hydrate() calls only hit the API once. */
let hydratePromise: Promise<void> | null = null;

/** Incremented on every auth transition so stale async results are discarded. */
let sessionVersion = 0;

/* -------------------------------------------------------------------------- */
/* Store                                                                      */
/* -------------------------------------------------------------------------- */

export const useAuthStore = create<AuthState>()(
  devtools(
    (set, get) => {
      /** Runs an auth request, stores tokens, loads the profile, commits the session. */
      const establishSession = async (
        request: () => Promise<{ access_token: string; refresh_token: string; user: User }>,
        fallbackError: string,
        actionName: string,
      ) => {
        const version = ++sessionVersion;
        set({ status: 'loading', isLoading: true, error: null }, false, `${actionName}/pending`);

        try {
          const response = await request();
          saveTokens(response.access_token, response.refresh_token);
          const profile = await authApi.profile();

          // A sign-out (or newer sign-in) happened while we were waiting.
          if (version !== sessionVersion) return;

          set(
            {
              user: response.user,
              profile,
              accessToken: response.access_token,
              status: 'authenticated',
              isLoading: false,
              error: null,
            },
            false,
            `${actionName}/fulfilled`,
          );
        } catch (error) {
          if (version === sessionVersion) {
            clearTokens();
            set(
              { ...EMPTY_SESSION, error: getErrorMessage(error, fallbackError) },
              false,
              `${actionName}/rejected`,
            );
          }
          throw error; // let forms show their own UI as well
        }
      };

      return {
        status: 'idle',
        user: null,
        profile: null,
        accessToken: readAccessToken(),
        error: null,
        isLoading: true,

        signIn: (email, password) =>
          establishSession(
            () => authApi.login({ email, password }),
            'Unable to sign in. Check your credentials and try again.',
            'auth/signIn',
          ),

        signUp: (email, password, displayName) =>
          establishSession(
            () => authApi.register({ email, password, display_name: displayName }),
            'Unable to create your account. Please try again.',
            'auth/signUp',
          ),

        hydrate: () => {
          if (hydratePromise) return hydratePromise;

          hydratePromise = (async () => {
            if (!readAccessToken()) {
              set({ ...EMPTY_SESSION }, false, 'auth/hydrate/anonymous');
              return;
            }

            const version = sessionVersion;
            set({ status: 'loading', isLoading: true }, false, 'auth/hydrate/pending');

            try {
              const [user, profile] = await Promise.all([authApi.me(), authApi.profile()]);
              if (version !== sessionVersion) return;

              set(
                {
                  user,
                  profile,
                  // Re-read: the API client may have silently refreshed the token.
                  accessToken: readAccessToken(),
                  status: 'authenticated',
                  isLoading: false,
                  error: null,
                },
                false,
                'auth/hydrate/fulfilled',
              );
            } catch {
              if (version !== sessionVersion) return;
              clearTokens();
              set({ ...EMPTY_SESSION }, false, 'auth/hydrate/rejected');
            }
          })().finally(() => {
            hydratePromise = null;
          });

          return hydratePromise;
        },

        refreshProfile: async () => {
          if (get().status !== 'authenticated') return;
          try {
            const profile = await authApi.profile();
            set({ profile }, false, 'auth/refreshProfile');
          } catch (error) {
            set({ error: getErrorMessage(error, 'Could not refresh your profile.') }, false, 'auth/refreshProfile/rejected');
          }
        },

        setProfile: (profile) => set({ profile }, false, 'auth/setProfile'),

        updateProfile: (patch) =>
          set(
            (state) => (state.profile ? { profile: { ...state.profile, ...patch } } : state),
            false,
            'auth/updateProfile',
          ),

        clearError: () => set({ error: null }, false, 'auth/clearError'),

        signOut: async () => {
          const refresh = readRefreshToken();

          // Clear locally first so the UI responds instantly and pending requests are ignored.
          sessionVersion++;
          clearTokens();
          set({ ...EMPTY_SESSION, error: null }, false, 'auth/signOut');

          if (refresh) {
            try {
              await authApi.logout(refresh);
            } catch {
              // Local session is already cleared; server revocation is best-effort.
            }
          }
        },
      };
    },
    { name: 'auth-store', enabled: import.meta.env.DEV },
  ),
);

/* -------------------------------------------------------------------------- */
/* Selectors (use these to avoid unnecessary re-renders)                      */
/* -------------------------------------------------------------------------- */

export const selectUser = (s: AuthState) => s.user;
export const selectProfile = (s: AuthState) => s.profile;
export const selectStatus = (s: AuthState) => s.status;
export const selectIsAuthenticated = (s: AuthState) => s.status === 'authenticated';
export const selectAuthError = (s: AuthState) => s.error;

/* -------------------------------------------------------------------------- */
/* Session side-effects (cross-tab sync + forced expiry)                      */
/* -------------------------------------------------------------------------- */

if (typeof window !== 'undefined') {
  // 1. Another tab signed in/out or rotated tokens.
  window.addEventListener('storage', (event) => {
    if (event.key && !event.key.startsWith(STORAGE_PREFIX)) return;

    const { status, hydrate } = useAuthStore.getState();
    const hasToken = Boolean(readAccessToken());

    if (!hasToken && status === 'authenticated') {
      sessionVersion++;
      useAuthStore.setState({ ...EMPTY_SESSION }, false, 'auth/crossTab/signOut');
    } else if (hasToken && status !== 'authenticated') {
      void hydrate();
    }
  });

  // 2. The API client can dispatch this when a token refresh fails:
  //    window.dispatchEvent(new Event('auth:expired'))
  window.addEventListener(SESSION_EXPIRED_EVENT, () => {
    sessionVersion++;
    clearTokens();
    useAuthStore.setState(
      { ...EMPTY_SESSION, error: 'Your session has expired. Please sign in again.' },
      false,
      'auth/expired',
    );
  });
}
