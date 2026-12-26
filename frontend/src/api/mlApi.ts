import { client } from './client';
import { toApiError, type RequestOptions } from './http';

const ESTIMATE_TIMEOUT_MS = 30_000; // model calls can be slow

export const mlApi = {
  /**
   * Requests an estimate. Pass the response type, e.g. estimate<MyEstimate>(...).
   * Not retried automatically, since this is a POST to a model endpoint.
   */
  // `any` is the default so that existing untyped callers still compile.
  async estimate<T = any>(
    payload: Record<string, unknown>,
    { signal }: RequestOptions = {},
  ): Promise<T> {
    try {
      const { data } = await client.post<T>('/ml/estimate', payload, {
        signal,
        timeout: ESTIMATE_TIMEOUT_MS,
      });
      return data;
    } catch (error) {
      throw toApiError(error, 'Could not get an estimate.');
    }
  },
};
