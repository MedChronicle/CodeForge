import { client } from './client';
import { readWithRetry, type RequestOptions } from './http';
import type { Analytics, Recommendation } from '../types/api';

export const progressApi = {
  /** Fetches the dashboard analytics, retrying temporary failures. */
  analytics({ signal }: RequestOptions = {}): Promise<Analytics> {
    return readWithRetry(
      (config) => client.get<Analytics>('/analytics/dashboard', config),
      'Could not load your analytics.',
      signal,
    );
  },

  /** Fetches study recommendations, retrying temporary failures. */
  recommendations({ signal }: RequestOptions = {}): Promise<Recommendation[]> {
    return readWithRetry(
      (config) => client.get<Recommendation[]>('/ml/recommend', config),
      'Could not load recommendations.',
      signal,
    );
  },
};
