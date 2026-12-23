import { forwardRef, type HTMLAttributes, type ReactNode } from 'react';
import { cn } from '../../lib/utils';

const variants = {
  neutral: 'border-white/10 bg-white/[.05] text-slate-300',
  violet: 'border-violet/30 bg-violet/15 text-white',
  cyan: 'border-cyan/25 bg-cyan/10 text-cyan',
  success: 'border-emerald-400/25 bg-emerald-400/10 text-emerald-300',
  warning: 'border-amber-400/25 bg-amber-400/10 text-amber-300',
  danger: 'border-coral/25 bg-coral/10 text-coral',
} as const;

const sizes = {
  sm: 'gap-1 px-2 py-0.5 text-[10px]',
  md: 'gap-1.5 px-2.5 py-1 text-[11px]',
  lg: 'gap-1.5 px-3 py-1.5 text-xs',
} as const;

export interface BadgeProps extends HTMLAttributes<HTMLSpanElement> {
  children: ReactNode;
  variant?: keyof typeof variants;
  size?: keyof typeof sizes;
  icon?: ReactNode;
  /** Status dot in the text color. */
  dot?: boolean;
  /** Animates the dot, e.g. for "Live". */
  pulse?: boolean;
  /** Adds a remove button. */
  onRemove?: () => void;
  /** Accessible name for the remove button. */
  removeLabel?: string;
}

export const Badge = forwardRef<HTMLSpanElement, BadgeProps>(function Badge(
  {
    children,
    variant = 'neutral',
    size = 'md',
    icon,
    dot = false,
    pulse = false,
    onRemove,
    removeLabel = 'Remove',
    className,
    ...props
  },
  ref,
) {
  return (
    <span
      ref={ref}
      className={cn(
        'inline-flex max-w-full items-center whitespace-nowrap rounded-full border font-semibold',
        variants[variant],
        sizes[size],
        className,
      )}
      {...props}
    >
      {(dot || pulse) && (
        <span aria-hidden="true" className="relative flex h-1.5 w-1.5 shrink-0">
          {pulse && (
            <span className="absolute inset-0 animate-ping rounded-full bg-current opacity-75 motion-reduce:hidden" />
          )}
          <span className="relative h-1.5 w-1.5 rounded-full bg-current" />
        </span>
      )}
      {icon && (
        <span aria-hidden="true" className="shrink-0">
          {icon}
        </span>
      )}
      <span className="truncate">{children}</span>
      {onRemove && (
        <button
          type="button"
          aria-label={removeLabel}
          onClick={(e) => {
            e.stopPropagation(); // don't trigger a clickable parent
            onRemove();
          }}
          className="-mr-1 shrink-0 rounded-full px-1 leading-none opacity-60 transition hover:bg-white/10 hover:opacity-100 focus:outline-none focus-visible:ring-2 focus-visible:ring-cyan/70"
        >
          ×
        </button>
      )}
    </span>
  );
});
