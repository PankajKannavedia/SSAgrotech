import type { ApiFailure, ApiSuccess, AuthUser } from '../types/api';

const API_BASE_URL = (import.meta.env.VITE_API_BASE_URL as string | undefined) || '/api/v1';

// Access token lives strictly in memory — never persisted in localStorage/sessionStorage.
let inMemoryAccessToken: string | null = null;
let refreshPromise: Promise<string | null> | null = null;

export function setAccessToken(token: string | null): void {
  inMemoryAccessToken = token;
}

export function getAccessToken(): string | null {
  return inMemoryAccessToken;
}

export class ApiClientError extends Error {
  public readonly status: number;
  public readonly code: string;
  public readonly requestId?: string;

  constructor(status: number, code: string, message: string, requestId?: string) {
    super(message);
    this.status = status;
    this.code = code;
    this.requestId = requestId;
  }
}

let refreshDataPromise: Promise<{ accessToken: string; user: AuthUser } | null> | null = null;

async function performRefresh(): Promise<{ accessToken: string; user: AuthUser } | null> {
  const response = await fetch(`${API_BASE_URL}/auth/refresh`, {
    method: 'POST',
    credentials: 'include',
    headers: {
      'Content-Type': 'application/json',
      'X-Requested-With': 'SSAgrotech-Web',
    },
  });

  if (!response.ok) {
    setAccessToken(null);
    return null;
  }

  const body = (await response.json()) as ApiSuccess<{ accessToken: string; user: AuthUser }>;
  setAccessToken(body.data.accessToken);
  return body.data;
}

export function refreshSessionSilently(): Promise<{ accessToken: string; user: AuthUser } | null> {
  if (!refreshDataPromise) {
    refreshDataPromise = performRefresh().finally(() => {
      refreshDataPromise = null;
    });
  }
  return refreshDataPromise;
}

export interface RequestOptions extends RequestInit {
  skipAuthRetry?: boolean;
}

export async function apiRequest<T>(path: string, options: RequestOptions = {}): Promise<T> {
  const headers = new Headers(options.headers);
  headers.set('X-Requested-With', 'SSAgrotech-Web');
  if (options.body && !headers.has('Content-Type')) {
    headers.set('Content-Type', 'application/json');
  }
  if (inMemoryAccessToken) {
    headers.set('Authorization', `Bearer ${inMemoryAccessToken}`);
  }

  const response = await fetch(`${API_BASE_URL}${path}`, {
    ...options,
    headers,
    credentials: 'include',
  });

  if (response.status === 401 && !options.skipAuthRetry && !path.startsWith('/auth/')) {
    if (!refreshPromise) {
      refreshPromise = performRefresh()
        .then((res) => res?.accessToken ?? null)
        .finally(() => {
          refreshPromise = null;
        });
    }
    const newToken = await refreshPromise;
    if (newToken) {
      return apiRequest<T>(path, { ...options, skipAuthRetry: true });
    }
  }

  const payload = (await response.json().catch(() => null)) as ApiSuccess<T> | ApiFailure | null;
  if (!response.ok || !payload || !payload.ok) {
    const err = payload && !payload.ok ? payload.error : null;
    throw new ApiClientError(
      response.status,
      err?.code ?? 'REQUEST_FAILED',
      err?.message ?? 'Unable to complete the request.',
      err?.requestId
    );
  }

  return payload.data;
}
