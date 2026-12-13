import type { Me } from '@fewblocksaway/shared';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { createContext, useContext, useEffect, useSyncExternalStore, type ReactNode } from 'react';
import { ApiError, post } from './api';
import { getToken, onAuthChange } from './auth';
import { clearInvite, getInvite } from './beta';

interface SessionValue {
  me: Me | null;
  loading: boolean;
  signedIn: boolean;
  /**
   * Set when the sign-in worked but no account could be opened, e.g. `invite_required` or
   * `invite_invalid` during the invite-only beta. The landing page explains what to do next.
   */
  error: ApiError | null;
  refresh: () => Promise<void>;
}

const SessionContext = createContext<SessionValue>({ me: null, loading: true, signedIn: false, error: null, refresh: async () => undefined });

function useToken() {
  return useSyncExternalStore(onAuthChange, getToken, () => null);
}

export function SessionProvider({ children }: { children: ReactNode }) {
  const token = useToken();
  const qc = useQueryClient();
  const query = useQuery({
    queryKey: ['session', token],
    enabled: Boolean(token),
    queryFn: async () => {
      const ref = sessionStorage.getItem('nc.ref');
      const invite = getInvite();
      const res = await post<{ me: Me; created: boolean }>('/session', { ...(ref ? { ref } : {}), ...(invite ? { invite } : {}) });
      if (res.created || invite) clearInvite();
      return res.me;
    },
    staleTime: 60_000,
    // A refusal (no invite, suspended identity, ...) will not change by retrying.
    retry: (n, e) => n < 1 && !(e instanceof ApiError && e.status >= 400 && e.status < 500),
  });

  useEffect(() => {
    if (!token) qc.removeQueries({ predicate: (q) => q.queryKey[0] !== 'public' });
  }, [token, qc]);

  const value: SessionValue = {
    me: token ? (query.data ?? null) : null,
    loading: Boolean(token) && query.isLoading,
    signedIn: Boolean(token) && Boolean(query.data),
    error: token && query.error instanceof ApiError ? query.error : null,
    refresh: async () => {
      await qc.invalidateQueries({ queryKey: ['session'] });
    },
  };
  return <SessionContext.Provider value={value}>{children}</SessionContext.Provider>;
}

export const useSession = () => useContext(SessionContext);

/** Update the cached account after a mutation that returns `{ me }`. */
export function useSetMe() {
  const qc = useQueryClient();
  return (me: Me) => qc.setQueriesData({ queryKey: ['session'] }, me);
}
