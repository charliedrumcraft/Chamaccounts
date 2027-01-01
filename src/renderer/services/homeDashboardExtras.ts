/**
 * Agrégats complémentaires du Dashboard d’accueil :
 * vue annuelle + projection, soldes de comptes du mois.
 */

import type { TransactionsAnnualBudgetYearDto } from '@/shared/transactionQueryTypes';
import {
  ACCOUNT_CODE_TO_CURRENCY,
  getBalanceCodeForSettingsAccountName,
} from '@/shared/accountBalanceCodes';
import { loadRecognisedAccountsFromStorage } from '../constants/recognisedAccountsStorage';
import {
  buildAnnualBudgetTrackingSummary,
  yearElapsedFraction,
} from './annualBudgetTracking';
import { getYearSnapshot } from './annualBudgetStorage';
import {
  convertMovementsToDisplayCurrency,
  convertToAxisCurrency,
  type CurrencySymbol,
} from './EffectiveExchangeRates';
import {
  ACCOUNT_CODE_TO_LABEL,
  type BalanceRow,
} from './AccountBalanceCSVService';
import { parseMonthKey, shiftMonthKey } from './monthlyOverviewSummary';

export type YearProjectionPoint = {
  monthIndex: number; // 0..11
  label: string;
  /** Cumul dépenses réalisé (null = mois futur sans projection). */
  expenseActual: number | null;
  /** Cumul recettes réalisé. */
  incomeActual: number | null;
  /** Rythme budgétaire linéaire dépenses. */
  expenseBudgetPace: number;
  /** Rythme budgétaire linéaire recettes. */
  incomeBudgetPace: number;
  /** Projection dépenses (null hors fenêtre de projection). */
  expenseProjection: number | null;
  /** Projection recettes. */
  incomeProjection: number | null;
};

export type AnnualYearOverview = {
  year: number;
  hasBudget: boolean;
  yearElapsed: number;
  throughMonth: number;
  incomeBudget: number;
  expenseBudget: number;
  incomeYtd: number;
  expenseYtd: number;
  incomeProjected: number | null;
  expenseProjected: number | null;
  points: YearProjectionPoint[];
};

export type AccountMonthRow = {
  code: string;
  label: string;
  amount: number;
  delta: number | null;
};

/** Référence de comparaison pour l’écart des soldes. */
export type AccountsCompareMode = 'prevMonth' | 'jan1' | 'threeMonths';

export type AccountsMonthOverview = {
  monthKey: string;
  compareMode: AccountsCompareMode;
  /** Clé mois de la référence (ex. YYYY-01 pour jan1). */
  compareMonthKey: string | null;
  hasData: boolean;
  /** true si une ligne de solde existe pour la référence. */
  hasCompareBaseline: boolean;
  accounts: AccountMonthRow[];
  total: number;
  totalDelta: number | null;
};

const MONTH_SHORT_FR = [
  'Jan',
  'Fév',
  'Mar',
  'Avr',
  'Mai',
  'Juin',
  'Juil',
  'Aoû',
  'Sep',
  'Oct',
  'Nov',
  'Déc',
];
const MONTH_SHORT_EN = [
  'Jan',
  'Feb',
  'Mar',
  'Apr',
  'May',
  'Jun',
  'Jul',
  'Aug',
  'Sep',
  'Oct',
  'Nov',
  'Dec',
];

function monthLabel(monthIndex: number, lang: string): string {
  const list = lang.startsWith('fr') ? MONTH_SHORT_FR : MONTH_SHORT_EN;
  return list[monthIndex] ?? String(monthIndex + 1);
}

function monthKeyFor(year: number, month: number): string {
  return `${year}-${String(month).padStart(2, '0')}`;
}

function balanceRowForMonth(
  rows: BalanceRow[],
  monthKey: string
): BalanceRow | null {
  const parsed = parseMonthKey(monthKey);
  if (!parsed) return null;
  return (
    rows.find(
      (r) =>
        r.date.getFullYear() === parsed.year &&
        r.date.getMonth() + 1 === parsed.month &&
        r.date.getDate() === 1
    ) ?? null
  );
}

function accountAmountInDisplay(
  amount: number,
  accountCode: string,
  displayCurrency: CurrencySymbol,
  fiatByCode: Map<string, string>
): number {
  const fiat = fiatByCode.get(accountCode) ?? ACCOUNT_CODE_TO_CURRENCY[accountCode] ?? 'GBP';
  const fromSym =
    fiat === 'GBP' || fiat === '£'
      ? '£'
      : fiat === 'EUR' || fiat === '€'
        ? '€'
        : fiat === 'CHF'
          ? 'CHF'
          : '£';
  return convertToAxisCurrency(amount, fromSym, displayCurrency);
}

/**
 * Vue annuelle + séries pour graphe de projection (cumuls vs rythme budgétaire).
 */
export function buildAnnualYearOverview(params: {
  year: number;
  throughMonth: number;
  annualAgg: TransactionsAnnualBudgetYearDto | null;
  displayCurrency: CurrencySymbol;
  lang?: string;
  now?: Date;
}): AnnualYearOverview {
  const {
    year,
    throughMonth: rawThrough,
    annualAgg,
    displayCurrency,
    lang = 'fr',
    now = new Date(),
  } = params;
  const throughMonth = Math.min(12, Math.max(1, rawThrough));
  const snap = getYearSnapshot(year);
  const hasBudget = Boolean(
    snap &&
      Object.values(snap.budgetValues ?? {}).some((v) => Math.abs(v ?? 0) >= 0.005)
  );

  // Totaux mensuels (GBP) depuis l’agrégat annuel.
  const incomeByMonth = new Array(12).fill(0) as number[];
  const expenseByMonth = new Array(12).fill(0) as number[];
  const byTypeYtd: Record<string, number> = {};

  if (annualAgg) {
    const { types, byTypeAndMonthFlat } = annualAgg;
    for (let ti = 0; ti < types.length; ti++) {
      const type = types[ti]!;
      let ytd = 0;
      for (let m = 0; m < 12; m++) {
        const v = byTypeAndMonthFlat[ti * 12 + m] ?? 0;
        if (v > 0) incomeByMonth[m]! += v;
        else if (v < 0) expenseByMonth[m]! += Math.abs(v);
        if (m + 1 <= throughMonth) ytd += v;
      }
      if (Math.abs(ytd) >= 0.005) byTypeYtd[type] = ytd;
    }
  }

  const tracking = buildAnnualBudgetTrackingSummary({
    year,
    byType: byTypeYtd,
    bankBalanceJan1Gbp: null,
  });

  const incomeBudget = convertMovementsToDisplayCurrency(
    Math.abs(tracking.incomeForecastGbp),
    displayCurrency
  );
  const expenseBudget = convertMovementsToDisplayCurrency(
    Math.abs(tracking.expenseForecastGbp),
    displayCurrency
  );

  let incomeCum = 0;
  let expenseCum = 0;
  const incomeCumActual: (number | null)[] = [];
  const expenseCumActual: (number | null)[] = [];
  for (let m = 0; m < 12; m++) {
    if (m + 1 <= throughMonth) {
      incomeCum += convertMovementsToDisplayCurrency(incomeByMonth[m]!, displayCurrency);
      expenseCum += convertMovementsToDisplayCurrency(expenseByMonth[m]!, displayCurrency);
      incomeCumActual.push(incomeCum);
      expenseCumActual.push(expenseCum);
    } else {
      incomeCumActual.push(null);
      expenseCumActual.push(null);
    }
  }

  const incomeYtd = incomeCumActual[throughMonth - 1] ?? 0;
  const expenseYtd = expenseCumActual[throughMonth - 1] ?? 0;

  const incomeProjected =
    throughMonth > 0 ? (incomeYtd / throughMonth) * 12 : null;
  const expenseProjected =
    throughMonth > 0 ? (expenseYtd / throughMonth) * 12 : null;

  const points: YearProjectionPoint[] = [];
  for (let m = 0; m < 12; m++) {
    const expenseBudgetPace = (expenseBudget / 12) * (m + 1);
    const incomeBudgetPace = (incomeBudget / 12) * (m + 1);
    let expenseProjection: number | null = null;
    let incomeProjection: number | null = null;
    if (expenseProjected != null && m + 1 >= throughMonth) {
      const t = (m + 1 - throughMonth) / Math.max(1, 12 - throughMonth);
      expenseProjection =
        throughMonth === 12
          ? expenseYtd
          : expenseYtd + (expenseProjected - expenseYtd) * t;
    }
    if (incomeProjected != null && m + 1 >= throughMonth) {
      const t = (m + 1 - throughMonth) / Math.max(1, 12 - throughMonth);
      incomeProjection =
        throughMonth === 12
          ? incomeYtd
          : incomeYtd + (incomeProjected - incomeYtd) * t;
    }
    points.push({
      monthIndex: m,
      label: monthLabel(m, lang),
      expenseActual: expenseCumActual[m]!,
      incomeActual: incomeCumActual[m]!,
      expenseBudgetPace,
      incomeBudgetPace,
      expenseProjection,
      incomeProjection,
    });
  }

  return {
    year,
    hasBudget: hasBudget || Math.abs(incomeBudget) + Math.abs(expenseBudget) > 0.005,
    yearElapsed: yearElapsedFraction(year, now),
    throughMonth,
    incomeBudget,
    expenseBudget,
    incomeYtd,
    expenseYtd,
    incomeProjected,
    expenseProjected,
    points,
  };
}

/** Clé mois de référence selon le mode de comparaison. */
export function accountsCompareMonthKey(
  monthKey: string,
  mode: AccountsCompareMode
): string | null {
  const parsed = parseMonthKey(monthKey);
  if (!parsed) return null;
  if (mode === 'prevMonth') return shiftMonthKey(monthKey, -1);
  if (mode === 'threeMonths') return shiftMonthKey(monthKey, -3);
  // 1er janvier de l’année du mois visualisé
  return `${parsed.year}-01`;
}

/**
 * Soldes des comptes au 1er du mois sélectionné + écart vs référence choisie.
 */
export function buildAccountsMonthOverview(params: {
  monthKey: string;
  balanceRows: BalanceRow[] | null;
  displayCurrency: CurrencySymbol;
  compareMode?: AccountsCompareMode;
}): AccountsMonthOverview {
  const {
    monthKey,
    balanceRows,
    displayCurrency,
    compareMode = 'prevMonth',
  } = params;
  const compareMonthKey = accountsCompareMonthKey(monthKey, compareMode);
  const empty: AccountsMonthOverview = {
    monthKey,
    compareMode,
    compareMonthKey,
    hasData: false,
    hasCompareBaseline: false,
    accounts: [],
    total: 0,
    totalDelta: null,
  };
  if (!balanceRows?.length) return empty;

  const current = balanceRowForMonth(balanceRows, monthKey);
  if (!current) return empty;

  const baseline =
    compareMonthKey != null ? balanceRowForMonth(balanceRows, compareMonthKey) : null;

  const entries = loadRecognisedAccountsFromStorage();
  const fiatByCode = new Map<string, string>();
  const labelByCode = new Map<string, string>();
  for (const e of entries) {
    const code = getBalanceCodeForSettingsAccountName(e.name);
    if (!code) continue;
    fiatByCode.set(code, e.currency);
    labelByCode.set(code, e.name);
  }

  const codes = new Set<string>([
    ...Object.keys(current.balances),
    ...Object.keys(baseline?.balances ?? {}),
  ]);

  const accounts: AccountMonthRow[] = [];
  let total = 0;
  let baselineTotal = 0;
  const hasBaseline = Boolean(baseline);

  for (const code of [...codes].sort()) {
    const raw = current.balances[code];
    if (raw === undefined) continue;
    const amount = accountAmountInDisplay(raw, code, displayCurrency, fiatByCode);
    total += amount;
    let delta: number | null = null;
    if (baseline && baseline.balances[code] !== undefined) {
      const baseAmt = accountAmountInDisplay(
        baseline.balances[code]!,
        code,
        displayCurrency,
        fiatByCode
      );
      delta = amount - baseAmt;
      baselineTotal += baseAmt;
    } else if (baseline) {
      // compte absent à la référence → delta = montant courant
      delta = amount;
    }
    accounts.push({
      code,
      label: labelByCode.get(code) ?? ACCOUNT_CODE_TO_LABEL[code] ?? code,
      amount,
      delta,
    });
  }

  accounts.sort((a, b) => Math.abs(b.amount) - Math.abs(a.amount));

  return {
    monthKey,
    compareMode,
    compareMonthKey,
    hasData: accounts.length > 0,
    hasCompareBaseline: hasBaseline,
    accounts,
    total,
    totalDelta: hasBaseline ? total - baselineTotal : null,
  };
}

export { monthKeyFor };
