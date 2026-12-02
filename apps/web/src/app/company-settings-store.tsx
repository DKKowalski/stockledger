import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';
import { api, ApiError } from '../api';
import { useAuth } from '../auth-context';
import { formatMoney } from '../lib/presentation';
import type { CompanyProfileSettings, CompanySettings, InventorySettings, TerminologySettings } from '../types';

type CompanySettingsStatus = {
  settings: CompanySettings | null;
  loading: boolean;
  refreshing: boolean;
  refresh: () => Promise<void>;
  error: string | null;
};

type CompanySettingsStore = Omit<CompanySettingsStatus, 'settings' | 'loading'> & {
  settings: CompanySettings;
  save: (settings: CompanyProfileSettings) => Promise<CompanySettings>;
  saveInventory: (settings: InventorySettings) => Promise<CompanySettings>;
  saveTerminology: (settings: TerminologySettings) => Promise<CompanySettings>;
  money: (cents: number) => string;
  calendarDate: (value: string) => string;
  memberDate: (value: string) => string;
  dateTime: (value: string) => string;
  terms: { item: string; items: string; Item: string; Items: string; shop: string; shops: string; Shop: string; Shops: string; warehouse: string; warehouses: string; Warehouse: string; Warehouses: string };
};

const CompanySettingsContext = createContext<{ status: CompanySettingsStatus; store: CompanySettingsStore | null } | null>(null);

function useCompanySettingsContext() {
  const context = useContext(CompanySettingsContext);
  if (!context) throw new Error('Missing company settings store');
  return context;
}

// Workspace pages mount only once settings have loaded (see CompanyWorkspace in App.tsx),
// so they read the company's currency, time zone and terms without fallbacks.
// eslint-disable-next-line react-refresh/only-export-components
export function useCompanySettings() {
  const { store } = useCompanySettingsContext();
  if (!store) throw new Error('Company settings were read before they loaded');
  return store;
}

// For the workspace gate, which shows loading and errors before settings exist.
// eslint-disable-next-line react-refresh/only-export-components
export function useCompanySettingsStatus() {
  return useCompanySettingsContext().status;
}

export function CompanySettingsProvider({ children }: { children: ReactNode }) {
  const { accessToken, sessionVersion, signOut } = useAuth();
  const [loadedVersion, setLoadedVersion] = useState<number | null>(null);
  const [settings, setSettings] = useState<CompanySettings | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  if (!accessToken) throw new Error('CompanySettingsProvider requires an authenticated session');

  useEffect(() => {
    let cancelled = false;
    void api.companySettings(accessToken)
      .then((result) => {
        if (!cancelled) {
          setSettings(result);
          setError(null);
        }
      })
      .catch((caught: unknown) => {
        if (cancelled) return;
        if (caught instanceof ApiError && caught.status === 401) signOut();
        else setError(caught instanceof Error ? caught.message : 'Could not load business settings');
      })
      .finally(() => {
        if (!cancelled) { setLoading(false); setLoadedVersion(sessionVersion); }
      });
    return () => { cancelled = true; };
  }, [accessToken, sessionVersion, signOut]);

  const refresh = useCallback(async () => {
    try { setSettings(await api.companySettings(accessToken)); setError(null); }
    catch { setError('Business settings could not refresh. The displayed settings may be out of date. Retry before continuing.'); }
  }, [accessToken]);

  const save = useCallback(async (next: CompanyProfileSettings) => {
    const saved = await api.updateCompanySettings(accessToken, next);
    setSettings(saved);
    setError(null);
    return saved;
  }, [accessToken]);

  const saveInventory = useCallback(async (next: InventorySettings) => {
    const saved = await api.updateInventorySettings(accessToken, next);
    setSettings(saved);
    return saved;
  }, [accessToken]);

  const saveTerminology = useCallback(async (next: TerminologySettings) => {
    const saved = await api.updateTerminologySettings(accessToken, next);
    setSettings(saved);
    return saved;
  }, [accessToken]);

  // Keyed on the fields each helper uses, so a refresh that changes nothing keeps the same helpers.
  // `loaded` means the fields came from the API's settings response.
  const loaded = settings !== null;
  const { currency, dateFormat, timeZone, itemTerm, shopTerm, warehouseTerm } = settings ?? {};
  const formats = useMemo(() => loaded ? companyFormats({ currency, dateFormat, timeZone } as Pick<CompanySettings, 'currency' | 'dateFormat' | 'timeZone'>) : null,
    [loaded, currency, dateFormat, timeZone]);
  const terms = useMemo(() => loaded ? companyTerms({ itemTerm, shopTerm, warehouseTerm } as Pick<CompanySettings, 'itemTerm' | 'shopTerm' | 'warehouseTerm'>) : null,
    [loaded, itemTerm, shopTerm, warehouseTerm]);

  const refreshing = sessionVersion !== loadedVersion;
  const status = useMemo(() => ({ settings, loading, refreshing, refresh, error }), [settings, loading, refreshing, refresh, error]);
  const store = useMemo(() => settings && formats && terms
    ? { settings, refreshing, refresh, error, save, saveInventory, saveTerminology, ...formats, terms }
    : null, [settings, refreshing, refresh, error, save, saveInventory, saveTerminology, formats, terms]);
  const value = useMemo(() => ({ status, store }), [status, store]);
  return <CompanySettingsContext.Provider value={value}>{children}</CompanySettingsContext.Provider>;
}

function companyFormats({ currency, dateFormat, timeZone }: Pick<CompanySettings, 'currency' | 'dateFormat' | 'timeZone'>) {
  const locale = dateFormat === 'month_day_year' ? 'en-US' : 'en-GB';
  const money = (cents: number) => formatMoney(cents, currency);
  const calendarDate = (value: string) => {
    if (dateFormat === 'year_month_day') return value;
    return new Intl.DateTimeFormat(locale, { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' }).format(new Date(`${value}T00:00:00Z`));
  };
  const memberDate = (value: string) => {
    const date = new Date(value);
    if (dateFormat === 'year_month_day') {
      const parts = new Intl.DateTimeFormat('en-CA', { year: 'numeric', month: '2-digit', day: '2-digit', timeZone }).formatToParts(date);
      const part = (type: Intl.DateTimeFormatPartTypes) => parts.find((candidate) => candidate.type === type)?.value ?? '';
      return `${part('year')}-${part('month')}-${part('day')}`;
    }
    return new Intl.DateTimeFormat(locale, { day: 'numeric', month: 'short', year: 'numeric', timeZone }).format(date);
  };
  const dateTime = (value: string) => new Intl.DateTimeFormat('en-GB', {
    day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit', timeZone,
  }).format(new Date(value));
  return { money, calendarDate, memberDate, dateTime };
}

function companyTerms({ itemTerm: item, shopTerm: shop, warehouseTerm: warehouse }: Pick<CompanySettings, 'itemTerm' | 'shopTerm' | 'warehouseTerm'>) {
  const plural = (value: string) => value === 'branch' ? 'branches' : `${value}s`;
  const cap = (value: string) => value[0]!.toUpperCase() + value.slice(1);
  return { item, items: plural(item), Item: cap(item), Items: cap(plural(item)), shop, shops: plural(shop), Shop: cap(shop), Shops: cap(plural(shop)), warehouse, warehouses: plural(warehouse), Warehouse: cap(warehouse), Warehouses: cap(plural(warehouse)) };
}
