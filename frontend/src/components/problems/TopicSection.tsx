import { ChevronDown } from 'lucide-react';
import { useEffect, useId, useMemo, useState } from 'react';
import type { Problem, Progress } from '../../types/api';
import { cn } from '../../lib/utils';
import { ProgressBar } from '../ui/ProgressBar';
import { ProblemCard } from './ProblemCard';

interface TopicSectionProps {
  title: string;
  problems: Problem[];
  progress: Progress[];
  defaultOpen?: boolean;
  onToggleBookmark?: (id: Problem['id'], next: boolean) => void;
}

/** Open/closed state that survives reloads. Falls back quietly if storage is blocked. */
function usePersistentOpen(key: string, fallback: boolean) {
  const [open, setOpen] = useState(() => {
    try {
      const saved = localStorage.getItem(key);
      return saved === null ? fallback : saved === 'true';
    } catch {
      return fallback;
    }
  });

  useEffect(() => {
    try {
      localStorage.setItem(key, String(open));
    } catch {
      // Storage is optional.
    }
  }, [key, open]);

  return [open, setOpen] as const;
}

export function TopicSection({ title, problems, progress, defaultOpen = true, onToggleBookmark }: TopicSectionProps) {
  const [open, setOpen] = usePersistentOpen(`topic-section:${title}`, defaultOpen);
  const id = useId();
  const headingId = `${id}-heading`;
  const panelId = `${id}-panel`;

  const progressMap = useMemo(() => new Map(progress.map((item) => [item.problem_id, item])), [progress]);

  const counts = useMemo(() => {
    const result = { solved: 0, in_progress: 0, revisit: 0 };
    for (const problem of problems) {
      const status = progressMap.get(problem.id)?.status;
      if (status && status !== 'todo') result[status] += 1;
    }
    return result;
  }, [problems, progressMap]);

  const total = problems.length;
  const ratio = total ? counts.solved / total : 0;
  const complete = total > 0 && counts.solved === total;

  return (
    <section
      aria-labelledby={headingId}
      className={cn('rounded-3xl border border-white/[.08] bg-white/[.02] p-4 sm:p-5', complete && 'border-mint/20')}
    >
      <h2 id={headingId}>
        <button
          type="button"
          onClick={() => setOpen((value) => !value)}
          aria-expanded={open}
          aria-controls={panelId}
          className="flex w-full items-center justify-between gap-4 rounded-xl text-left focus-visible:outline focus-visible:outline-2 focus-visible:outline-violet"
        >
          <span className="flex min-w-0 items-center gap-3">
            <ChevronDown
              size={18}
              aria-hidden="true"
              className={cn('shrink-0 text-violet transition-transform motion-reduce:transition-none', !open && '-rotate-90')}
            />
            <span className="min-w-0">
              <span className="block truncate font-display text-lg font-semibold">{title}</span>
              <span className="mt-1 block text-xs font-normal text-slate-500">
                {counts.solved} of {total} forged
                {counts.in_progress > 0 && ` · ${counts.in_progress} in progress`}
                {counts.revisit > 0 && ` · ${counts.revisit} to revisit`}
              </span>
            </span>
          </span>
          <span className="flex w-32 shrink-0 flex-col items-end gap-1">
            <span className="text-xs font-normal text-slate-400">{Math.round(ratio * 100)}%</span>
            <span className="block w-full">
              <ProgressBar value={ratio} />
            </span>
          </span>
        </button>
      </h2>

      <div id={panelId} hidden={!open}>
        {open &&
          (total === 0 ? (
            <p className="mt-5 text-sm text-slate-500">No problems to show.</p>
          ) : (
            <div className="mt-5 grid gap-3 lg:grid-cols-2">
              {problems.map((problem) => {
                const item = progressMap.get(problem.id);
                return (
                  <ProblemCard
                    key={problem.id}
                    problem={problem}
                    status={item?.status}
                    bookmarked={item?.bookmarked}
                    onToggleBookmark={onToggleBookmark}
                  />
                );
              })}
            </div>
          ))}
      </div>
    </section>
  );
}
