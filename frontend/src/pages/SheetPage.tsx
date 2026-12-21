import { memo, useCallback, useDeferredValue, useEffect, useMemo, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { CalendarDays, CheckCircle2, ListFilter, RotateCcw, Sparkles } from 'lucide-react';
import { problemApi } from '../api/problemApi';
import { resourceApi } from '../api/resourceApi';
import { sheetApi } from '../api/sheetApi';
import { ProblemFilters, type ProblemFilterState } from '../components/problems/ProblemFilters';
import { TopicSection } from '../components/problems/TopicSection';
import { Card } from '../components/ui/Card';
import { Button } from '../components/ui/Button';
import { ErrorState } from '../components/common/ErrorState';
import { LoadingScreen } from '../components/common/LoadingScreen';
import { EmptyState } from '../components/common/EmptyState';
import { useAuthStore } from '../store/authStore';
import type { LearningSheet, Problem, Progress, Topic } from '../types/api';

type View = 'sheet' | 'catalog';

// Adjust to match the status values your backend returns.
const DONE_STATUSES = new Set(['solved', 'completed', 'done']);
const DEFAULT_TOPIC = 'Core patterns';
const EMPTY_FILTERS: ProblemFilterState = { search: '', topic: '', difficulty: '', status: '' };

/* ------------------------------------------------------------------ */
/* Data hook: parallel loading, partial failure tolerance, cancellation */
/* ------------------------------------------------------------------ */

function useSheetData() {
  const [sheet, setSheet] = useState<LearningSheet | null>(null);
  const [problems, setProblems] = useState<Problem[]>([]);
  const [topics, setTopics] = useState<Topic[]>([]);
  const [progress, setProgress] = useState<Progress[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    setError('');

    (async () => {
      // The sheet is optional (user may not have onboarded); everything else is required.
      const [sheetRes, problemsRes, topicsRes, progressRes] = await Promise.allSettled([
        sheetApi.active(),
        problemApi.list({ page_size: 100 }),
        resourceApi.topics(),
        problemApi.progress(),
      ]);
      if (cancelled) return;

      const required = [problemsRes, topicsRes, progressRes].find((r) => r.status === 'rejected');
      if (required && required.status === 'rejected') {
        const reason = required.reason;
        setError(reason instanceof Error ? reason.message : 'Could not load the practice sheet.');
        return;
      }
      if (problemsRes.status === 'fulfilled') setProblems(problemsRes.value.items);
      if (topicsRes.status === 'fulfilled') setTopics(topicsRes.value);
      if (progressRes.status === 'fulfilled') setProgress(progressRes.value);
      setSheet(sheetRes.status === 'fulfilled' ? sheetRes.value : null);
    })()
      .catch((err) => !cancelled && setError(err instanceof Error ? err.message : 'Unexpected error.'))
      .finally(() => !cancelled && setLoading(false));

    return () => {
      cancelled = true;
    };
  }, [attempt]);

  const retry = useCallback(() => setAttempt((n) => n + 1), []);
  return { sheet, problems, topics, progress, loading, error, retry };
}

/* ------------------------------------------------------------------ */
/* Filters synced to the URL so views are shareable / survive refresh   */
/* ------------------------------------------------------------------ */

function useUrlState() {
  const [params, setParams] = useSearchParams();

  const view: View = params.get('view') === 'catalog' ? 'catalog' : 'sheet';
  const filters: ProblemFilterState = useMemo(
    () => ({
      search: params.get('q') ?? '',
      topic: params.get('topic') ?? '',
      difficulty: params.get('difficulty') ?? '',
      status: params.get('status') ?? '',
    }),
    [params],
  );

  const update = useCallback(
    (entries: Record<string, string>) => {
      setParams(
        (prev) => {
          const next = new URLSearchParams(prev);
          Object.entries(entries).forEach(([key, value]) => (value ? next.set(key, value) : next.delete(key)));
          return next;
        },
        { replace: true },
      );
    },
    [setParams],
  );

  const setView = useCallback((next: View) => update({ view: next === 'catalog' ? 'catalog' : '' }), [update]);
  const setFilters = useCallback(
    (next: ProblemFilterState) =>
      update({ q: next.search, topic: next.topic, difficulty: next.difficulty, status: next.status }),
    [update],
  );

  return { view, setView, filters, setFilters };
}

/* ------------------------------------------------------------------ */
/* Small presentational pieces                                          */
/* ------------------------------------------------------------------ */

const ProgressBar = memo(function ProgressBar({ done, total }: { done: number; total: number }) {
  const pct = total ? Math.round((done / total) * 100) : 0;
  return (
    <div className="w-full">
      <div className="mb-1.5 flex justify-between text-xs text-slate-400">
        <span>{done} / {total} reps done</span>
        <span>{pct}%</span>
      </div>
      <div
        className="h-2 overflow-hidden rounded-full bg-white/[.06]"
        role="progressbar"
        aria-valuenow={pct}
        aria-valuemin={0}
        aria-valuemax={100}
      >
        <div className="h-full rounded-full bg-gradient-to-r from-violet to-cyan transition-all duration-500" style={{ width: `${pct}%` }} />
      </div>
    </div>
  );
});

type Day = LearningSheet['days'][number];

const DayCard = memo(function DayCard({
  day,
  isToday,
  doneIds,
}: {
  day: Day;
  isToday: boolean;
  doneIds: Set<string | number>;
}) {
  const completed = day.items.filter((item) => doneIds.has(item.problem.id)).length;
  const allDone = day.items.length > 0 && completed === day.items.length;

  return (
    <Card className={`p-5 ${isToday ? 'ring-1 ring-cyan/40' : ''}`}>
      <div className="flex items-center justify-between gap-3">
        <div>
          <div className="flex items-center gap-2 text-xs font-bold uppercase tracking-[.18em] text-violet">
            Day {day.day_number} · {day.date}
            {isToday && <span className="rounded-full bg-cyan/15 px-2 py-0.5 text-[10px] text-cyan">Today</span>}
          </div>
          <h2 className="mt-2 flex items-center gap-2 font-display text-xl font-semibold">
            {day.focus_topic}
            {allDone && <CheckCircle2 size={18} className="text-emerald-400" aria-label="Day complete" />}
          </h2>
        </div>
        <div className="text-right text-xs text-slate-500">
          {completed}/{day.items.length} reps
          <br />
          <span className="text-slate-300">{day.estimated_minutes} min</span>
        </div>
      </div>

      <div className="mt-5 grid gap-3 lg:grid-cols-3">
        {day.items.map((item) => {
          const done = doneIds.has(item.problem.id);
          return (
            <div key={item.id} className="min-w-0">
              <div className="mb-2 text-[10px] uppercase tracking-[.15em] text-slate-600">Rep {item.position}</div>
              <Link
                to={`/app/problem/${item.problem.id}`}
                className={`block rounded-xl border p-3 text-sm font-semibold transition hover:border-violet/30 hover:text-cyan ${
                  done ? 'border-emerald-400/20 bg-emerald-400/[.04] text-slate-400' : 'border-white/[.07] bg-white/[.025]'
                }`}
              >
                <span className={done ? 'line-through decoration-slate-600' : ''}>{item.problem.title}</span>
                <div className="mt-2 text-xs font-normal text-slate-500">
                  {item.problem.difficulty} · {item.problem.estimated_minutes} min
                </div>
              </Link>
            </div>
          );
        })}
      </div>
    </Card>
  );
});

/* ------------------------------------------------------------------ */
/* Page                                                                 */
/* ------------------------------------------------------------------ */

export function SheetPage() {
  const profile = useAuthStore((state) => state.profile);
  const { sheet, problems, topics, progress, loading, error, retry } = useSheetData();
  const { view, setView, filters, setFilters } = useUrlState();

  // Keep typing snappy while filtering a large list.
  const deferredSearch = useDeferredValue(filters.search);

  // O(1) lookups instead of scanning `progress` per problem.
  const statusByProblem = useMemo(() => new Map(progress.map((p) => [p.problem_id, p.status])), [progress]);
  const doneIds = useMemo(
    () => new Set([...statusByProblem].filter(([, status]) => DONE_STATUSES.has(String(status))).map(([id]) => id)),
    [statusByProblem],
  );

  const filtered = useMemo(() => {
    const query = deferredSearch.trim().toLowerCase();
    return problems.filter(
      (problem) =>
        (!query || problem.title.toLowerCase().includes(query)) &&
        (!filters.topic || problem.topic_slug === filters.topic) &&
        (!filters.difficulty || problem.difficulty === filters.difficulty) &&
        (!filters.status || statusByProblem.get(problem.id) === filters.status),
    );
  }, [deferredSearch, filters.topic, filters.difficulty, filters.status, problems, statusByProblem]);

  const groups = useMemo(() => {
    const map = new Map<string, Problem[]>();
    for (const problem of filtered) {
      const key = problem.topic_name ?? DEFAULT_TOPIC;
      map.set(key, [...(map.get(key) ?? []), problem]);
    }
    return [...map.entries()];
  }, [filtered]);

  const sheetStats = useMemo(() => {
    if (!sheet) return { done: 0, total: 0, todayKey: '' };
    const ids = sheet.days.flatMap((day) => day.items.map((item) => item.problem.id));
    return {
      done: ids.filter((id) => doneIds.has(id)).length,
      total: ids.length,
      todayKey: new Date().toISOString().slice(0, 10),
    };
  }, [sheet, doneIds]);

  const hasActiveFilters = Object.values(filters).some(Boolean);

  if (loading) return <LoadingScreen label="Loading your forge plan..." />;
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

  return (
    <div className="space-y-7">
      <header className="flex flex-col justify-between gap-5 sm:flex-row sm:items-end">
        <div>
          <div className="mb-3 flex items-center gap-2 text-xs font-bold uppercase tracking-[.25em] text-cyan">
            <Sparkles size={14} /> Practice sheet
          </div>
          <h1 className="font-display text-4xl font-bold tracking-tight">{sheet?.title ?? 'Your adaptive catalog'}</h1>
          <p className="mt-3 max-w-2xl text-sm leading-7 text-slate-400">
            {sheet
              ? `${sheet.timeline_days} days · ${sheet.daily_minutes} minutes a day · generated around your ${profile?.goal ?? 'goal'}`
              : 'Complete onboarding to generate a plan, or explore the full catalog below.'}
          </p>
        </div>

        <div className="flex gap-2" role="group" aria-label="Switch view">
          <Button size="sm" variant={view === 'sheet' ? 'primary' : 'secondary'} aria-pressed={view === 'sheet'} onClick={() => setView('sheet')}>
            <CalendarDays size={15} />
            Day plan
          </Button>
          <Button size="sm" variant={view === 'catalog' ? 'primary' : 'secondary'} aria-pressed={view === 'catalog'} onClick={() => setView('catalog')}>
            <ListFilter size={15} />
            Catalog
          </Button>
        </div>
      </header>

      {sheet && view === 'sheet' && <ProgressBar done={sheetStats.done} total={sheetStats.total} />}

      <ProblemFilters value={filters} topics={topics} onChange={setFilters} />

      {hasActiveFilters && (
        <div className="flex items-center justify-between text-xs text-slate-500" aria-live="polite">
          <span>{filtered.length} of {problems.length} problems match</span>
          <button type="button" className="text-cyan hover:underline" onClick={() => setFilters(EMPTY_FILTERS)}>
            Clear filters
          </button>
        </div>
      )}

      {view === 'sheet' ? (
        sheet ? (
          <div className="space-y-4">
            {sheet.days.map((day) => (
              <DayCard key={day.id} day={day} isToday={String(day.date).startsWith(sheetStats.todayKey)} doneIds={doneIds} />
            ))}
          </div>
        ) : (
          <EmptyState title="No plan yet" description="Complete onboarding to generate your first day-wise sheet." />
        )
      ) : groups.length ? (
        <div className="space-y-4">
          {groups.map(([title, items]) => (
            <TopicSection key={title} title={title} problems={items} progress={progress} />
          ))}
        </div>
      ) : (
        <EmptyState title="No matching problems" description="Try widening your filters or searching for another pattern." />
      )}
    </div>
  );
}
