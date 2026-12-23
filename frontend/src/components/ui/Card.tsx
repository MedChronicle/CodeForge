import {
  forwardRef,
  type HTMLAttributes,
  type KeyboardEvent,
  type PointerEvent,
  type ReactNode,
  type Ref,
} from 'react';
import { cn } from '../../lib/utils';

const variants = {
  glass: 'glass',
  outline: 'border border-white/10 bg-transparent',
  solid: 'bg-white/[.06]',
} as const;

const paddings = { none: 'p-0', sm: 'p-3', md: 'p-5', lg: 'p-8' } as const;

export interface CardProps extends HTMLAttributes<HTMLElement> {
  as?: 'div' | 'section' | 'article' | 'li';
  variant?: keyof typeof variants;
  padding?: keyof typeof paddings;
  /** Hover lift and focus ring. Turned on automatically when onClick is set. */
  interactive?: boolean;
  /** Soft glow that follows the pointer. */
  spotlight?: boolean;
  /** Shows a skeleton in place of the content. */
  loading?: boolean;
}

export const Card = forwardRef<HTMLElement, CardProps>(function Card(
  {
    as = 'div',
    variant = 'glass',
    padding = 'md',
    interactive,
    spotlight = false,
    loading = false,
    className,
    children,
    onClick,
    onKeyDown,
    onPointerMove,
    ...props
  },
  ref,
) {
  const Component = as as 'div';
  const clickable = Boolean(onClick) && !loading;
  const lifted = (interactive ?? clickable) && !loading;

  function handleKeyDown(e: KeyboardEvent<HTMLElement>) {
    onKeyDown?.(e);
    // Ignore keys coming from buttons or inputs inside the card.
    if (!clickable || e.defaultPrevented || e.target !== e.currentTarget) return;
    if (e.key === 'Enter' || e.key === ' ') {
      e.preventDefault();
      e.currentTarget.click();
    }
  }

  function handlePointerMove(e: PointerEvent<HTMLElement>) {
    onPointerMove?.(e);
    if (!spotlight) return;
    // CSS variables avoid a React re-render on every mouse move.
    const box = e.currentTarget.getBoundingClientRect();
    e.currentTarget.style.setProperty('--x', `${e.clientX - box.left}px`);
    e.currentTarget.style.setProperty('--y', `${e.clientY - box.top}px`);
  }

  return (
    <Component
      ref={ref as Ref<HTMLDivElement>}
      role={clickable && as !== 'li' ? 'button' : undefined}
      tabIndex={clickable ? 0 : undefined}
      aria-busy={loading || undefined}
      onClick={loading ? undefined : onClick}
      onKeyDown={handleKeyDown}
      onPointerMove={handlePointerMove}
      className={cn(
        'rounded-3xl',
        variants[variant],
        paddings[padding],
        spotlight && 'group relative isolate overflow-hidden',
        lifted &&
          'transition duration-300 hover:-translate-y-0.5 hover:shadow-xl focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-violet motion-reduce:transform-none motion-reduce:transition-none',
        clickable && 'cursor-pointer active:translate-y-0',
        className,
      )}
      {...props}
    >
      {spotlight && (
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 -z-10 opacity-0 transition-opacity duration-300 group-hover:opacity-100"
          style={{
            background:
              'radial-gradient(300px circle at var(--x, 50%) var(--y, 50%), rgba(255,255,255,.1), transparent 70%)',
          }}
        />
      )}
      {loading ? (
        <div className="animate-pulse space-y-3 motion-reduce:animate-none">
          <span className="sr-only">Loading</span>
          <div className="h-5 w-2/5 rounded bg-white/10" />
          <div className="h-3 w-full rounded bg-white/10" />
          <div className="h-3 w-4/5 rounded bg-white/10" />
        </div>
      ) : (
        children
      )}
    </Component>
  );
});

export function CardHeader({
  children,
  action,
  className,
  ...props
}: HTMLAttributes<HTMLDivElement> & { action?: ReactNode }) {
  return (
    <div className={cn('mb-4 flex items-start justify-between gap-4', className)} {...props}>
      <div className="min-w-0 space-y-1">{children}</div>
      {action && <div className="shrink-0">{action}</div>}
    </div>
  );
}

export function CardTitle({
  as: Heading = 'h2',
  className,
  ...props
}: HTMLAttributes<HTMLHeadingElement> & { as?: 'h1' | 'h2' | 'h3' | 'h4' }) {
  return <Heading className={cn('font-display text-lg font-semibold tracking-tight', className)} {...props} />;
}

export function CardDescription({ className, ...props }: HTMLAttributes<HTMLParagraphElement>) {
  return <p className={cn('text-sm opacity-70', className)} {...props} />;
}

export function CardContent({ className, ...props }: HTMLAttributes<HTMLDivElement>) {
  return <div className={cn('space-y-3', className)} {...props} />;
}

export function CardFooter({ className, ...props }: HTMLAttributes<HTMLDivElement>) {
  return <div className={cn('mt-5 flex items-center justify-end gap-3', className)} {...props} />;
}
