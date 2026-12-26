import { client } from './client';
import { ApiError, readWithRetry, toApiError, type RequestOptions } from './http';
import type { RevisionItem } from '../types/api';

/** Recall rating on the SM-2 scale: 0 = forgot completely, 5 = perfect recall. */
export type ReviewQuality = 0 | 1 | 2 | 3 | 4 | 5;

const REVIEW_TIMEOUT_MS = 15_000;

// One in-flight review per item, so a double-click can't submit twice.
const pendingReviews = new Map<string, { quality: number; request: Promise<RevisionItem> }>();

export const revisionApi = {
  /** Fetches today's revision queue, retrying temporary failures. */
  today({ signal }: RequestOptions = {}): Promise<RevisionItem[]> {
    return readWithRetry(
      (config) => client.get<RevisionItem[]>('/revision/today', config),
      "Could not load today's revisions.",
      signal,
    );
  },

  /**
   * Submits a review. Never retried automatically, because a repeated POST
   * could advance the item's schedule twice.
   */
  review(progressId: string, quality: number): Promise<RevisionItem> {
    if (!progressId.trim()) {
      return Promise.reject(new ApiError('Progress ID is required.'));
    }
    if (!Number.isInteger(quality) || quality < 0 || quality > 5) {
      return Promise.reject(new ApiError('Quality must be a whole number from 0 to 5.'));
    }

    const pending = pendingReviews.get(progressId);
    if (pending) {
      return pending.quality === quality
        ? pending.request
        : Promise.reject(new ApiError('A review for this item is already being saved.'));
    }

    const request = client
      .post<RevisionItem>(
        `/revision/${encodeURIComponent(progressId)}/review`,
        { quality },
        { timeout: REVIEW_TIMEOUT_MS },
      )
      .then(({ data }) => data)
      .catch((error: unknown) => {
        throw toApiError(error, 'Could not save your review.');
      })
      .finally(() => pendingReviews.delete(progressId));

    pendingReviews.set(progressId, { quality, request });
    return request;
  },
};
