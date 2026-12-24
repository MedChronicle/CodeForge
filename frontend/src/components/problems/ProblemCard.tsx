import { Bookmark, CheckCircle2, ExternalLink, Flame, PlayCircle, type LucideIcon } from 'lucide-react';
import { memo } from 'react';
import { Link } from 'react-router-dom';
import { DIFFICULTY_STYLES } from '../../lib/constants';
import { cn } from '../../lib/utils';
import type { Problem, ProgressStatus } from '../../types/api';
import { Badge } from '../ui/Badge';

const MAX_TAGS = 3;

// "todo" has no badge. Record makes TypeScript flag any new status left unhandled.
const STATUS_BADGES: Record<ProgressStatus, { label: string; icon: LucideIcon; className: string } | null> = {
  todo: null,
  solved: { label: 'Solved', icon: CheckCircle2, className: 'border-mint/20 bg-mint/10 text-mint' },
  in_progress: { label: 'In progress', icon: PlayCircle, className: 'border-cyan/20 bg-cyan/10 text-cyan' },
  revisit: { label: 'Revisit', icon: Flame, className: 'border-amber/20 bg-amber/10 text-amber' },
};

interface ProblemCardProps {
  problem: Problem;
  status?: ProgressStatus;
  bookmarked?: boolean;
  /** When omitted, the bookmark is shown only as a read-only indicator. */
  onToggleBookmark?: (id: Problem['id'], next: boolean) => void;
  className?: string;
}

export const ProblemCard = memo(function ProblemCard({
  problem,
  status = 'todo',
  bookmarked = false,
  onToggleBookmark,
  className,
}: ProblemCardProps) {
  const badge = STATUS_BADGES[status];
  const hiddenTags = problem.tags.slice(MAX_TAGS);
  const bookmarkIcon = (
    <Bookmark
      size={17}
      aria-hidden="true"
      className={cn('text-slate-600 transition group-hover:text-slate-400', bookmarked && 'fill-amber text-amber group-hover:text-amber')}
    />
  );

  return (
    <article
      className={cn(
        'group relative rounded-2xl border border-white/[.08] bg-white/[.03] p-4 transition',
        'hover:-translate-y-0.5 hover:border-violet/30 hover:bg-white/[.055]',
        'focus-within:border-violet/50 motion-reduce:transform-none motion-reduce:transition-none',
        className,
      )}
    >
      <div className="flex items-start justify-between gap-4">
        <div className="min-w-0">
          <div className="mb-2 flex flex-wrap items-center gap-2">
            <Badge className={DIFFICULTY_STYLES[problem.difficulty]}>{problem.difficulty}</Badge>
            <Badge>{problem.estimated_minutes} min</Badge>
            {badge && (
              <Badge className={badge.className}>
                <badge.icon size={11} className="mr-1" aria-hidden="true" />
                {badge.label}
              </Badge>
            )}
          </div>

          {/* The ::after overlay makes the whole card open the problem. */}
          <Link
            to={`/app/problem/${problem.id}`}
            title={problem.title}
            className="block truncate font-display font-semibold text-white after:absolute after:inset-0 after:rounded-2xl hover:text-cyan"
          >
            {problem.title}
          </Link>

          <ul className="mt-2 flex flex-wrap gap-1.5 text-[10px] text-slate-500">
            {problem.tags.slice(0, MAX_TAGS).map((tag) => (
              <li key={tag}>#{tag}</li>
            ))}
            {hiddenTags.length > 0 && (
              <li className="relative z-10" title={hiddenTags.join(', ')}>
                +{hiddenTags.length} more
              </li>
            )}
          </ul>
        </div>

        {onToggleBookmark ? (
          <button
            type="button"
            onClick={() => onToggleBookmark(problem.id, !bookmarked)}
            aria-pressed={bookmarked}
            aria-label={`Bookmark ${problem.title}`}
            className="relative z-10 -m-1.5 shrink-0 rounded-lg p-1.5 hover:bg-white/[.06] focus-visible:outline focus-visible:outline-2"
          >
            {bookmarkIcon}
          </button>
        ) : (
          <span className="shrink-0">
            {bookmarkIcon}
            {bookmarked && <span className="sr-only">Bookmarked</span>}
          </span>
        )}
      </div>

      <div className="mt-4 flex items-center justify-between gap-3 border-t border-white/[.06] pt-3 text-xs text-slate-500">
        <span className="truncate">{problem.topic_name ?? problem.topic_slug ?? 'Core patterns'}</span>
        {problem.external_url && (
          <a
            href={problem.external_url}
            target="_blank"
            rel="noopener noreferrer"
            aria-label={`Open source for ${problem.title} (new tab)`}
            className="relative z-10 inline-flex shrink-0 items-center gap-1 text-slate-400 hover:text-cyan"
          >
            Open source <ExternalLink size={12} aria-hidden="true" />
          </a>
        )}
      </div>
    </article>
  );
});
