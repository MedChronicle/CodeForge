import { Suspense, lazy, memo, useCallback, useEffect, useMemo, useState, type ReactNode } from 'react';
import { ArrowRight, Award, BrainCircuit, Flame, RotateCcw, Sparkles, Target, Trophy, Zap, type LucideIcon } from 'lucide-react';
import { Link } from 'react-router-dom';
import { progressApi } from '../api/progressApi';
import { sheetApi } from '../api/sheetApi';
import { Button } from '../components/ui/Button';
import { Card, CardTitle } from '../components/ui/Card';
import { ProgressBar } from '../components/ui/ProgressBar';
import { EmptyState } from '../components/common/EmptyState';
import { ErrorState } from '../components/common/ErrorState';
import { LoadingScreen } from '../components/common/LoadingScreen';
import { useAuthStore } from '../store/authStore';
import type { Analytics, LearningSheet, Recommendation } from '../types/api';
import { formatGoal, percentage } from '../lib/utils';

// Charts and the 3D scene are heavy: split them out of the main bundle.
const DifficultyChart = lazy(() => import('../components/analytics/DifficultyChart').then((m) => ({ default: m.DifficultyChart })));
const MasteryRadar = lazy(() => import('../components/analytics/MasteryRadar').then((m) => ({ default: m.MasteryRadar })));
const ProgressLineChart = lazy(() => import('../components/analytics/ProgressLineChart').then((m) => ({ default: m.ProgressLineChart })));
const StreakHeatmap = lazy(() => import('../components/analytics/StreakHeatmap').then((m) => ({ default: m.StreakHeatmap })));
const SkillConstellation = lazy(() => import('../components/three/SkillConstellation').then((m) => ({ default: m.SkillConstellation })));

/* ------------------------------------------------------------------ */
/* Helpers                                                              */
/* ------------------------------------------------------------------ */

/**
 * Today's date as YYYY-MM-DD in the user's LOCAL time zone.
 * (`toISOString()` is UTC, which gives the wrong day for users such as IST in the early morning.)
 */
function localDateKey(date = new Date()) {
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
}

function greeting(date = new Date()) {
  const hour = date.getHours();
  if (hour < 5) return 'Burning the midnight oil';
  if (hour < 12) return 'Good morning';
  if (hour < 18) return 'Good afternoon';
  return 'Good evening';
}

/* ------------------------------------------------------------------ */
/* Data hook                                                            */
/* ------------------------------------------------------------------ */

function useDashboardData() {
  const [analytics, setAnalytics] = useState<Analytics | null>(null);
  const [recommendations, setRecommendations] = useState<Recommendation[]>([]);
  const [sheet, setSheet] = useState<LearningSheet | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    setError('');

    (async () => {
      // Only analytics is essential. Recommendations and the sheet degrade gracefully.
      const [analyticsRes, recsRes, sheetRes] = await Promise.allSettled([
        progressApi.analytics(),
        progressApi.recommendations(),
        sheetApi.active(),
      ]);
      if (cancelled) return;

      if (analyticsRes.status === 'rejected') {
        const reason = analyticsRes.reason;
        setError(reason instanceof Error ? reason.message : 'Could not load your command center.');
        return;
      }
      setAnalytics(analyticsRes.value);
      setRecommendations(recsRes.status === 'fulfilled' ? recsRes.value : []);
      setSheet(sheetRes.status === 'fulfilled' ? sheetRes.value : null);
    })().finally(() => !cancelled && setLoading(false));

    return () => {
      cancelled = true;
    };
  }, [attempt]);

  const retry = useCallback(() => setAttempt((n) => n + 1), []);
  return { analytics, recommendations, sheet, loading, error, retry };
}

/* ------------------------------------------------------------------ */
/* Small components                                                     */
/* ------------------------------------------------------------------ */

const Stat = memo(function Stat({ icon: Icon, label, value, accent }: { icon: LucideIcon; label: string; value: string | number; accent: string }) {
  return (
    <div className="rounded-2xl border border-white/[.08] bg-white/[.03] p-4">
      <div className={`mb-5 flex h-9 w-9 items-center justify-center rounded-xl ${accent}`}>
        <Icon size={17} />
      </div>
      <div className="font-display text-2xl font-bold tabular-nums">{value}</div>
      <div className="mt-1 text-xs text-slate-500">{label}</div>
    </div>
  );
});

function ChartFallback({ height = 'h-48' }: { height?: string }) {
  return <div aria-hidden className={`${height} w-full animate-pulse rounded-2xl bg-white/[.03]`} />;
}

function Lazy({ children, height }: { children: ReactNode; height?: string }) {
  return <Suspense fallback={<ChartFallback height={height} />}>{children}</Suspense>;
}

const RecommendationRow = memo(function RecommendationRow({ item }: { item: Recommendation }) {
  return (
    <Link to={`/app/problem/${item.problem_id}`} className="flex items-center justify-between rounded-xl border border-white/[.07] bg-white/[.025] p-3 transition hover:border-cyan/30">
      <div className="min-w-0">
        <div className="truncate text-sm font-semibold">{item.title}</div>
        <div className="mt-1 text-xs text-slate-500">
          {item.topic} · {item.difficulty}
        </div>
      </div>
      <div className="ml-3 shrink-0 text-right">
        <div className="font-mono text-xs text-cyan">{percentage(item.score)}</div>
        <div className="mt-1 text-[10px] text-slate-600">fit score</div>
      </div>
    </Link>
  );
});

const TodaysFocus = memo(function TodaysFocus({ day, solvedTitles }: { day: LearningSheet['days'][number] | undefined; solvedTitles: Set<string> }) {
  const solvedToday = day ? day.items.filter((item) => solvedTitles.has(item.problem.title)).length : 0;
  const total = day?.items.length ?? 0;

  return (
    <Card>
      <div className="flex items-center justify-between">
        <div>
          <CardTitle>Today’s focus</CardTitle>
          <p className="mt-1 text-xs text-slate-500">A bounded session beats a heroic plan.</p>
        </div>
        <div className="rounded-xl bg-violet/10 p-2.5 text-violet">
          <BrainCircuit size={18} />
        </div>
      </div>

      {day ? (
        <div className="mt-6">
          <div className="flex items-end justify-between">
            <div>
              <div className="text-xs uppercase tracking-[.18em] text-slate-500">Day {day.day_number}</div>
              <div className="mt-2 font-display text-2xl font-semibold">{day.focus_topic}</div>
            </div>
            <div className="text-right text-xs text-slate-500">
              {day.estimated_minutes} min
              <br />
              <span className="text-slate-300">
                {solvedToday}/{total} problems
              </span>
            </div>
          </div>

          <ProgressBar value={solvedToday / Math.max(1, total)} className="mt-5" />

          <div className="mt-5 space-y-2">
            {day.items.slice(0, 3).map((item) => {
              const done = solvedTitles.has(item.problem.title);
              return (
                <Link
                  key={item.id}
                  to={`/app/problem/${item.problem.id}`}
                  className="flex items-center justify-between rounded-xl border border-white/[.07] bg-white/[.025] px-3 py-3 text-sm transition hover:border-violet/30"
                >
                  <span className={`truncate ${done ? 'text-slate-500 line-through' : ''}`}>{item.problem.title}</span>
                  <ArrowRight size={15} className="shrink-0 text-slate-600" />
                </Link>
              );
            })}
          </div>
        </div>
      ) : (
        <EmptyState title="No active sheet" description="Forge a plan from onboarding or the practice sheet page." />
      )}
    </Card>
  );
});

/* ------------------------------------------------------------------ */
/* Page                                                                 */
/* ------------------------------------------------------------------ */

export function DashboardPage() {
  const profile = useAuthStore((state) => state.profile);
  const { analytics, recommendations, sheet, loading, error, retry } = useDashboardData();

  const currentDay = useMemo(() => {
    if (!sheet) return undefined;
    const today = localDateKey();
    return sheet.days.find((day) => String(day.date).startsWith(today)) ?? sheet.days[0];
  }, [sheet]);

  // Set lookup instead of a nested .some() per item.
  const solvedTitles = useMemo(
    () => new Set((analytics?.recent_activity ?? []).filter((a) => a.status === 'solved').map((a) => a.title)),
    [analytics],
  );

  const stats = useMemo(
    () =>
      analytics
        ? [
            { icon: Target, label: 'Problems solved', value: `${analytics.solved_problems}/${analytics.total_problems}`, accent: 'bg-violet/15 text-violet' },
            { icon: Flame, label: 'Current streak', value: `${analytics.current_streak}d`, accent: 'bg-amber/15 text-amber' },
            { icon: Zap, label: 'Forge XP', value: analytics.xp.toLocaleString(), accent: 'bg-cyan/15 text-cyan' },
            { icon: Trophy, label: 'Level', value: analytics.level, accent: 'bg-mint/15 text-mint' },
          ]
        : [],
    [analytics],
  );

  if (loading) return <LoadingScreen />;
  if (error) {
    return (
      <div className="space-y-4">
        <ErrorState message={error} />
        <div className="flex justify-center">
          <Button size="sm" variant="secondary" onClick={retry}>
            <RotateCcw size={15} />
            Try again
          </Button>
        </div>
      </div>
    );
  }
  if (!analytics) {
    return <EmptyState title="Your signal is quiet" description="Complete onboarding and solve your first problem to start the adaptive loop." />;
  }

  const title = profile?.experience_level === 'advanced' ? 'edge-builder' : 'problem-solver';

  return (
    <div className="space-y-8">
      <header className="flex flex-col justify-between gap-5 sm:flex-row sm:items-end">
        <div>
          <div className="mb-3 flex items-center gap-2 text-xs font-bold uppercase tracking-[.25em] text-violet">
            <Sparkles size={14} /> Command center
          </div>
          <h1 className="font-display text-4xl font-bold tracking-tight">
            {greeting()}, {title}.
          </h1>
          <p className="mt-3 text-sm text-slate-400">Your {formatGoal(profile?.goal ?? 'placements')} path has a clear next move.</p>
        </div>
        <Link to="/app/sheet" className="inline-flex items-center gap-2 text-sm font-semibold text-cyan hover:underline">
          Open full sheet <ArrowRight size={15} />
        </Link>
      </header>

      <section aria-label="Key stats" className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        {stats.map((stat) => (
          <Stat key={stat.label} {...stat} />
        ))}
      </section>

      <div className="grid gap-5 xl:grid-cols-[1.4fr_.8fr]">
        <TodaysFocus day={currentDay} solvedTitles={solvedTitles} />
        <Card>
          <div className="flex items-center justify-between">
            <CardTitle>Skill constellation</CardTitle>
            <span className="text-xs text-slate-500">live signal</span>
          </div>
          <div className="mt-4">
            <Lazy height="h-64">
              <SkillConstellation topics={analytics.mastery_by_topic} />
            </Lazy>
          </div>
        </Card>
      </div>

      <div className="grid gap-5 xl:grid-cols-[1.3fr_.7fr]">
        <Card>
          <div className="flex items-center justify-between">
            <div>
              <CardTitle>Solved over time</CardTitle>
              <p className="mt-1 text-xs text-slate-500">Last fourteen days</p>
            </div>
            <Award className="text-cyan" size={19} />
          </div>
          <div className="mt-5">
            <Lazy height="h-56">
              <ProgressLineChart data={analytics.solved_over_time} />
            </Lazy>
          </div>
          <div className="mt-4">
            <Lazy height="h-24">
              <StreakHeatmap data={analytics.solved_over_time} />
            </Lazy>
          </div>
        </Card>

        <Card>
          <CardTitle>Difficulty mix</CardTitle>
          <div className="mt-2 text-xs text-slate-500">Keep stretching without skipping wins.</div>
          <Lazy height="h-48">
            <DifficultyChart data={analytics.difficulty_distribution} />
          </Lazy>
          <div className="grid grid-cols-3 gap-2 text-center text-xs">
            {analytics.difficulty_distribution.map((item) => (
              <div key={item.difficulty}>
                <div className="font-semibold tabular-nums">{item.count}</div>
                <div className="mt-1 text-slate-500">{item.difficulty}</div>
              </div>
            ))}
          </div>
        </Card>
      </div>

      <div className="grid gap-5 xl:grid-cols-[.9fr_1.1fr]">
        <Card>
          <div className="flex items-center justify-between">
            <CardTitle>Mastery radar</CardTitle>
            <span className="text-xs text-slate-500">topic confidence</span>
          </div>
          <Lazy height="h-64">
            <MasteryRadar data={analytics.mastery_by_topic} />
          </Lazy>
        </Card>

        <Card>
          <div className="flex items-center justify-between">
            <div>
              <CardTitle>Next best reps</CardTitle>
              <p className="mt-1 text-xs text-slate-500">Ranked by weakness, stretch, and review due-ness.</p>
            </div>
            <Link to="/app/sheet" className="text-xs font-semibold text-cyan hover:underline">
              View all
            </Link>
          </div>
          <div className="mt-5 space-y-2">
            {recommendations.length ? (
              recommendations.slice(0, 5).map((item) => <RecommendationRow key={item.problem_id} item={item} />)
            ) : (
              <EmptyState title="No recommendations yet" description="Solve a few problems and your next best reps will show up here." />
            )}
          </div>
        </Card>
      </div>
    </div>
  );
}
