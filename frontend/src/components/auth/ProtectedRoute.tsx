import type { ReactNode } from 'react';
import { Navigate, Outlet, useLocation } from 'react-router-dom';
import { LoadingScreen } from '../common/LoadingScreen';
import { useAuthStore } from '../../store/authStore';

export interface ProtectedRouteProps {
  /** Only allow users with is_admin. */
  requireAdmin?: boolean;
  loginPath?: string;
  /** Where signed-in users without admin access are sent. */
  fallbackPath?: string;
  /** Use as a wrapper instead of a layout route. */
  children?: ReactNode;
}

export function ProtectedRoute({
  requireAdmin = false,
  loginPath = '/login',
  fallbackPath = '/app',
  children,
}: ProtectedRouteProps) {
  // Separate selectors so unrelated auth changes don't re-render the route tree.
  const user = useAuthStore((state) => state.user);
  const isLoading = useAuthStore((state) => state.isLoading);
  const location = useLocation();

  // Block only while we don't know who this is. A background refresh for a
  // signed-in user won't unmount the page and lose what they were typing.
  if (isLoading && !user) {
    return <LoadingScreen fullScreen label="Checking your session..." onRetry={() => window.location.reload()} />;
  }

  if (!user) {
    // Keep the query and hash so login can return to the exact same place.
    const from = `${location.pathname}${location.search}${location.hash}`;
    return <Navigate to={loginPath} replace state={{ from }} />;
  }

  if (requireAdmin && !user.is_admin) {
    return <Navigate to={fallbackPath} replace />;
  }

  return children ? <>{children}</> : <Outlet />;
}
