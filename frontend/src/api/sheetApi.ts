import { isAxiosError, isCancel } from 'axios';
import { client } from './client';
import type { LearningSheet } from '../types/api';

export interface GenerateSheetPayload {
  goal: string;
  timeline_days: number;
  daily_minutes: number;
  mastery: Record<string, number>;
}

export interface RequestOptions {
  /** Cancels the request, e.g. when a component unmounts. */
  signal?: AbortSignal;
}

export class SheetApiError extends Error {
  constructor(
    message: string,
    readonly status?: number,
    readonly cause?: unknown,
  ) {
    super(message);
    this.name = 'SheetApiError';
  }
}

const READ_TIMEOUT_MS = 10_000;
const GENERATE_TIMEOUT_MS = 60_000; // generation is usually much slower than a read
const MAX_READ_RETRIES = 2;
const RETRYABLE_STATUSES = new Set([408, 429, 500, 502, 503, 504]);

function isRetryable(error: unknown): boolean {
  if (!isAxiosError(error) || isCancel(error)) return false;
  // No response means a network failure or timeout.
  return !error.response || RETRYABLE_STATUSES.has(error.response.status);
}

/** Exponential backoff with jitter; stops waiting early if aborted. */
function backoff(attempt: number, signal?: AbortSignal): Promise<void> {
  const delay = 300 * 2 ** attempt + Math.random() * 100;
  return new Promise((resolve) => {
    if (signal?.aborted) return resolve();
    const done = () => {
      clearTimeout(timer);
      signal?.removeEventListener('abort', done);
      resolve();
    };
    const timer = setTimeout(done, delay);
    signal?.addEventListener('abort', done);
  });
}

function toSheetError(error: unknown, fallback: string): unknown {
  // Let cancellations pass through so callers can ignore them.
  if (isCancel(error) || !isAxiosError(error)) return error;
  const data = error.response?.data as { message?: unknown; detail?: unknown } | undefined;
  const serverMessage = [data?.message, data?.detail].find(
    (m): m is string => typeof m === 'string' && m.length > 0,
  );
  return new SheetApiError(serverMessage ?? fallback, error.response?.status, error);
}

function normalizePayload(payload: GenerateSheetPayload): GenerateSheetPayload {
  const goal = payload.goal.trim();
  if (!goal) throw new SheetApiError('Goal is required.');

  if (!Number.isInteger(payload.timeline_days) || payload.timeline_days < 1) {
    throw new SheetApiError('Timeline must be a whole number of days, at least 1.');
  }
  const { daily_minutes } = payload;
  if (!Number.isInteger(daily_minutes) || daily_minutes < 1 || daily_minutes > 1440) {
    throw new SheetApiError('Daily minutes must be a whole number from 1 to 1440.');
  }
  if (Object.values(payload.mastery).some((v) => !Number.isFinite(v) || v < 0)) {
    throw new SheetApiError('Mastery scores must be non-negative numbers.');
  }
  return { ...payload, goal };
}

// Identical generate calls that are still running share one request.
const pendingGenerations = new Map<string, Promise<LearningSheet>>();

export const sheetApi = {
  /** Fetches the active sheet, retrying temporary failures. */
  async active({ signal }: RequestOptions = {}): Promise<LearningSheet> {
    for (let attempt = 0; ; attempt++) {
      try {
        const { data } = await client.get<LearningSheet>('/sheet/active', {
          signal,
          timeout: READ_TIMEOUT_MS,
        });
        return data;
      } catch (error) {
        if (attempt >= MAX_READ_RETRIES || signal?.aborted || !isRetryable(error)) {
          throw toSheetError(error, 'Could not load your learning sheet.');
        }
        await backoff(attempt, signal);
      }
    }
  },

  generate(payload: GenerateSheetPayload): Promise<LearningSheet> {
    let body: GenerateSheetPayload;
    try {
      body = normalizePayload(payload);
    } catch (error) {
      return Promise.reject(error);
    }

    const key = JSON.stringify(body);
    const pending = pendingGenerations.get(key);
    if (pending) return pending;

    const request = client
      .post<LearningSheet>('/sheet/generate', body, { timeout: GENERATE_TIMEOUT_MS })
      .then(({ data }) => data)
      .catch((error: unknown) => {
        throw toSheetError(error, 'Could not generate a learning sheet.');
      })
      .finally(() => pendingGenerations.delete(key));

    pendingGenerations.set(key, request);
    return request;
  },
};
