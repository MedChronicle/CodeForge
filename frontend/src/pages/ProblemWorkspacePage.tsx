import { memo, useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { ArrowLeft, BookOpen, CheckCircle2, ExternalLink, FileText, PlayCircle, RotateCcw, Save, Sparkles } from 'lucide-react';
import { useNavigate, useParams } from 'react-router-dom';
import { problemApi } from '../api/problemApi';
import { CodeEditor } from '../components/editor/CodeEditor';
import { LanguageSelector } from '../components/editor/LanguageSelector';
import { Badge } from '../components/ui/Badge';
import { Button } from '../components/ui/Button';
import { Card, CardTitle } from '../components/ui/Card';
import { ConfettiBurst } from '../components/common/ConfettiBurst';
import { ErrorState } from '../components/common/ErrorState';
import { LoadingScreen } from '../components/common/LoadingScreen';
import { DIFFICULTY_STYLES } from '../lib/constants';
import { apiErrorMessage } from '../lib/utils';
import type { Problem, Progress, ProgressStatus } from '../types/api';

const CONFETTI_MS = 1500;

const STATUS_OPTIONS: { value: ProgressStatus; label: string; icon: ReactNode; active: string }[] = [
  { value: 'todo', label: 'Todo', icon: <FileText size={15} />, active: 'border-slate-400/30 bg-white/[.08] text-white' },
  { value: 'in_progress', label: 'In progress', icon: <PlayCircle size={15} />, active: 'border-cyan/30 bg-cyan/10 text-cyan' },
  { value: 'solved', label: 'Solved', icon: <CheckCircle2 size={15} />, active: 'border-mint/30 bg-mint/10 text-mint' },
  { value: 'revisit', label: 'Revisit', icon: <RotateCcw size={15} />, active: 'border-amber/30 bg-amber/10 text-amber' },
];

/* ------------------------------------------------------------------ */
/* Data: load problem + existing progress, reset cleanly on id change   */
/* ------------------------------------------------------------------ */

function useProblem(problemId: string | undefined) {
  const [problem, setProblem] = useState<Problem | null>(null);
  const [existing, setExisting] = useState<Progress | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    if (!problemId) return;
    let cancelled = false;
    setLoading(true);
    setError('');
    setProblem(null);
    setExisting(null);

    Promise.all([problemApi.get(problemId), problemApi.progress()])
      .then(([nextProblem, progress]) => {
        if (cancelled) return;
        setProblem(nextProblem);
        setExisting(progress.find((item) => String(item.problem_id) === String(problemId)) ?? null);
      })
      .catch((err) => !cancelled && setError(apiErrorMessage(err, 'Could not open this problem.')))
      .finally(() => !cancelled && setLoading(false));

    return () => {
      cancelled = true;
    };
  }, [problemId, attempt]);

  return { problem, existing, loading, error, retry: useCallback(() => setAttempt((n) => n + 1), []) };
}

/** Seconds spent on this page while it is visible; added to the saved total on every save. */
function useSessionTimer(active: boolean) {
  const accumulated = useRef(0);
  const startedAt = useRef<number | null>(null);

  useEffect(() => {
    if (!active) return;
    const start = () => (startedAt.current ??= Date.now());
    const stop = () => {
      if (startedAt.current !== null) {
        accumulated.current += (Date.now() - startedAt.current) / 1000;
        startedAt.current = null;
      }
    };
    const onVisibility = () => (document.visibilityState === 'visible' ? start() : stop());
    onVisibility();
    document.addEventListener('visibilitychange', onVisibility);
    return () => {
      document.removeEventListener('visibilitychange', onVisibility);
      stop();
    };
  }, [active]);

  /** Returns whole seconds elapsed this session and resets the counter. */
  return useCallback(() => {
    const live = startedAt.current !== null ? (Date.now() - startedAt.current) / 1000 : 0;
    const total = Math.round(accumulated.current + live);
    accumulated.current = 0;
    if (startedAt.current !== null) startedAt.current = Date.now();
    return total;
  }, []);
}

/* ------------------------------------------------------------------ */
/* Pieces                                                               */
/* ------------------------------------------------------------------ */

const StatusPicker = memo(function StatusPicker({ value, disabled, onChange }: { value: ProgressStatus; disabled: boolean; onChange: (next: ProgressStatus) => void }) {
  return (
    <div role="radiogroup" aria-label="Problem status" className="mt-7 grid gap-2 sm:grid-cols-4">
      {STATUS_OPTIONS.map((option) => (
        <button
          key={option.value}
          type="button"
          role="radio"
          aria-checked={value === option.value}
          disabled={disabled}
          onClick={() => onChange(option.value)}
          className={`rounded-xl border px-3 py-3 text-xs font-semibold transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan/60 disabled:opacity-60 ${
            value === option.value ? option.active : 'border-white/[.08] text-slate-500 hover:border-white/20 hover:text-white'
          }`}
        >
          <span className="mx-auto mb-2 flex justify-center">{option.icon}</span>
          {option.label}
        </button>
      ))}
    </div>
  );
});

/* ------------------------------------------------------------------ */
/* Page                                                                 */
/* ------------------------------------------------------------------ */

export function ProblemWorkspacePage() {
  const { problemId } = useParams();
  const navigate = useNavigate();
  const { problem, existing, loading, error: loadError, retry } = useProblem(problemId);

  const [status, setStatus] = useState<ProgressStatus>('todo');
  const [notes, setNotes] = useState('');
  const [bookmarked, setBookmarked] = useState(false);
  const [saved, setSaved] = useState({ notes: '', bookmarked: false });
  const [saving, setSaving] = useState(false);
  const [celebrating, setCelebrating] = useState(false);
  const [error, setError] = useState('');
  const confettiTimer = useRef<number>();
  const takeSessionSeconds = useSessionTimer(Boolean(problem));

  // Hydrate editable state whenever a (new) problem finishes loading.
  useEffect(() => {
    if (!problem) return;
    const initial = { notes: existing?.notes ?? '', bookmarked: existing?.bookmarked ?? false };
    setStatus(existing?.status ?? 'todo');
    setNotes(initial.notes);
    setBookmarked(initial.bookmarked);
    setSaved(initial);
    setError('');
  }, [problem, existing]);

  useEffect(() => () => window.clearTimeout(confettiTimer.current), []);

  const languages = useMemo(() => {
    const keys = problem ? Object.keys(problem.starter_templates ?? {}) : [];
    return keys.length ? keys : ['python'];
  }, [problem]);

  const approach = useMemo(() => {
    const explanations = problem?.approach_explanations ?? {};
    return explanations.python ?? Object.values(explanations)[0] ?? 'No approach notes for this problem yet.';
  }, [problem]);

  const dirty = notes !== saved.notes || bookmarked !== saved.bookmarked;

  // Persist while preserving real counters instead of overwriting them with zeros.
  const save = useCallback(
    async (nextStatus: ProgressStatus = status, nextBookmarked: boolean = bookmarked) => {
      if (!problemId || saving) return;
      const previousStatus = status;
      setSaving(true);
      setError('');
      setStatus(nextStatus); // optimistic

      const becameSolved = nextStatus === 'solved' && previousStatus !== 'solved';
      try {
        await problemApi.updateProgress(problemId, {
          status: nextStatus,
          notes,
          bookmarked: nextBookmarked,
          attempts: (existing?.attempts ?? 0) + (becameSolved || (nextStatus === 'in_progress' && previousStatus === 'todo') ? 1 : 0),
          hints_used: existing?.hints_used ?? 0,
          total_time_seconds: (existing?.total_time_seconds ?? 0) + takeSessionSeconds(),
          score: nextStatus === 'solved' ? 1 : 0,
        });
        setSaved({ notes, bookmarked: nextBookmarked });
        if (becameSolved) {
          setCelebrating(true);
          window.clearTimeout(confettiTimer.current);
          confettiTimer.current = window.setTimeout(() => setCelebrating(false), CONFETTI_MS);
        }
      } catch (err) {
        setStatus(previousStatus); // roll back the optimistic update
        setError(apiErrorMessage(err, 'Could not save progress.'));
      } finally {
        setSaving(false);
      }
    },
    [problemId, saving, status, bookmarked, notes, existing, takeSessionSeconds],
  );

  const toggleBookmark = useCallback(() => {
    const next = !bookmarked;
    setBookmarked(next);
    void save(status, next); // bookmarks are a one-tap action, so persist immediately
  }, [bookmarked, save, status]);

  // Ctrl/Cmd+S saves; leaving with unsaved notes triggers the browser's confirm dialog.
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === 's') {
        event.preventDefault();
        void save();
      }
    };
    const onBeforeUnload = (event: BeforeUnloadEvent) => {
      if (dirty) event.preventDefault();
    };
    window.addEventListener('keydown', onKey);
    window.addEventListener('beforeunload', onBeforeUnload);
    return () => {
      window.removeEventListener('keydown', onKey);
      window.removeEventListener('beforeunload', onBeforeUnload);
    };
  }, [save, dirty]);

  const goBack = useCallback(() => {
    // Deep-linked with no history? Fall back to the sheet instead of leaving the app.
    if (window.history.state?.idx > 0) navigate(-1);
    else navigate('/app/sheet');
  }, [navigate]);

  if (loading) return <LoadingScreen label="Opening the workspace..." />;
  if (loadError || !problem) {
    return (
      <div className="space-y-4">
        <ErrorState message={loadError || 'Problem not found'} />
        <div className="flex justify-center gap-2">
          <Button size="sm" variant="ghost" onClick={goBack}>
            <ArrowLeft size={15} />
            Back
          </Button>
          {loadError && (
            <Button size="sm" variant="secondary" onClick={retry}>
              <RotateCcw size={15} />
              Try again
            </Button>
          )}
        </div>
      </div>
    );
  }

  const companies = problem.companies ?? [];
  const tags = problem.tags ?? [];
  const prerequisites = problem.prerequisites ?? [];

  return (
    <>
      <ConfettiBurst show={celebrating} />
      <div className="space-y-6">
        <button type="button" onClick={goBack} className="inline-flex items-center gap-2 text-sm text-slate-500 transition hover:text-white">
          <ArrowLeft size={15} />
          Back to sheet
        </button>

        {error && (
          <div role="alert" className="rounded-xl border border-coral/25 bg-coral/10 p-3 text-sm text-coral">
            {error}
          </div>
        )}

        <div className="grid gap-5 xl:grid-cols-[1.1fr_.9fr]">
          <div className="space-y-5">
            <Card>
              <div className="flex flex-wrap items-center gap-2">
                <Badge className={DIFFICULTY_STYLES[problem.difficulty]}>{problem.difficulty}</Badge>
                <Badge>{problem.estimated_minutes} min</Badge>
                {tags.map((tag) => (
                  <Badge key={tag}>#{tag}</Badge>
                ))}
              </div>
              <h1 className="mt-5 font-display text-3xl font-bold tracking-tight">{problem.title}</h1>
              <div className="mt-4 flex flex-wrap items-center gap-4 text-xs text-slate-500">
                <span>{problem.topic_name}</span>
                {companies.length > 0 && <span>Companies: {companies.join(', ')}</span>}
                {problem.external_url && (
                  <a href={problem.external_url} target="_blank" rel="noreferrer noopener" className="inline-flex items-center gap-1 text-cyan hover:underline">
                    Open original <ExternalLink size={12} />
                  </a>
                )}
              </div>
              <StatusPicker value={status} disabled={saving} onChange={(next) => void save(next)} />
            </Card>

            <Card>
              <div className="flex items-center justify-between">
                <div>
                  <CardTitle>Scratchpad</CardTitle>
                  <p className="mt-1 text-xs text-slate-500">Starter code is a blank canvas; execution is intentionally local-only.</p>
                </div>
                <LanguageSelector options={languages} />
              </div>
              <div className="mt-4">
                <CodeEditor templates={problem.starter_templates} />
              </div>
            </Card>
          </div>

          <div className="space-y-5">
            <Card>
              <div className="flex items-center justify-between">
                <div>
                  <CardTitle>Approach signal</CardTitle>
                  <p className="mt-1 text-xs text-slate-500">Read this before opening an editorial.</p>
                </div>
                <Sparkles size={18} className="text-violet" />
              </div>
              <p className="mt-5 text-sm leading-7 text-slate-300">{approach}</p>
            </Card>

            <Card>
              <div className="flex items-center justify-between">
                <CardTitle>Working notes</CardTitle>
                <button type="button" aria-pressed={bookmarked} onClick={toggleBookmark} disabled={saving} className={`text-xs ${bookmarked ? 'text-amber' : 'text-slate-500 hover:text-white'}`}>
                  {bookmarked ? 'Bookmarked' : 'Bookmark'}
                </button>
              </div>
              <textarea
                value={notes}
                onChange={(event) => setNotes(event.target.value)}
                aria-label="Working notes"
                placeholder="What invariant did you find? What would you forget tomorrow?"
                className="mt-4 min-h-44 w-full resize-y rounded-xl border border-white/[.08] bg-black/10 p-3 text-sm leading-6 text-slate-200 outline-none focus:border-violet"
              />
              <Button onClick={() => void save()} loading={saving} disabled={saving || !dirty} className="mt-3 w-full">
                <Save size={15} />
                {dirty ? 'Save progress' : 'All changes saved'}
              </Button>
              <p className="mt-2 text-center text-[11px] text-slate-600">Tip: press Ctrl/⌘ + S to save.</p>
            </Card>

            <Card>
              <div className="flex items-center gap-3">
                <BookOpen className="text-cyan" size={18} />
                <div>
                  <CardTitle className="text-base">Prerequisite pulse</CardTitle>
                  <p className="mt-1 text-xs text-slate-500">{prerequisites.length ? prerequisites.join(' · ') : 'No prerequisite topics listed.'}</p>
                </div>
              </div>
            </Card>
          </div>
        </div>
      </div>
    </>
  );
}
