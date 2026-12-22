export type ClassValue =
  | string
  | number
  | false
  | null
  | undefined
  | ClassValue[]
  | { [className: string]: unknown };

/** Joins class names. Accepts strings, nested arrays and `{ name: condition }` objects. */
export function cn(...classes: ClassValue[]): string {
  const result: string[] = [];
  for (const item of classes) {
    if (!item) continue;
    if (typeof item === 'string' || typeof item === 'number') {
      result.push(String(item));
    } else if (Array.isArray(item)) {
      const nested = cn(...item);
      if (nested) result.push(nested);
    } else {
      for (const [name, enabled] of Object.entries(item)) {
        if (enabled) result.push(name);
      }
    }
  }
  return result.join(' ');
}

/** `build_muscle` -> `Build Muscle`. Also handles accented letters and apostrophes. */
export function formatGoal(goal: string): string {
  return goal
    .replace(/_+/g, ' ')
    .trim()
    .replace(
      /(^|[^\p{L}\p{M}\p{N}'’])(\p{L})/gu,
      (_match, prefix: string, letter: string) => prefix + letter.toUpperCase(),
    );
}

const dateFormatters = new Map<string, Intl.DateTimeFormat>();

export interface FormatDateOptions extends Intl.DateTimeFormatOptions {
  locale?: string;
  fallback?: string;
}

function parseDate(value: string | number | Date): Date {
  // `new Date('2026-03-05')` means UTC midnight, which shows as 4 March west of UTC.
  const match = typeof value === 'string' ? /^(\d{4})-(\d{2})-(\d{2})$/.exec(value) : null;
  if (!match) return new Date(value);

  const [year, month, day] = match.slice(1).map(Number);
  const date = new Date(year, month - 1, day);
  // Reject impossible dates such as 2026-02-31 instead of rolling them over.
  return date.getMonth() === month - 1 && date.getDate() === day ? date : new Date(NaN);
}

/** Formats a date (default `Mar 5`). Returns `fallback` for invalid input instead of throwing. */
export function formatDate(
  value: string | number | Date,
  { locale = 'en', fallback = '—', ...options }: FormatDateOptions = {},
): string {
  const date = parseDate(value);
  if (Number.isNaN(date.getTime())) return fallback;

  const format: Intl.DateTimeFormatOptions = Object.keys(options).length
    ? options
    : { month: 'short', day: 'numeric' };
  const key = JSON.stringify([locale, format]);
  let formatter = dateFormatters.get(key);
  if (!formatter) {
    formatter = new Intl.DateTimeFormat(locale, format);
    dateFormatters.set(key, formatter);
  }
  return formatter.format(date);
}

export interface PercentageOptions {
  decimals?: number;
  fallback?: string;
}

/** `0.456` -> `46%`. */
export function percentage(value: number, { decimals = 0, fallback = '—' }: PercentageOptions = {}): string {
  if (!Number.isFinite(value)) return fallback;
  const factor = 10 ** decimals;
  return `${(Math.round(value * 100 * factor) / factor).toFixed(decimals)}%`;
}

const INVALID_INPUT = 'The submitted information is invalid.';

interface ValidationItem {
  msg: unknown;
  loc?: unknown;
}

function isValidationItem(item: unknown): item is ValidationItem {
  return typeof item === 'object' && item !== null && 'msg' in item;
}

function describeItem(item: unknown): string {
  if (typeof item === 'string') return item;
  if (!isValidationItem(item)) return INVALID_INPUT;

  // FastAPI sends loc like ['body', 'email']; prefix the message with the field name.
  const field = Array.isArray(item.loc) && item.loc.length > 1 ? item.loc[item.loc.length - 1] : undefined;
  return typeof field === 'string' ? `${formatGoal(field)}: ${String(item.msg)}` : String(item.msg);
}

/** Turns an Axios/FastAPI error (or any thrown value) into a readable message. */
export function apiErrorMessage(error: unknown, fallback = 'Something went wrong. Please try again.'): string {
  const detail = (error as { response?: { data?: { detail?: unknown } } } | null | undefined)?.response?.data
    ?.detail;

  if (Array.isArray(detail) && detail.length > 0) {
    return [...new Set(detail.map(describeItem))].join(' ');
  }
  if (typeof detail === 'string' && detail.trim()) return detail;
  if (error instanceof Error && error.message) return error.message;
  return fallback;
}
