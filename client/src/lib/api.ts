import { useCallback, useEffect, useRef, useState } from 'react';
import { mockApi, isDemoMode } from './mockApi';

export class ApiError extends Error {
  constructor(message: string, public status: number, public code?: string) { super(message); }
}

const API_BASE = import.meta.env.VITE_API_URL ?? '/api';
const USE_MOCK = isDemoMode();

async function request<T>(path: string, init?: RequestInit): Promise<T> {
  // In demo mode (Netlify static), use mock API directly
  if (USE_MOCK) {
    return mockRequest<T>(path, init);
  }

  try {
    const res = await fetch(`${API_BASE}${path}`, {
      credentials: 'same-origin',
      ...init,
      headers: init?.body ? { 'content-type': 'application/json' } : undefined,
    });
    const data = await res.json().catch(() => null);
    if (!res.ok) throw new ApiError(data?.error ?? 'Request failed', res.status, data?.code);
    // Prevent null from being returned for array endpoints
    if (data === null) return [] as T;
    return data as T;
  } catch (e) {
    // If real API fails and we're in production, fall back to mock
    if (import.meta.env.PROD && !USE_MOCK) {
      console.warn('[API] Falling back to mock data:', e);
      return mockRequest<T>(path, init);
    }
    throw e;
  }
}

// Mock request router - maps API paths to mockApi methods
async function mockRequest<T>(path: string, _init?: RequestInit): Promise<T> {
  const method = _init?.method ?? 'GET';
  const url = new URL(path, 'http://local');
  const params = url.searchParams;
  const endpoint = url.pathname;

  // Handle POST bodies
  if (_init?.body && typeof _init.body === 'string') {
    try { JSON.parse(_init.body); } catch {}
  }

  // Route to appropriate mock function
  if (endpoint === '/meta/airports') return mockApi.getAirports() as Promise<T>;
  if (endpoint === '/meta/hotel-cities') return mockApi.getHotelCities() as Promise<T>;
  if (endpoint === '/content/home') return mockApi.getHomeContent() as Promise<T>;
  if (endpoint === '/flights/search') return mockApi.searchFlights(params) as Promise<T>;
  if (endpoint === '/hotels/search') return mockApi.searchHotels(params) as Promise<T>;
  if (endpoint.startsWith('/hotels/') && endpoint !== '/hotels/search') {
    const id = endpoint.split('/')[2];
    return mockApi.getHotel(id, params) as Promise<T>;
  }
  if (endpoint.startsWith('/services/')) {
    const type = endpoint.split('/')[2];
    return mockApi.getServices(type) as Promise<T>;
  }
  if (endpoint === '/auth/login' && method === 'POST') throw new ApiError('Not available in demo mode', 401, 'DEMO_MODE');
  if (endpoint === '/auth/register' && method === 'POST') throw new ApiError('Not available in demo mode', 401, 'DEMO_MODE');
  if (endpoint === '/auth/logout' && method === 'POST') return Promise.resolve({ ok: true } as T);
  if (endpoint === '/auth/me') return Promise.resolve({ user: null, agency: null } as T);
  if (endpoint === '/bookings' && method === 'POST') throw new ApiError('Not available in demo mode', 401, 'DEMO_MODE');
  if (endpoint.startsWith('/bookings/') && method === 'GET') throw new ApiError('Not available in demo mode', 401, 'DEMO_MODE');

  // Default: return empty array for unknown GET, throw for mutations
  if (method === 'GET') return [] as T;
  throw new ApiError('Not implemented in demo mode', 501, 'NOT_IMPLEMENTED');
}

export const api = {
  get: <T,>(p: string) => request<T>(p),
  post: <T,>(p: string, b?: unknown) => request<T>(p, { method: 'POST', body: JSON.stringify(b ?? {}) }),
  put: <T,>(p: string, b: unknown) => request<T>(p, { method: 'PUT', body: JSON.stringify(b) }),
  patch: <T,>(p: string, b: unknown) => request<T>(p, { method: 'PATCH', body: JSON.stringify(b) }),
};

export const qs = (o: Record<string, string | number | undefined | null>) =>
  new URLSearchParams(Object.entries(o).filter(([, v]) => v !== undefined && v !== null && v !== '').map(([k, v]) => [k, String(v)])).toString();

export function useAsync<T>(fn: () => Promise<T>, deps: unknown[]) {
  const [state, setState] = useState<{ data?: T; error?: ApiError; loading: boolean }>({ loading: true });
  const fnRef = useRef(fn);
  fnRef.current = fn;
  const [tick, setTick] = useState(0);
  useEffect(() => {
    let live = true;
    setState((s) => ({ data: s.data, loading: true }));
    fnRef.current().then(
      (data) => live && setState({ data, loading: false }),
      (error) => live && setState({ error, loading: false }),
    );
    return () => { live = false; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [...deps, tick]);
  const reload = useCallback(() => setTick((t) => t + 1), []);
  return { ...state, reload };
}