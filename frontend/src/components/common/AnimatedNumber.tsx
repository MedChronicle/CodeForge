import { useEffect, useMemo, useRef, useState } from 'react';
import { animate, useInView, useReducedMotion } from 'framer-motion';

export interface AnimatedNumberProps {
  value: number;
  prefix?: string;
  suffix?: string;
  decimals?: number;
  /** Seconds. */
  duration?: number;
  /** For example 'en-IN'. Defaults to the browser's locale. */
  locale?: string;
  className?: string;
}

export function AnimatedNumber({
  value,
  prefix = '',
  suffix = '',
  decimals = 0,
  duration = 0.7,
  locale,
  className = '',
}: AnimatedNumberProps) {
  const reduceMotion = useReducedMotion();
  const ref = useRef<HTMLSpanElement>(null);
  const visible = useInView(ref, { once: true });
  const [display, setDisplay] = useState(0);
  // Remembers where we are, so updates continue from there instead of from 0.
  const current = useRef(0);
  const target = Number.isFinite(value) ? value : 0;

  const formatter = useMemo(
    () => new Intl.NumberFormat(locale, { minimumFractionDigits: decimals, maximumFractionDigits: decimals }),
    [locale, decimals],
  );
  const format = (number: number) => `${prefix}${formatter.format(number)}${suffix}`;

  useEffect(() => {
    if (reduceMotion || !visible) return;
    const controls = animate(current.current, target, {
      duration,
      ease: 'easeOut',
      onUpdate: (latest) => {
        current.current = latest;
        setDisplay(latest);
      },
    });
    return () => controls.stop();
  }, [target, duration, visible, reduceMotion]);

  return (
    <span ref={ref} className={`tabular-nums ${className}`}>
      {/* Screen readers get the final value, not every frame. */}
      <span className="sr-only">{format(target)}</span>
      <span aria-hidden="true">{format(reduceMotion ? target : display)}</span>
    </span>
  );
}
