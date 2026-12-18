import { createContext, useCallback, useContext, useEffect, useState, type ReactNode } from 'react';
import { api } from './api';
import type { Agency, Role, Session, User } from './types';

interface AuthCtx {
  user: User | null;
  agency: Agency | null;
  loading: boolean;
  login: (email: string, password: string) => Promise<User>;
  register: (b: { name: string; email: string; password: string; phone?: string }) => Promise<User>;
  registerCompany: (b: Record<string, string>) => Promise<User>;
  logout: () => Promise<void>;
  refresh: () => Promise<void>;
}

const Ctx = createContext<AuthCtx>(null as unknown as AuthCtx);
export const useAuth = () => useContext(Ctx);

export const homeFor = (role: Role) => (role === 'admin' ? '/admin' : role === 'agency' ? '/agency' : '/account');

export function AuthProvider({ children }: { children: ReactNode }) {
  const [s, setS] = useState<Session>({ user: null, agency: null });
  const [loading, setLoading] = useState(true);

  const refresh = useCallback(async () => {
    try { setS(await api.get<Session>('/auth/me')); } catch { setS({ user: null, agency: null }); }
    setLoading(false);
  }, []);
  useEffect(() => { void refresh(); }, [refresh]);

  const take = (x: Session) => { setS(x); return x.user!; };
  const value: AuthCtx = {
    ...s, loading, refresh,
    login: async (email, password) => take(await api.post<Session>('/auth/login', { email, password })),
    register: async (b) => take(await api.post<Session>('/auth/register', b)),
    registerCompany: async (b) => take(await api.post<Session>('/auth/register-company', b)),
    logout: async () => { await api.post('/auth/logout'); setS({ user: null, agency: null }); },
  };
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}
