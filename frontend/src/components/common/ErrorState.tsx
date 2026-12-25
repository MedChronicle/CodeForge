import { useEffect, useRef, useState } from 'react';
import { AlertTriangle, Check, Copy, RotateCw, X } from 'lucide-react';
import { Card } from '../ui/Card';

export interface ErrorStateProps {
  message: string;
  title?: string;
  /** Technical details, collapsed by default. Never pass tokens or other secrets. */
  details?: string;
  /** May be async; the button stays disabled until it finishes. */
  onRetry?: () => void | Promise<unknown>;
  onDismiss?: () => void;
}

const button =
  'inline-flex items-center gap-1.5 rounded-lg border border-coral/30 px-3 py-1.5 text-xs font-medium transition hover:bg-coral/10 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-coral disabled:opacity-50';

export function ErrorState({
  message,
  title = 'Something went off-route',
  details,
  onRetry,
  onDismiss,
}: ErrorStateProps) {
  const [retrying, setRetrying] = useState(false);
  const [copied, setCopied] = useState(false);
  const mounted = useRef(true);

  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
    };
  }, []);

  useEffect(() => {
    if (!copied) return;
    const timer = window.setTimeout(() => setCopied(false), 1500);
    return () => window.clearTimeout(timer);
  }, [copied]);

  const retry = async () => {
    setRetrying(true);
    try {
      await onRetry?.();
    } catch {
      // Still failing: the error stays on screen so the user can try again.
    } finally {
      if (mounted.current) setRetrying(false);
    }
  };

  const copy = async () => {
    try {
      await navigator.clipboard.writeText([title, message, details].filter(Boolean).join('\n'));
      setCopied(true);
    } catch {
      setCopied(false);
    }
  };

  return (
    <Card className="border-coral/20 bg-coral/[.06] text-coral">
      <div className="flex items-start gap-3">
        <AlertTriangle size={18} aria-hidden="true" className="mt-0.5 shrink-0" />
        <div className="min-w-0 flex-1">
          <div role="alert">
            <h3 className="font-semibold">{title}</h3>
            <p className="mt-1 break-words text-sm text-coral/80">{message}</p>
          </div>

          {details && (
            <details className="mt-3 text-xs">
              <summary className="cursor-pointer text-coral/80">Technical details</summary>
              <pre className="mt-2 max-h-40 overflow-auto whitespace-pre-wrap break-words rounded-lg bg-black/30 p-3">
                {details}
              </pre>
            </details>
          )}

          <div className="mt-4 flex flex-wrap gap-2">
            {onRetry && (
              <button type="button" className={button} disabled={retrying} onClick={() => void retry()}>
                <RotateCw size={13} className={retrying ? 'motion-safe:animate-spin' : ''} />
                {retrying ? 'Retrying…' : 'Try again'}
              </button>
            )}
            <button type="button" className={button} onClick={() => void copy()}>
              {copied ? <Check size={13} /> : <Copy size={13} />}
              {copied ? 'Copied' : 'Copy error'}
            </button>
          </div>
        </div>

        {onDismiss && (
          <button type="button" onClick={onDismiss} aria-label="Dismiss error" className="rounded-lg p-1 hover:bg-coral/10">
            <X size={16} />
          </button>
        )}
      </div>
    </Card>
  );
}
