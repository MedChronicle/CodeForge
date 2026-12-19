import {
  Component,
  Suspense,
  lazy,
  useEffect,
  useState,
  type ComponentType,
  type ErrorInfo,
  type LazyExoticComponent,
  type ReactNode,
} from 'react';
import { Navigate, Outlet, useLocation, useRoutes, type RouteObject } from 'react-router-dom';
import { ProtectedRoute } from './components/auth/ProtectedRoute';
import { AppShell } from './components/layout/AppShell';
import { LoadingScreen } from './components/common/LoadingScreen';
import { useAuthStore } from './store/authStore';
import { usePreferencesStore } from './store/preferencesStore';

/* ───────────── Lazy loading with retry + preload ───────────── */

type Preloadable<T extends ComponentType<any>> = LazyExoticComponent<T> & {
  preload: () => Promise<unknown>;
};

const wait = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

async function withRetry<T>(fn: () => Promise<T>, retries = 2, delay = 400): Promise<T> {
  try {
    return await fn();
  } catch (error) {
    if (retries <= 0) throw error; // e.g. stale chunk after a new deploy
    await wait(delay);
    return withRetry(fn, retries - 1, delay * 2);
  }
}

function lazyNamed<T extends ComponentType<any>, K extends string>(
  factory: () => Promise<Record<K, T>>,
  name: K,
): Preloadable<T> {
  const load = () => withRetry(factory).then((module) => ({ default: module[name] }));
  const Comp = lazy(load) as Preloadable<T>;
  Comp.preload = load;
  return Comp;
}

const LandingPage = lazyNamed(() => import('./pages/LandingPage'), 'LandingPage');
const LoginPage = lazyNamed(() => import('./pages/LoginPage'), 'LoginPage');
const RegisterPage = lazyNamed(() => import('./pages/RegisterPage'), 'RegisterPage');
const OnboardingPage = lazyNamed(() => import('./pages/OnboardingPage'), 'OnboardingPage');
const DashboardPage = lazyNamed(() => import('./pages/DashboardPage'), 'DashboardPage');
const SheetPage = lazyNamed(() => import('./pages/SheetPage'), 'SheetPage');
const A2ZPage = lazyNamed(() => import('./pages/A2ZPage'), 'A2ZPage');
const ProblemWorkspacePage = lazyNamed(() => import('./pages/ProblemWorkspacePage'), 'ProblemWorkspacePage');
const ResourcesPage = lazyNamed(() => import('./pages/ResourcesPage'), 'ResourcesPage');
const RevisionPage = lazyNamed(() => import('./pages/RevisionPage'), 'RevisionPage');
const AdminDashboardPage = lazyNamed(() => import('./pages/AdminDashboardPage'), 'AdminDashboardPage');

/* ───────────── Error boundary (resets on navigation) ───────────── */

type BoundaryProps = { children: ReactNode; resetKey: string };
type BoundaryState = { error: Error | null };

class Boundary extends Component<BoundaryProps, BoundaryState> {
  state: BoundaryState = { error: null };

  static getDerivedStateFromError(error: Error): BoundaryState {
    return { error };
  }

  componentDidUpdate(prev: BoundaryProps) {
    if (prev.resetKey !== this.props.resetKey && this.state.error) this.setState({ error: null });
  }

  componentDidCatch(error: Error, info: ErrorInfo) {
    console.error('Route crashed:', error, info.componentStack);
  }

  render() {
    if (!this.state.error) return this.props.children;
    return (
      <div role="alert" style={{ padding: 32 }}>
        <h2>Something went wrong loading this page.</h2>
        <p>{this.state.error.message}</p>
        <button onClick={() => window.location.reload()}>Reload</button>
      </div>
    );
  }
}

function RouteErrorBoundary({ children }: { children: ReactNode }) {
  const { pathname } = useLocation();
  return <Boundary resetKey={pathname}>{children}</Boundary>;
}

/* ───────────── Route guards ───────────── */

function PublicOnly({ redirectTo }: { redirectTo: string }) {
  const user = useAuthStore((state) => state.user);
  return user ? <Navigate to={redirectTo} replace /> : <Outlet />;
}

function OnboardingGate() {
  const profile = useAuthStore((state) => state.profile);
  return profile?.onboarding_complete ? <Navigate to="/app" replace /> : <OnboardingPage />;
}

function RequireOnboarding() {
  const profile = useAuthStore((state) => state.profile);
  const location = useLocation();
  if (!profile?.onboarding_complete) {
    return <Navigate to="/onboarding" replace state={{ from: location }} />;
  }
  return <Outlet />;
}

function RequireAdmin() {
  const isAdmin = useAuthStore((state) => Boolean(state.user?.is_admin));
  return isAdmin ? <Outlet /> : <Navigate to="/app" replace />;
}

/* ───────────── App shell layout (mounts once) ───────────── */

function ShellLayout() {
  useEffect(() => {
    // Warm likely next pages when the browser is idle.
    const preload = () => {
      void SheetPage.preload();
      void A2ZPage.preload();
      void ProblemWorkspacePage.preload();
    };
    if ('requestIdleCallback' in window) {
      const id = window.requestIdleCallback(preload);
      return () => window.cancelIdleCallback(id);
    }
    const id = window.setTimeout(preload, 1500);
    return () => window.clearTimeout(id);
  }, []);

  return (
    <AppShell>
      <RouteErrorBoundary>
        <Suspense fallback={<LoadingScreen />}>
          <Outlet />
        </Suspense>
      </RouteErrorBoundary>
    </AppShell>
  );
}

/* ───────────── Route table ───────────── */

const routes: RouteObject[] = [
  { path: '/', element: <LandingPage /> },
  {
    element: <PublicOnly redirectTo="/app" />,
    children: [{ path: '/login', element: <LoginPage /> }],
  },
  {
    element: <PublicOnly redirectTo="/onboarding" />,
    children: [{ path: '/register', element: <RegisterPage /> }],
  },
  {
    element: <ProtectedRoute />,
    children: [
      { path: '/onboarding', element: <OnboardingGate /> },
      {
        element: <RequireOnboarding />,
        children: [
          {
            path: '/app',
            element: <ShellLayout />,
            children: [
              { index: true, element: <DashboardPage /> },
              { path: 'sheet', element: <SheetPage /> },
              { path: 'a2z', element: <A2ZPage /> },
              { path: 'problem/:problemId', element: <ProblemWorkspacePage /> },
              { path: 'resources', element: <ResourcesPage /> },
              { path: 'revision', element: <RevisionPage /> },
              {
                element: <RequireAdmin />,
                children: [{ path: 'admin', element: <AdminDashboardPage /> }],
              },
            ],
          },
        ],
      },
    ],
  },
  { path: '*', element: <Navigate to="/" replace /> },
];

function AppRoutes() {
  const element = useRoutes(routes);
  return (
    <RouteErrorBoundary>
      <Suspense fallback={<LoadingScreen />}>{element}</Suspense>
    </RouteErrorBoundary>
  );
}

/* ───────────── Root ───────────── */

export default function App() {
  const hydrate = useAuthStore((state) => state.hydrate);
  const theme = usePreferencesStore((state) => state.theme) as string;
  const [ready, setReady] = useState(false);

  // Hydrate auth once; don't re-run when the theme changes.
  useEffect(() => {
    let cancelled = false;
    Promise.resolve(hydrate()).finally(() => {
      if (!cancelled) setReady(true);
    });
    return () => {
      cancelled = true;
    };
  }, [hydrate]);

  // Apply theme, with optional 'system' mode that follows the OS.
  useEffect(() => {
    const media = window.matchMedia('(prefers-color-scheme: dark)');
    const apply = () => {
      document.documentElement.dataset.theme =
        theme === 'system' ? (media.matches ? 'dark' : 'light') : theme;
    };
    apply();
    if (theme !== 'system') return;
    media.addEventListener('change', apply);
    return () => media.removeEventListener('change', apply);
  }, [theme]);

  // Avoid redirect flicker until we know who the user is.
  if (!ready) return <LoadingScreen />;
  return <AppRoutes />;
}
