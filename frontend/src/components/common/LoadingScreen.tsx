import { useEffect, useState } from 'react';

export interface LoadingScreenProps {
  label?: string;
  /** Wait this long before showing anything, so quick loads don't flash. */
  delayMs?: number;
  /** After this long, tell the user it's taking a while. */
  slowAfterMs?: number;
  /** Shows a "Try again" button once loading is slow. */
  onRetry?: () => void;
  fullScreen?: boolean;
}

function useElapsed(ms: number) {
  const [elapsed, setElapsed] = useState(ms <= 0);

  useEffect(() => {
    setElapsed(ms <= 0);
    if (ms <= 0) return;
    const timer = window.setTimeout(() => setElapsed(true), ms);
    return () => window.clearTimeout(timer);
  }, [ms]);

  return elapsed;
}

export function LoadingScreen({
  label = 'Loading your forge...',
  delayMs = 200,
  slowAfterMs = 8000,
  onRetry,
  fullScreen = false,
}: LoadingScreenProps) {
  const visible = useElapsed(delayMs);
  const slow = useElapsed(slowAfterMs);

  return (
    <div
      role="status"
      className={`flex flex-col items-center justify-center gap-4 px-5 text-center text-sm text-slate-400 ${
        fullScreen ? 'min-h-screen' : 'min-h-[40vh]'
      }`}
    >
      {visible && (
        <>
          <div aria-hidden="true" className="relative h-12 w-12">
            <span className="absolute inset-0 rounded-full border-2 border-white/[.08]" />
            <span className="absolute inset-0 rounded-full border-2 border-transparent border-t-violet motion-safe:animate-spin" />
            <span className="absolute inset-4 rounded-full bg-violet/60 motion-safe:animate-pulse" />
          </div>
          <span>{label}</span>
          {slow && (
            <div className="flex flex-col items-center gap-3">
              <span className="text-xs text-slate-500">This is taking longer than usual.</span>
              {onRetry && (
                <button
                  type="button"
                  onClick={onRetry}
                  className="rounded-lg border border-white/10 px-3 py-1.5 text-xs text-slate-200 transition hover:border-violet focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-violet"
                >
                  Try again
                </button>
              )}
            </div>
          )}
        </>
      )}
    </div>
  );
}
