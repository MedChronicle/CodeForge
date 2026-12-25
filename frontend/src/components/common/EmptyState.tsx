import { useId, type ReactNode } from 'react';
import { Link } from 'react-router-dom';
import { Sparkles, type LucideIcon } from 'lucide-react';
import { Card } from '../ui/Card';

/** An action either navigates (to) or runs a function (onClick). */
export type EmptyStateAction = { label: string } & (
  | { to: string; onClick?: never }
  | { onClick: () => void; to?: never }
);

export interface EmptyStateProps {
  title: string;
  description: string;
  icon?: LucideIcon;
  action?: EmptyStateAction;
  secondaryAction?: EmptyStateAction;
  /** Smaller version for side panels and widgets. */
  compact?: boolean;
  /** Extra content such as filter chips or tips. */
  children?: ReactNode;
}

const base =
  'rounded-xl px-4 py-2 text-sm font-semibold transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan';
const styles = {
  primary: `${base} bg-violet text-white hover:brightness-110`,
  secondary: `${base} border border-white/10 text-slate-300 hover:bg-white/[.06]`,
};

function Action({ action, variant }: { action: EmptyStateAction; variant: keyof typeof styles }) {
  return action.to !== undefined ? (
    <Link to={action.to} className={styles[variant]}>
      {action.label}
    </Link>
  ) : (
    <button type="button" onClick={action.onClick} className={styles[variant]}>
      {action.label}
    </button>
  );
}

export function EmptyState({
  title,
  description,
  icon: Icon = Sparkles,
  action,
  secondaryAction,
  compact = false,
  children,
}: EmptyStateProps) {
  const titleId = useId();

  return (
    <Card className={`flex flex-col items-center justify-center text-center ${compact ? 'py-8' : 'py-14'}`}>
      <section aria-labelledby={titleId} className="flex flex-col items-center">
        <div
          aria-hidden="true"
          className={`relative mb-4 flex items-center justify-center rounded-2xl border border-cyan/20 bg-cyan/10 ${
            compact ? 'h-11 w-11' : 'h-16 w-16'
          }`}
        >
          <span className="absolute inset-0 rounded-2xl bg-cyan/10 blur-xl motion-safe:animate-pulse" />
          <Icon size={compact ? 20 : 28} className="relative text-cyan" />
        </div>
        <h3 id={titleId} className={`font-display font-semibold ${compact ? 'text-base' : 'text-lg'}`}>
          {title}
        </h3>
        <p className="mt-2 max-w-md text-sm text-slate-400">{description}</p>
        {children && <div className="mt-4">{children}</div>}
        {(action || secondaryAction) && (
          <div className="mt-6 flex flex-wrap justify-center gap-3">
            {action && <Action action={action} variant="primary" />}
            {secondaryAction && <Action action={secondaryAction} variant="secondary" />}
          </div>
        )}
      </section>
    </Card>
  );
}
