import { forwardRef, type HTMLAttributes, type ReactNode } from 'react';
import { cn } from '../../lib/utils';

const sizes = { xs: 'h-1', sm: 'h-2', md: 'h-3', lg: 'h-5' } as const;

export interface ProgressBarProps extends Omit<HTMLAttributes<HTMLDivElement>, 'color'> {
  /** Progress from 0 to 1. Omit for an indeterminate (loading) bar. */
  value?: number;
  /** Secondary progress from 0 to 1, e.g. video buffering. */
  buffer?: number;
  /** Tailwind background class for the fill. */
  color?: string;
  size?: keyof typeof sizes;
  /** Visible title above the bar. */
  label?: ReactNode;
  showValue?: boolean;
  formatValue?: (percent: number) => string;
  striped?: boolean;
  /** Moves the stripes; only applies when `striped` is true. */
  animated?: boolean;
  /** Splits the bar into equal steps. */
  segments?: number;
  /** Changes the fill color once progress reaches `at` (0 to 1). */
  thresholds?: { at: number; color: string }[];
}

const clamp = (n: number) => (Number.isFinite(n) ? Math.max(0, Math.min(1, n)) : 0);

const styles = `
@keyframes pb-slide { from { transform: translateX(-100%); } to { transform: translateX(250%); } }
@keyframes pb-stripes { from { background-position: 1rem 0; } to { background-position: 0 0; } }
.pb-slide { animation: pb-slide 1.4s ease-in-out infinite; }
.pb-stripes { animation: pb-stripes 1s linear infinite; }
@media (prefers-reduced-motion: reduce) { .pb-slide, .pb-stripes { animation: none; } }
`;

const stripeStyle = {
  backgroundImage:
    'linear-gradient(45deg, rgba(255,255,255,.2) 25%, transparent 25%, transparent 50%, rgba(255,255,255,.2) 50%, rgba(255,255,255,.2) 75%, transparent 75%, transparent)',
  backgroundSize: '1rem 1rem',
};

export const ProgressBar = forwardRef<HTMLDivElement, ProgressBarProps>(function ProgressBar(
  {
    value,
    buffer,
    color = 'bg-violet',
    size = 'sm',
    label,
    showValue = false,
    formatValue = (p) => `${p}%`,
    striped = false,
    animated = false,
    segments,
    thresholds,
    className,
    ...props
  },
  ref,
) {
  const indeterminate = value === undefined;
  const progress = clamp(value ?? 0);
  const percent = Math.round(progress * 100);
  const text = formatValue(percent);

  // Highest threshold that has been reached wins.
  const fill =
    [...(thresholds ?? [])].sort((a, b) => b.at - a.at).find((t) => progress >= t.at)?.color ?? color;

  return (
    <div ref={ref} className={cn('w-full', className)} {...props}>
      {(indeterminate || animated) && <style>{styles}</style>}

      {(label || (showValue && !indeterminate)) && (
        <div className="mb-1.5 flex items-center justify-between gap-3 text-sm">
          <span>{label}</span>
          {showValue && !indeterminate && <span className="ml-auto tabular-nums opacity-70">{text}</span>}
        </div>
      )}

      <div
        role="progressbar"
        aria-label={typeof label === 'string' ? label : (props['aria-label'] ?? 'Progress')}
        aria-valuemin={0}
        aria-valuemax={100}
        aria-valuenow={indeterminate ? undefined : percent}
        aria-valuetext={indeterminate ? 'Loading' : text}
        className={cn('relative overflow-hidden rounded-full bg-white/[.08]', sizes[size])}
      >
        {buffer !== undefined && !indeterminate && (
          <div
            className="absolute inset-y-0 left-0 rounded-full bg-white/[.15] transition-[width] duration-700 motion-reduce:transition-none"
            style={{ width: `${clamp(buffer) * 100}%` }}
          />
        )}

        <div
          className={cn(
            'absolute inset-y-0 left-0 rounded-full',
            fill,
            indeterminate
              ? 'pb-slide w-2/5'
              : 'transition-[width,background-color] duration-700 ease-out motion-reduce:transition-none',
            striped && animated && !indeterminate && 'pb-stripes',
          )}
          style={{
            ...(indeterminate ? {} : { width: `${progress * 100}%` }),
            ...(striped ? stripeStyle : {}),
          }}
        />

        {segments !== undefined && segments > 1 && (
          <div className="absolute inset-0 flex" aria-hidden="true">
            {Array.from({ length: Math.floor(segments) }, (_, i) => (
              <span key={i} className="flex-1 border-r-2 border-black/40 last:border-r-0" />
            ))}
          </div>
        )}
      </div>
    </div>
  );
});
