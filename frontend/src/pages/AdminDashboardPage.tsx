import { memo, useCallback, useEffect, useRef, useState, type ComponentType } from 'react';
import { Database, FileText, LibraryBig, RefreshCw, ShieldCheck, Users } from 'lucide-react';
import { client } from '../api/client';
import { Button } from '../components/ui/Button';
import { Card, CardTitle } from '../components/ui/Card';
import { ErrorState } from '../components/common/ErrorState';
import { LoadingScreen } from '../components/common/LoadingScreen';

interface AdminStats {
  users: number;
  problems: number;
  topics: number;
  resources: number;
  active_sheets: number;
}

interface StatCardConfig {
  key: keyof Omit<AdminStats, 'active_sheets'>;
  label: string;
  icon: ComponentType<{ size?: number }>;
  color: string;
}

// Static config lives outside the component so it is not rebuilt on every render.
const STAT_CARDS: StatCardConfig[] = [
  { key: 'users', label: 'Learners', icon: Users, color: 'text-cyan bg-cyan/10' },
  { key: 'problems', label: 'Problems', icon: FileText, color: 'text-violet bg-violet/10' },
  { key: 'topics', label: 'Topics', icon: Database, color: 'text-mint bg-mint/10' },
  { key: 'resources', label: 'Resources', icon: LibraryBig, color: 'text-amber bg-amber/10' },
];

const REFRESH_MS = 60_000;
const numberFormat = new Intl.NumberFormat();

/* ------------------------------------------------------------------ */
/* Data hook: cancellable, silent background refresh, manual refetch    */
/* ------------------------------------------------------------------ */

function useAdminStats() {
  const [stats, setStats] = useState<AdminStats | null>(null);
  const [error, setError] = useState('');
  const [refreshing, setRefreshing] = useState(false);
  const [updatedAt, setUpdatedAt] = useState<Date | null>(null);
  const controllerRef = useRef<AbortController | null>(null);

  const load = useCallback(async () => {
    controllerRef.current?.abort();
    const controller = new AbortController();
    controllerRef.current = controller;
    setRefreshing(true);

    try {
      const response = await client.get<AdminStats>('/admin/stats', { signal: controller.signal });
      setStats(response.data);
      setUpdatedAt(new Date());
      setError('');
    } catch (err) {
      if (controller.signal.aborted) return;
      setError(err instanceof Error ? err.message : 'Could not load admin metrics.');
    } finally {
      if (!controller.signal.aborted) setRefreshing(false);
    }
  }, []);

  useEffect(() => {
    void load();
    // Poll quietly, but only while the tab is visible.
    const timer = window.setInterval(() => {
      if (document.visibilityState === 'visible') void load();
    }, REFRESH_MS);
    return () => {
      window.clearInterval(timer);
      controllerRef.current?.abort();
    };
  }, [load]);

  return { stats, error, refreshing, updatedAt, refresh: load };
}

/* ------------------------------------------------------------------ */
/* Components                                                           */
/* ------------------------------------------------------------------ */

const StatCard = memo(function StatCard({ label, value, icon: Icon, color }: { label: string; value: number; icon: StatCardConfig['icon']; color: string }) {
  return (
    <Card>
      <div className={`mb-5 flex h-10 w-10 items-center justify-center rounded-xl ${color}`}>
        <Icon size={18} />
      </div>
      <div className="font-display text-3xl font-bold tabular-nums">{numberFormat.format(value)}</div>
      <div className="mt-1 text-xs text-slate-500">{label}</div>
    </Card>
  );
});

/* ------------------------------------------------------------------ */
/* Page                                                                 */
/* ------------------------------------------------------------------ */

export function AdminDashboardPage() {
  const { stats, error, refreshing, updatedAt, refresh } = useAdminStats();

  // First load: nothing to show yet.
  if (!stats && !error) return <LoadingScreen label="Loading admin studio..." />;

  // Hard failure with no data at all: show the error and let the admin retry.
  if (!stats && error) {
    return (
      <div className="space-y-4">
        <ErrorState message={error} />
        <div className="flex justify-center">
          <Button size="sm" variant="secondary" onClick={() => void refresh()}>
            <RefreshCw size={15} />
            Try again
          </Button>
        </div>
      </div>
    );
  }

  const data = stats as AdminStats;

  return (
    <div className="space-y-7">
      <header className="flex flex-col justify-between gap-4 sm:flex-row sm:items-end">
        <div>
          <div className="mb-3 flex items-center gap-2 text-xs font-bold uppercase tracking-[.25em] text-cyan">
            <ShieldCheck size={14} /> Admin studio
          </div>
          <h1 className="font-display text-4xl font-bold tracking-tight">Keep the forge sharp.</h1>
          <p className="mt-3 text-sm text-slate-400">Catalog health and lightweight content operations for AlgoForge.</p>
        </div>

        <div className="flex items-center gap-3">
          {updatedAt && (
            <span className="text-xs text-slate-500" aria-live="polite">
              Updated {updatedAt.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
            </span>
          )}
          <Button size="sm" variant="secondary" onClick={() => void refresh()} disabled={refreshing}>
            <RefreshCw size={15} className={refreshing ? 'animate-spin' : ''} />
            Refresh
          </Button>
        </div>
      </header>

      {/* A failed background refresh keeps the last good numbers on screen. */}
      {error && (
        <div role="alert" className="rounded-xl border border-amber/30 bg-amber/10 px-4 py-3 text-sm text-amber">
          Couldn’t refresh the latest metrics ({error}). Showing the last loaded values.
        </div>
      )}

      <section aria-label="Catalog metrics" className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        {STAT_CARDS.map(({ key, label, icon, color }) => (
          <StatCard key={key} label={label} value={data[key] ?? 0} icon={icon} color={color} />
        ))}
      </section>

      <Card>
        <CardTitle>Content operations</CardTitle>
        <p className="mt-3 max-w-2xl text-sm leading-7 text-slate-400">
          The API exposes CRUD endpoints for topics, problems, and resources. This dashboard intentionally keeps the admin surface small and reviewable; use the API docs to manage individual records during development.
        </p>
        <div className="mt-5 rounded-xl border border-white/[.08] bg-white/[.03] p-4 text-sm text-slate-300">
          {numberFormat.format(data.active_sheets ?? 0)} active learning sheets currently reference the catalog.
        </div>
      </Card>
    </div>
  );
}
