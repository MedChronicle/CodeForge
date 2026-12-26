import { client } from './client';
import { ApiError, readWithRetry, toApiError, type RequestOptions } from './http';
import type { Problem, ProblemPage, Progress } from '../types/api';

export type ProblemListParams = Record<string, string | number | undefined>;
export type ProgressUpdate = Partial<Progress> & { status: string; score?: number };

const UPDATE_TIMEOUT_MS = 15_000;

// Last queued update for each problem, so saves reach the server in call order.
const updateQueues = new Map<string, Promise<unknown>>();

/** Encodes an ID for use as a single URL path segment. */
function pathId(id: string): string {
  // '.' and '..' survive encoding and would change which URL is requested.
  if (!id.trim() || id === '.' || id === '..') {
    throw new ApiError('A valid problem ID is required.');
  }
  return encodeURIComponent(id);
}

export const problemApi = {
  /** Fetches a page of problems. Blank and undefined filters are left out. */
  list(params: ProblemListParams, { signal }: RequestOptions = {}): Promise<ProblemPage> {
    const query = Object.fromEntries(
      Object.entries(params).filter(([, v]) => v !== undefined && v !== ''),
    );
    return readWithRetry(
      (config) => client.get<ProblemPage>('/problems', { ...config, params: query }),
      'Could not load problems.',
      signal,
    );
  },

  async get(id: string, { signal }: RequestOptions = {}): Promise<Problem> {
    const path = `/problems/${pathId(id)}`;
    return readWithRetry(
      (config) => client.get<Problem>(path, config),
      'Could not load this problem.',
      signal,
    );
  },

  /**
   * Saves progress. Updates to the same problem are sent one at a time.
   * Not retried automatically, in case the server counts each call as an attempt.
   */
  async updateProgress(id: string, payload: ProgressUpdate): Promise<Progress> {
    const path = `/progress/${pathId(id)}`;
    if (!payload.status.trim()) throw new ApiError('Status is required.');
    if (payload.score !== undefined && !Number.isFinite(payload.score)) {
      throw new ApiError('Score must be a number.');
    }

    const body = { ...payload }; // snapshot, in case the caller changes it while queued
    const send = async () => {
      try {
        const { data } = await client.put<Progress>(path, body, { timeout: UPDATE_TIMEOUT_MS });
        return data;
      } catch (error) {
        throw toApiError(error, 'Could not save your progress.');
      }
    };

    // Run after the previous save, whether it succeeded or failed.
    const request = (updateQueues.get(id) ?? Promise.resolve()).then(send, send);
    updateQueues.set(id, request);
    try {
      return await request;
    } finally {
      if (updateQueues.get(id) === request) updateQueues.delete(id);
    }
  },

  /** Fetches progress for all problems. */
  progress({ signal }: RequestOptions = {}): Promise<Progress[]> {
    return readWithRetry(
      (config) => client.get<Progress[]>('/progress', config),
      'Could not load your progress.',
      signal,
    );
  },
};
