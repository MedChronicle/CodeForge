import {
  forwardRef,
  useRef,
  useState,
  type ButtonHTMLAttributes,
  type MouseEvent,
  type ReactNode,
} from 'react';
import { Loader2 } from 'lucide-react';
import { cn } from '../../lib/utils';

const variants = {
  primary: 'bg-violet text-white shadow-neon hover:bg-violet/90',
  secondary: 'border border-white/10 bg-white/[.06] text-white hover:bg-white/[.1]',
  outline: 'border border-violet/50 text-white hover:bg-violet/10',
  ghost: 'text-slate-300 hover:bg-white/[.06] hover:text-white',
  danger: 'border border-coral/25 bg-coral/10 text-coral hover:bg-coral/20',
  link: 'text-cyan underline-offset-4 hover:underline',
} as const;

const sizes = {
  sm: 'px-3 py-2 text-xs',
  md: 'px-4 py-2.5 text-sm',
  lg: 'px-6 py-3.5 text-base',
  icon: 'h-10 w-10 p-0 text-sm',
} as const;

const iconSizes = { sm: 14, md: 16, lg: 18, icon: 18 } as const;

export interface ButtonStyleOptions {
  variant?: keyof typeof variants;
  size?: keyof typeof sizes;
  fullWidth?: boolean;
  className?: string;
}

/** Use this to give links the same look as buttons. */
export function buttonStyles({ variant = 'primary', size = 'md', fullWidth, className }: ButtonStyleOptions = {}) {
  return cn(
    'inline-flex select-none items-center justify-center gap-2 rounded-xl font-semibold transition',
    'focus:outline-none focus-visible:ring-2 focus-visible:ring-cyan/70',
    'active:scale-[.98] motion-reduce:transform-none motion-reduce:transition-none',
    'disabled:pointer-events-none disabled:opacity-50',
    variants[variant],
    sizes[size],
    fullWidth && 'w-full',
    className,
  );
}

export interface ButtonProps
  extends Omit<ButtonHTMLAttributes<HTMLButtonElement>, 'onClick'>,
    ButtonStyleOptions {
  children: ReactNode;
  /** If this returns a promise, the button shows a spinner until it settles. */
  onClick?: (event: MouseEvent<HTMLButtonElement>) => unknown;
  loading?: boolean;
  loadingText?: ReactNode;
  leftIcon?: ReactNode;
  rightIcon?: ReactNode;
}

export const Button = forwardRef<HTMLButtonElement, ButtonProps>(function Button(
  {
    children,
    variant,
    size = 'md',
    fullWidth,
    className,
    loading = false,
    loadingText,
    leftIcon,
    rightIcon,
    disabled,
    onClick,
    ...props
  },
  ref,
) {
  const [pending, setPending] = useState(false);
  const pendingRef = useRef(false); // blocks a second click before React re-renders
  const busy = loading || pending;
  const iconOnly = size === 'icon';

  async function handleClick(event: MouseEvent<HTMLButtonElement>) {
    if (pendingRef.current) {
      event.preventDefault();
      return;
    }
    const result = onClick?.(event);
    if (!(result instanceof Promise)) return;

    pendingRef.current = true;
    setPending(true);
    try {
      await result;
    } finally {
      pendingRef.current = false;
      setPending(false);
    }
  }

  const spinner = (
    <Loader2 size={iconSizes[size]} aria-hidden="true" className="animate-spin motion-reduce:animate-none" />
  );

  return (
    <button
      ref={ref}
      className={buttonStyles({ variant, size, fullWidth, className })}
      disabled={disabled || busy}
      aria-busy={busy || undefined}
      onClick={handleClick}
      {...props}
    >
      {busy ? spinner : leftIcon}
      {/* Icon buttons swap their icon for the spinner. */}
      {iconOnly ? !busy && children : busy && loadingText ? loadingText : children}
      {!busy && rightIcon}
    </button>
  );
});
