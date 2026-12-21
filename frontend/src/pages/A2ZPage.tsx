import { memo, useCallback, useDeferredValue, useEffect, useMemo, useState } from 'react';
import { AnimatePresence, MotionConfig, motion } from 'framer-motion';
import { ArrowRight, ChevronDown, Flame, Map as MapIcon, Play, RotateCcw, Search, Trophy } from 'lucide-react';
import { Link, useSearchParams } from 'react-router-dom';
import { problemApi } from '../api/problemApi';
import { resourceApi } from '../api/resourceApi';
import { ProblemCard } from '../components/problems/ProblemCard';
import { Badge } from '../components/ui/Badge';
import { Button } from '../components/ui/Button';
import { Card } from '../components/ui/Card';
import { EmptyState } from '../components/common/EmptyState';
import { ErrorState } from '../components/common/ErrorState';
import { LoadingScreen } from '../components/common/LoadingScreen';
import { A2Z_MODULES } from '../lib/constants';
import { apiErrorMessage, percentage } from '../lib/utils';
import type { Problem, Progress, Topic } from '../types/api';

type Module = (typeof A2Z_MODULES)[number];

const PAGE_SIZE = 100;
const MAX_PAGES = 20; // safety cap so a bad API response can never loop forever
const SOLVED = 'solved';

/* ------------------------------------------------------------------ */
/* Data                                                                 */
/* ------------------------------------------------------------------ */

/** Fetches every page of problems instead of hard-coding two pages. */
async function fetchAllProblems(): Promise<Problem[]> {
  const all: Problem[] = [];
  for (let page = 1; page <= MAX_PAGES; page += 1) {
    const res = await problemApi.list({ page, page_size: PAGE_SIZE });
    all.push(...res.items);
    if (res.items.length < PAGE_SIZE) break;
  }
  return all;
}

function useRoadmapData() {
  const [topics, setTopics] = useState<Topic[]>([]);
  const [problems, setProblems] = useState<Problem[]>([]);
  const [progress, setProgress] = useState<Progress[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    setError('');

    Promise.all([resourceApi.topics(), fetchAllProblems(), problemApi.progress()])
      .then(([nextTopics, nextProblems, nextProgress]) => {
        if (cancelled) return;
        setTopics(nextTopics);
        setProblems(nextProblems);
        setProgress(nextProgress);
      })
      .catch((err) => !cancelled && setError(apiErrorMessage(err, 'Could not load the A2Z roadmap.')))
      .finally(() => !cancelled && setLoading(false));

    return () => {
      cancelled = true;
    };
  }, [attempt]);

  const retry = useCallback(() => setAttempt((n) => n + 1), []);
  return { topics, problems, progress, loading, error, retry };
}

/** Query, filter and open module live in the URL: shareable and refresh-safe. */
function useRoadmapUrlState() {
  const [params, setParams] = useSearchParams();
  const query = params.get('q') ?? '';
  const onlyIncomplete = params.get('incomplete') === '1';
  const open = params.get('open') ?? 'arrays';

  const patch = useCallback(
    (entries: Record<string, string | null>) =>
      setParams(
        (prev) => {
          const next = new URLSearchParams(prev);
          Object.entries(entries).forEach(([k, v]) => (v ? next.set(k, v) : next.delete(k)));
          return next;
        },
        { replace: true },
      ),
    [setParams],
  );

  return {
    query,
    onlyIncomplete,
    open,
    setQuery: (value: string) => patch({ q: value || null }),
    setOnlyIncomplete: (value: boolean) => patch({ incomplete: value ? '1' : null }),
    // `open=none` distinguishes "everything collapsed" from the default.
    setOpen: (slug: string) => patch({ open: slug || 'none' }),
  };
}

/* ------------------------------------------------------------------ */
/* Derived stats, computed once                                         */
/* ------------------------------------------------------------------ */

interface ModuleStats {
  module: Module;
  topic?: Topic;
  problems: Problem[];
  solved: number;
  completion: number;
  complete: boolean;
}

function useModuleStats(topics: Topic[], problems: Problem[], progress: Progress[]) {
  return useMemo(() => {
    const progressByProblem = new Map(progress.map((p) => [p.problem_id, p]));
    const topicBySlug = new Map(topics.map((t) => [t.slug, t]));
    const problemsBySlug = new Map<string, Problem[]>();
    for (const problem of problems) {
      const list = problemsBySlug.get(problem.topic_slug);
      if (list) list.push(problem);
      else problemsBySlug.set(problem.topic_slug, [problem]);
    }

    const stats: ModuleStats[] = A2Z_MODULES.map((module) => {
      const moduleProblems = problemsBySlug.get(module.slug) ?? [];
      const solved = moduleProblems.reduce((n, p) => n + (progressByProblem.get(p.id)?.status === SOLVED ? 1 : 0), 0);
      return {
        module,
        topic: topicBySlug.get(module.slug),
        problems: moduleProblems,
        solved,
        completion: moduleProblems.length ? solved / moduleProblems.length : 0,
        complete: moduleProblems.length > 0 && solved === moduleProblems.length,
      };
    });

    const totalSolved = stats.reduce((n, s) => n + s.solved, 0);
    return {
      stats,
      progressByProblem,
      totalSolved,
      completeModules: stats.filter((s) => s.complete).length,
      nextModule: stats.find((s) => s.problems.length > 0 && !s.complete),
    };
  }, [topics, problems, progress]);
}

/* ------------------------------------------------------------------ */
/* Components                                                           */
/* ------------------------------------------------------------------ */

const ModuleCard = memo(function ModuleCard({
  stat,
  progressByProblem,
  open,
  onToggle,
}: {
  stat: ModuleStats;
  progressByProblem: Map<Problem['id'], Progress>;
  open: boolean;
  onToggle: (slug: string) => void;
}) {
  const { module, topic, problems, solved, completion, complete } = stat;
  const panelId = `module-panel-${module.slug}`;

  return (
    <motion.section
      layout
      id={`module-${module.slug}`}
      className="overflow-hidden rounded-3xl border border-white/[.08] bg-white/[.025]"
      style={{ ['--module-accent' as string]: module.accent }}
    >
      <button
        type="button"
        onClick={() => onToggle(module.slug)}
        aria-expanded={open}
        aria-controls={panelId}
        className="group flex w-full items-center gap-4 p-5 text-left sm:p-6"
      >
        <div
          className="relative flex h-14 w-14 shrink-0 items-center justify-center rounded-2xl border border-white/10 bg-white/[.04] font-mono text-sm font-semibold"
          style={{ color: module.accent, boxShadow: `0 0 28px ${module.accent}24` }}
        >
          <span className="absolute -right-1 -top-1 h-2.5 w-2.5 rounded-full" style={{ background: module.accent, boxShadow: `0 0 12px ${module.accent}` }} />
          {module.stage}
        </div>

        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-2">
            <span className="text-[10px] font-bold uppercase tracking-[.2em] text-slate-500">{module.track}</span>
            {complete && (
              <Badge className="border-mint/20 bg-mint/10 text-mint">
                <Trophy size={11} className="mr-1" />
                Complete
              </Badge>
            )}
          </div>
          <div className="mt-1 flex items-center gap-2">
            <h2 className="font-display text-xl font-semibold">{topic?.name ?? module.slug}</h2>
            <span className="truncate text-xs text-slate-500">{module.tagline}</span>
          </div>
          <div className="mt-3 flex items-center gap-3">
            <div
              className="h-1.5 max-w-48 flex-1 overflow-hidden rounded-full bg-white/[.08]"
              role="progressbar"
              aria-valuenow={Math.round(completion * 100)}
              aria-valuemin={0}
              aria-valuemax={100}
              aria-label={`${module.slug} progress`}
            >
              <motion.div initial={false} animate={{ width: `${completion * 100}%` }} className="h-full rounded-full" style={{ background: module.accent }} />
            </div>
            <span className="font-mono text-[11px] text-slate-500">
              {solved}/{problems.length}
            </span>
          </div>
        </div>

        <motion.div animate={{ rotate: open ? 180 : 0 }} className="text-slate-500">
          <ChevronDown size={18} />
        </motion.div>
      </button>

      <AnimatePresence initial={false}>
        {open && (
          <motion.div
            id={panelId}
            initial={{ height: 0, opacity: 0 }}
            animate={{ height: 'auto', opacity: 1 }}
            exit={{ height: 0, opacity: 0 }}
            transition={{ duration: 0.25 }}
          >
            <div className="border-t border-white/[.07] p-5 sm:p-6">
              <div className="mb-5 flex flex-wrap items-center justify-between gap-3">
                <div className="text-sm text-slate-400">{topic?.description}</div>
                <Link to={`/app/sheet?view=catalog&topic=${module.slug}`} className="inline-flex items-center gap-1 text-xs font-semibold text-cyan hover:underline">
                  Open in catalog <ArrowRight size={13} />
                </Link>
              </div>

              {problems.length ? (
                <div className="grid gap-3 lg:grid-cols-2">
                  {problems.map((problem) => {
                    const item = progressByProblem.get(problem.id);
                    return <ProblemCard key={problem.id} problem={problem} status={item?.status} bookmarked={item?.bookmarked} />;
                  })}
                </div>
              ) : (
                <EmptyState title="Problems are loading into this module" description="Seed the catalog or refresh the API to populate this A2Z stage." />
              )}
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </motion.section>
  );
});

function StatTile({ value, suffix, label }: { value: string | number; suffix?: string; label: string }) {
  return (
    <div className="rounded-2xl border border-white/10 bg-black/10 p-4">
      <div className="font-display text-2xl font-bold">
        {value}
        {suffix && <span className="text-sm text-slate-500">{suffix}</span>}
      </div>
      <div className="mt-1 text-xs text-slate-500">{label}</div>
    </div>
  );
}

/* ------------------------------------------------------------------ */
/* Page                                                                 */
/* ------------------------------------------------------------------ */

export function A2ZPage() {
  const { topics, problems, progress, loading, error, retry } = useRoadmapData();
  const { query, onlyIncomplete, open, setQuery, setOnlyIncomplete, setOpen } = useRoadmapUrlState();
  const deferredQuery = useDeferredValue(query);

  const { stats, progressByProblem, totalSolved, completeModules, nextModule } = useModuleStats(topics, problems, progress);

  const visible = useMemo(() => {
    const needle = deferredQuery.trim().toLowerCase();
    return stats.filter(
      (s) =>
        (!onlyIncomplete || !s.complete) &&
        (!needle || `${s.topic?.name ?? s.module.slug} ${s.module.track} ${s.module.tagline}`.toLowerCase().includes(needle)),
    );
  }, [stats, onlyIncomplete, deferredQuery]);

  const toggle = useCallback((slug: string) => setOpen(open === slug ? '' : slug), [open, setOpen]);

  const continueLearning = useCallback(() => {
    if (!nextModule) return;
    setOpen(nextModule.module.slug);
    requestAnimationFrame(() =>
      document.getElementById(`module-${nextModule.module.slug}`)?.scrollIntoView({ behavior: 'smooth', block: 'start' }),
    );
  }, [nextModule, setOpen]);

  if (loading) return <LoadingScreen label="Mapping your A2Z roadmap..." />;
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
    // Respects the OS "reduce motion" setting for every animation below.
    <MotionConfig reducedMotion="user">
      <div className="space-y-7">
        <div className="relative overflow-hidden rounded-[2rem] border border-violet/20 bg-mesh p-7 shadow-neon sm:p-10">
          <div className="pointer-events-none absolute -right-16 -top-24 h-64 w-64 rounded-full bg-cyan/20 blur-3xl" />
          <div className="pointer-events-none absolute -bottom-24 left-1/3 h-64 w-64 rounded-full bg-violet/20 blur-3xl" />
          <div className="relative">
            <div className="mb-4 flex items-center gap-2 text-xs font-bold uppercase tracking-[.25em] text-cyan">
              <MapIcon size={15} /> AlgoForge A2Z roadmap
            </div>
            <h1 className="max-w-3xl font-display text-4xl font-bold tracking-tight sm:text-5xl">
              The structured path from first pattern to interview depth.
            </h1>
            <p className="mt-4 max-w-2xl text-sm leading-7 text-slate-300/75">
              A Striver-style, stage-by-stage route built from AlgoForge’s curated metadata catalog. It is inspired by the progression model, not an official copy or endorsement.
            </p>

            <div className="mt-8 grid gap-3 sm:grid-cols-3">
              <StatTile value={totalSolved} suffix={`/${problems.length}`} label="problems forged" />
              <StatTile value={completeModules} suffix={`/${A2Z_MODULES.length}`} label="modules complete" />
              <StatTile value={percentage(totalSolved / Math.max(1, problems.length))} label="roadmap momentum" />
            </div>

            {nextModule && (
              <Button className="mt-6" size="sm" onClick={continueLearning}>
                <Play size={15} />
                Continue: {nextModule.topic?.name ?? nextModule.module.slug}
              </Button>
            )}
          </div>
        </div>

        <Card className="flex flex-col gap-3 p-3 md:flex-row md:items-center">
          <label className="relative flex-1">
            <span className="sr-only">Search roadmap stages</span>
            <Search size={16} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-500" />
            <input
              type="search"
              value={query}
              onChange={(event) => setQuery(event.target.value)}
              placeholder="Find a stage: graphs, DP, heaps..."
              className="w-full rounded-xl border border-white/[.08] bg-black/10 py-3 pl-9 pr-3 text-sm outline-none focus:border-violet"
            />
          </label>
          <Button variant={onlyIncomplete ? 'primary' : 'secondary'} size="sm" aria-pressed={onlyIncomplete} onClick={() => setOnlyIncomplete(!onlyIncomplete)}>
            <Flame size={15} />
            {onlyIncomplete ? 'Incomplete only' : 'Show all'}
          </Button>
          <Button variant="ghost" size="sm" onClick={() => setOpen('')} disabled={open === 'none' || !open}>
            Collapse all
          </Button>
        </Card>

        <div className="space-y-4">
          {visible.map((stat) => (
            <ModuleCard key={stat.module.slug} stat={stat} progressByProblem={progressByProblem} open={open === stat.module.slug} onToggle={toggle} />
          ))}
        </div>

        {visible.length === 0 && <EmptyState title="No roadmap stages match" description="Try a broader search or switch back to all modules." />}
      </div>
    </MotionConfig>
  );
}
