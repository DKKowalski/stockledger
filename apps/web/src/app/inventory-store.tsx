import type { DateRangeValue } from '../lib/date-range';
import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';
import { toast } from 'sonner';
import { ApiError, api } from '../api';
import { useAuth } from '../auth-context';
import type { Snapshot } from '../types';
import { safeErrorMessage } from '../lib/user-facing-error';

type InventoryStore = {
  snapshot: Snapshot | null;
  loading: boolean;
  refreshing: boolean;
  busy: boolean;
  error: string | null;
  dateRange: DateRangeValue;
  setDateRange: (value: DateRangeValue) => void;
  days: number;
  locationId: string | null;
  setLocationId: (locationId: string | null) => void;
  refresh: () => Promise<void>;
  mutate: (action: () => Promise<unknown>, successMessage: string, toastClassName?: string) => Promise<void>;
};

const InventoryStoreContext = createContext<InventoryStore | null>(null);

// Provider and hook belong together; consumers should not access the context directly.
// eslint-disable-next-line react-refresh/only-export-components
export function useInventoryStore() {
  const store = useContext(InventoryStoreContext);
  if (!store) throw new Error('Missing inventory store');
  return store;
}

export function InventoryProvider({ children }: { children: ReactNode }) {
  const { accessToken, sessionVersion, user, signOut } = useAuth();
  const [loadedVersion, setLoadedVersion] = useState<number | null>(null);
  const [snapshot, setSnapshot] = useState<Snapshot | null>(null);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [dateRange, setDateRange] = useState<DateRangeValue>({ days: 30 });
  const days = dateRange.days ?? 30;
  const [locationId, setLocationId] = useState<string | null>(user?.role === 'shop_attendant' ? user.locationId : null);

  if (!accessToken) throw new Error('InventoryProvider requires an authenticated session');

  const handleError = useCallback((caught: unknown, fallback: string) => {
    if (caught instanceof ApiError && caught.status === 401) signOut();
    setError(safeErrorMessage(caught, fallback));
  }, [signOut]);

  const refresh = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      setSnapshot(await api.snapshot(accessToken, days, locationId, dateRange));
    } catch (caught) {
      handleError(caught, 'Could not load inventory');
    } finally {
      setLoading(false);
    }
  }, [accessToken, days, locationId, dateRange, handleError]);

  useEffect(() => {
    let cancelled = false;
    void api.snapshot(accessToken, days, locationId, dateRange)
      .then((nextSnapshot) => {
        if (!cancelled) {
          setSnapshot(nextSnapshot);
          setError(null);
        }
      })
      .catch((caught: unknown) => {
        if (!cancelled) handleError(caught, 'Could not load inventory');
      })
      .finally(() => {
        if (!cancelled) { setLoading(false); setLoadedVersion(sessionVersion); }
      });
    return () => { cancelled = true; };
  }, [accessToken, sessionVersion, days, locationId, dateRange, handleError]);

  const mutate = useCallback(async (action: () => Promise<unknown>, successMessage: string, toastClassName?: string) => {
    setBusy(true);
    setError(null);
    try {
      await action();
      toast.success('Inventory updated', { description: successMessage, className: toastClassName });
      try {
        setSnapshot(await api.snapshot(accessToken, days, locationId, dateRange));
      } catch (refreshError) {
        // The write already succeeded. Resolve so forms reset instead of inviting a duplicate submission.
        setError('Your change was saved, but inventory could not refresh. Refresh before recording another change.');
        toast.warning('Saved; refresh required', { description: 'Your change was recorded. Refresh inventory before continuing.', className: toastClassName });
        if (refreshError instanceof ApiError && refreshError.status === 401) signOut();
      }
    } catch (caught) {
      if (caught instanceof ApiError && caught.status === 401) {
        toast.error('Session expired', { description: 'Sign in again to continue.', className: toastClassName });
        signOut();
      } else {
        toast.error('Could not update inventory', { description: safeErrorMessage(caught, 'The inventory could not be updated. Try again.'), className: toastClassName });
      }
      throw caught;
    } finally {
      setBusy(false);
    }
  }, [accessToken, days, locationId, dateRange, signOut]);

  const store = useMemo(
    () => ({ snapshot, loading, refreshing: loadedVersion !== null && sessionVersion !== loadedVersion, busy, error, dateRange, setDateRange, days, locationId, setLocationId, refresh, mutate }),
    [snapshot, loading, sessionVersion, loadedVersion, busy, error, dateRange, days, locationId, refresh, mutate],
  );

  return <InventoryStoreContext.Provider value={store}>{children}</InventoryStoreContext.Provider>;
}
