import { useCallback, useEffect, useRef, useState } from 'react';
import { Brain, Check, Clock3, RotateCcw, Sparkles } from 'lucide-react';
import { revisionApi } from '../api/revisionApi';
import { Badge } from '../components/ui/Badge';
import { Button } from '../components/ui/Button';
import { Card, CardTitle } from '../components/ui/Card';
import { EmptyState } from '../components/common/EmptyState';
import { ErrorState } from '../components/common/ErrorState';
import { LoadingScreen } from '../components/common/LoadingScreen';
import type { RevisionItem } from '../types/api';
import { apiErrorMessage, formatDate } from '../lib/utils';

const RATINGS = [
  { key: '1', label: 'Again', quality: 1, variant: 'danger' },
  { key: '2', label: 'Good', quality: 3, variant: 'secondary' },
  { key: '3', label: 'Easy', quality: 5, variant: undefined },
] as const;

function useRevisionQueue() {
  const [items, setItems] = useState<RevisionItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState('');
  const [reviewError, setReviewError] = useState('');
  const [pending, setPending] = useState<Record<string, number>>({});
  const [reviewed, setReviewed] = useState(0);
  const [attempt, setAttempt] = useState(0);
  // A ref blocks double submits before React has re-rendered.
  const inFlight = useRef(new Set<string>());

  useEffect(() => {
    let active = true;
    setLoading(true);
    setLoadError('');
    revisionApi
      .today()
      .then((data) => {
        // Most overdue first.
        if (active) setItems([...data].sort((a, b) => Date.parse(a.due_at) - Date.parse(b.due_at)));
      })
      .catch((err: unknown) => {
        if (active) setLoadError(apiErrorMessage(err, 'Could not load your revision queue.'));
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [attempt]);

  const review = useCallback(async (id: string, quality: number) => {
    if (inFlight.current.has(id)) return;
    inFlight.current.add(id);
    setPending((current) => ({ ...current, [id]: quality }));
    setReviewError('');
    try {
      await revisionApi.review(id, quality);
      setItems((current) => current.filter((item) => item.progress_id !== id));
      setReviewed((count) => count + 1);
    } catch (err) {
      setReviewError(apiErrorMessage(err, 'Could not schedule the next review.'));
    } finally {
      inFlight.current.delete(id);
      setPending((current) => {
        const next = { ...current };
        delete next[id];
        return next;
      });
    }
  }, []);

  const retry = useCallback(() => setAttempt((count) => count + 1), []);

  return { items, loading, loadError, reviewError, pending, reviewed, review, retry };
}

/** Keys 1, 2 and 3 rate the first card in the queue. */
function useRatingShortcuts(id: string | undefined, review: (id: string, quality: number) => Promise<void>) {
  useEffect(() => {
    if (!id) return;
    function onKeyDown(event: KeyboardEvent) {
      if (event.repeat || event.ctrlKey || event.metaKey || event.altKey) return;
      const target = event.target as HTMLElement | null;
      if (target?.closest('input, textarea, select, [contenteditable="true"]')) return;
      const rating = RATINGS.find((option) => option.key === event.key);
      if (rating && id) void review(id, rating.quality);
    }
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [id, review]);
}

interface RevisionCardProps {
  item: RevisionItem;
  isNext: boolean;
  pendingQuality: number | undefined;
  onReview: (id: string, quality: number) => Promise<void>;
}

function RevisionCard({ item, isNext, pendingQuality, onReview }: RevisionCardProps) {
  const busy = pendingQuality !== undefined;
  const days = item.interval_days || 0;

  return (
    <Card className={isNext ? 'border-amber/40' : undefined}>
      <div className="flex items-start justify-between gap-4">
        <div>
          <div className="mb-2 flex items-center gap-2">
            <Badge className="border-amber/20 bg-amber/10 text-amber">Due {formatDate(item.due_at)}</Badge>
            <span className="text-xs text-slate-600">Review {item.repetition + 1}</span>
          </div>
          <CardTitle>{item.problem.title}</CardTitle>
          <p className="mt-2 text-xs text-slate-500">
            {item.problem.topic_name} · previous interval {days} {days === 1 ? 'day' : 'days'}
          </p>
        </div>
        <div className="rounded-xl bg-amber/10 p-2.5 text-amber">
          <Brain size={18} aria-hidden="true" />
        </div>
      </div>
      <div className="mt-7 grid grid-cols-3 gap-2" role="group" aria-label={`Rate your recall of ${item.problem.title}`}>
        {RATINGS.map((rating) => (
          <Button
            key={rating.key}
            size="sm"
            variant={rating.variant}
            loading={pendingQuality === rating.quality}
            disabled={busy}
            onClick={() => void onReview(item.progress_id, rating.quality)}
          >
            {rating.quality === 5 && <Check size={14} aria-hidden="true" />}
            {rating.label}
            {isNext && <kbd className="ml-1 text-[10px] opacity-60">{rating.key}</kbd>}
          </Button>
        ))}
      </div>
    </Card>
  );
}

export function RevisionPage() {
  const { items, loading, loadError, reviewError, pending, reviewed, review, retry } = useRevisionQueue();
  useRatingShortcuts(items[0]?.progress_id, review);

  if (loading) return <LoadingScreen label="Checking what is due..." />;
  if (loadError) {
    return (
      <div className="space-y-4">
        <ErrorState message={loadError} />
        <Button size="sm" onClick={retry}>Try again</Button>
      </div>
    );
  }

  const total = reviewed + items.length;

  return (
    <div className="space-y-7">
      <div>
        <div className="mb-3 flex items-center gap-2 text-xs font-bold uppercase tracking-[.25em] text-amber">
          <RotateCcw size={14} aria-hidden="true" /> Memory loop
        </div>
        <h1 className="font-display text-4xl font-bold tracking-tight">Today’s revision queue.</h1>
        <p className="mt-3 max-w-2xl text-sm leading-7 text-slate-400">
          Rate the quality of your recall, not how familiar the title looks. AlgoForge uses that signal to schedule
          the next review.
        </p>
      </div>

      {total > 0 && (
        <div>
          <p className="mb-2 text-xs text-slate-500" aria-live="polite">
            {reviewed} of {total} reviewed
          </p>
          <progress className="h-1.5 w-full accent-amber-400" value={reviewed} max={total} aria-label="Review progress" />
        </div>
      )}

      {reviewError && (
        <p role="alert" className="rounded-xl border border-coral/20 bg-coral/10 p-3 text-sm text-coral">
          {reviewError}
        </p>
      )}

      {items.length === 0 ? (
        <EmptyState
          title={reviewed > 0 ? 'Queue cleared' : 'Nothing due right now'}
          description="That is a good sign. Solve another problem or come back tomorrow for the next memory check."
        />
      ) : (
        <div className="grid gap-4 lg:grid-cols-2">
          {items.map((item, index) => (
            <RevisionCard
              key={item.progress_id}
              item={item}
              isNext={index === 0}
              pendingQuality={pending[item.progress_id]}
              onReview={review}
            />
          ))}
        </div>
      )}

      <Card className="flex items-start gap-4 border-cyan/15 bg-cyan/[.04]">
        <Clock3 className="mt-1 text-cyan" size={18} aria-hidden="true" />
        <div>
          <div className="font-semibold">Why this works</div>
          <p className="mt-1 text-sm leading-6 text-slate-400">
            The SM-2 style scheduler gives successful recalls more spacing and brings difficult recalls back quickly.
            It is a practical memory aid, not a perfect model of forgetting.
          </p>
        </div>
        <Sparkles className="ml-auto shrink-0 text-cyan" size={17} aria-hidden="true" />
      </Card>
    </div>
  );
}
