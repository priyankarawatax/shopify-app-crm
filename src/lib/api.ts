import type { ApiErrorBody } from '../types';
let csrfToken = sessionStorage.getItem('csrfToken') || '';
let activeRequests = 0;
const activityListeners = new Set<(count: number) => void>();

function updateActivity(change: number) {
  activeRequests = Math.max(0, activeRequests + change);
  activityListeners.forEach((listener) => listener(activeRequests));
}

export function subscribeToApiActivity(listener: (count: number) => void) {
  activityListeners.add(listener);
  listener(activeRequests);
  return () => {
    activityListeners.delete(listener);
  };
}

export class ApiClientError extends Error { constructor(message: string, public status: number, public details?: Record<string, string[]>) { super(message); } }
export function setCsrf(value: string) { csrfToken = value; sessionStorage.setItem('csrfToken', value); }
export async function api<T>(path: string, options: RequestInit = {}): Promise<T> {
  updateActivity(1);
  try {
    const headers = new Headers(options.headers);
    if (options.body && !(options.body instanceof Blob)) headers.set('Content-Type', 'application/json');
    if (!['GET', 'HEAD'].includes(options.method || 'GET') && csrfToken) headers.set('X-CSRF-Token', csrfToken);
    const response = await fetch(`/api${path}`, { ...options, headers, credentials: 'same-origin' });
    const payload = await response.json().catch(() => ({}));
    if (!response.ok) { const error = payload as ApiErrorBody; throw new ApiClientError(error.error?.message || 'Request failed.', response.status, error.error?.details); }
    return payload as T;
  } finally {
    updateActivity(-1);
  }
}
