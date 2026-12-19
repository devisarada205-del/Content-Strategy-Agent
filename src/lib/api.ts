import { getIdToken } from './firebase.ts';
import type { PaginationMeta } from '../types.ts';

export class ApiError extends Error {
  status: number;
  code: string;
  details?: Array<{ path: string; message: string }>;

  constructor(
    message: string,
    status: number,
    code = 'ERROR',
    details?: Array<{ path: string; message: string }>,
  ) {
    super(message);
    this.name = 'ApiError';
    this.status = status;
    this.code = code;
    this.details = details;
  }
}

export async function apiRequest<T>(
  path: string,
  options: RequestInit = {},
): Promise<{ data: T; meta?: PaginationMeta }> {
  const token = await getIdToken();
  const headers = new Headers(options.headers);
  headers.set('Authorization', `Bearer ${token}`);
  if (typeof options.body === 'string' && !headers.has('Content-Type')) {
    headers.set('Content-Type', 'application/json');
  }

  let response: Response;
  try {
    response = await fetch(path, { ...options, headers });
  } catch {
    throw new ApiError(
      'Unable to reach the server. Check your connection and try again.',
      0,
      'NETWORK_ERROR',
    );
  }

  let payload: {
    data?: T;
    meta?: PaginationMeta;
    error?: { code?: string; message?: string; details?: Array<{ path: string; message: string }> };
  } = {};

  try {
    payload = await response.json();
  } catch {
    if (!response.ok) {
      throw new ApiError('Unexpected server response.', response.status, 'BAD_RESPONSE');
    }
  }

  if (!response.ok) {
    throw new ApiError(
      payload.error?.message || `Request failed (${response.status}).`,
      response.status,
      payload.error?.code || 'REQUEST_FAILED',
      payload.error?.details,
    );
  }

  return { data: payload.data as T, meta: payload.meta };
}
