import { client } from './client';
import { ApiError, readWithRetry, type RequestOptions } from './http';
import type { Resource, Topic } from '../types/api';

export const resourceApi = {
  /** Fetches all topics. */
  topics({ signal }: RequestOptions = {}): Promise<Topic[]> {
    return readWithRetry(
      (config) => client.get<Topic[]>('/topics', config),
      'Could not load topics.',
      signal,
    );
  },

  /** Fetches one topic by its slug. */
  topic(slug: string, { signal }: RequestOptions = {}): Promise<Topic> {
    const value = slug.trim();
    // '.' and '..' survive encoding and would change which URL is requested.
    if (!value || value === '.' || value === '..') {
      return Promise.reject(new ApiError('A valid topic slug is required.'));
    }
    return readWithRetry(
      (config) => client.get<Topic>(`/topics/${encodeURIComponent(value)}`, config),
      'Could not load this topic.',
      signal,
    );
  },

  /** Fetches resources, optionally filtered by topic. */
  list(topic?: string, { signal }: RequestOptions = {}): Promise<Resource[]> {
    const filter = topic?.trim() || undefined;
    return readWithRetry(
      (config) => client.get<Resource[]>('/resources', { ...config, params: { topic: filter } }),
      'Could not load resources.',
      signal,
    );
  },
};
