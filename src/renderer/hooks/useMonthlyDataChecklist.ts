import { useCallback, useEffect, useMemo, useState } from 'react';
import { useLocation } from 'react-router-dom';
import { AccountBalanceCSVService } from '../services/AccountBalanceCSVService';
import { SourceDataCSVService } from '../services/SourceDataCSVService';
import { SupportDataCSVService } from '../services/SupportDataCSVService';
import {
  currentMonthKey,
  hasDefinedBudgetForYear,
  parseMonthKey,
  aggregateSupportForMonth,
} from '../services/monthlyOverviewSummary';
import type { CurrencySymbol } from '../services/EffectiveExchangeRates';
import { useSupportModuleEnabled } from './useSupportModuleEnabled';

export type MonthlyDataStepId =
  | 'budget'
  | 'openingBalance'
  | 'transactions'
  | 'donations';

export type MonthlyDataStep = {
  id: MonthlyDataStepId;
  done: boolean;
  to: string;
};

export type MonthlyDataChecklistProgress = {
  loading: boolean;
  monthKey: string;
  year: number;
  month: number;
  steps: MonthlyDataStep[];
  doneCount: number;
  totalCount: number;
  allDone: boolean;
  refresh: () => void;
};

function formatBalancePeriodKey(d: Date): string {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  return `${y}-${m}`;
}

/**
 * Checklist « données du mois » : budget année, solde 1er, transactions, dons.
 * Ordre suggéré ; validation indépendante selon les données présentes.
 * @param monthKeyOverride mois visualisé (`YYYY-MM`) ; défaut = mois civil courant.
 */
export function useMonthlyDataChecklist(
  displayCurrency: CurrencySymbol = '£',
  monthKeyOverride?: string
): MonthlyDataChecklistProgress {
  const location = useLocation();
  const supportModuleEnabled = useSupportModuleEnabled();
  const monthKey =
    monthKeyOverride && parseMonthKey(monthKeyOverride)
      ? monthKeyOverride
      : currentMonthKey();
  const parsed = parseMonthKey(monthKey)!;
  const { year, month } = parsed;

  const [loading, setLoading] = useState(true);
  const [hasBudget, setHasBudget] = useState(false);
  const [hasOpeningBalance, setHasOpeningBalance] = useState(false);
  const [hasTransactions, setHasTransactions] = useState(false);
  const [hasDonations, setHasDonations] = useState(false);
  const [reloadToken, setReloadToken] = useState(0);

  const refresh = useCallback(() => {
    setReloadToken((n) => n + 1);
  }, []);

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    setHasBudget(hasDefinedBudgetForYear(year));

    void (async () => {
      try {
        const [balanceRows, monthlyTotals, support] = await Promise.all([
          AccountBalanceCSVService.loadMonthlyBalanceRows().catch(() => null),
          SourceDataCSVService.getMonthlyTotals().catch(() => null),
          supportModuleEnabled
            ? SupportDataCSVService.load().catch(() => null)
            : Promise.resolve(null),
        ]);
        if (cancelled) return;

        const opening = (balanceRows ?? []).some(
          (r) => formatBalancePeriodKey(r.date) === monthKey
        );
        setHasOpeningBalance(opening);

        const mt = (monthlyTotals ?? []).find((t) => t.monthKey === monthKey);
        const txDone = Boolean(
          mt &&
            (Math.abs(mt.entrées) > 0.005 ||
              Math.abs(mt.sorties) > 0.005 ||
              Object.keys(mt.byTypeSorties ?? {}).length > 0 ||
              Object.keys(mt.byTypeEntrées ?? {}).length > 0)
        );
        setHasTransactions(txDone);

        if (supportModuleEnabled) {
          const donations = aggregateSupportForMonth(support, year, month, displayCurrency);
          setHasDonations(donations.count > 0);
        } else {
          setHasDonations(false);
        }
      } finally {
        if (!cancelled) setLoading(false);
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [
    reloadToken,
    location.pathname,
    location.search,
    year,
    month,
    monthKey,
    displayCurrency,
    supportModuleEnabled,
  ]);

  useEffect(() => {
    const onBudget = () => refresh();
    window.addEventListener('annual-budget-snapshot-changed', onBudget);
    const onFocus = () => refresh();
    window.addEventListener('focus', onFocus);
    return () => {
      window.removeEventListener('annual-budget-snapshot-changed', onBudget);
      window.removeEventListener('focus', onFocus);
    };
  }, [refresh]);

  const steps = useMemo<MonthlyDataStep[]>(() => {
    const base: MonthlyDataStep[] = [
      {
        id: 'budget',
        done: hasBudget,
        to: '/annual-budget',
      },
      {
        id: 'openingBalance',
        done: hasOpeningBalance,
        to: '/account-balance?focus=import',
      },
      {
        id: 'transactions',
        done: hasTransactions,
        to: '/transactions?focus=import',
      },
    ];
    if (supportModuleEnabled) {
      base.push({
        id: 'donations',
        done: hasDonations,
        to: '/soutien',
      });
    }
    return base;
  }, [
    hasBudget,
    hasOpeningBalance,
    hasTransactions,
    hasDonations,
    supportModuleEnabled,
  ]);

  const doneCount = steps.filter((s) => s.done).length;
  const totalCount = steps.length;

  return {
    loading,
    monthKey,
    year,
    month,
    steps,
    doneCount,
    totalCount,
    allDone: doneCount === totalCount,
    refresh,
  };
}
