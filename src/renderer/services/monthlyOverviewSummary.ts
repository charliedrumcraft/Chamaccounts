/**
 * Agrégats « cockpit du mois » pour le Dashboard d’accueil :
 * budget vs réalisé, insights positifs / vigilance, dons Support.
 */

import {
  getDefaultLineAssignedTypes,
  resolveBalanceLineIdForTransactionType,
} from '../constants/annualBudgetTypeMapping';
import {
  getYearBilanStructure,
  getYearSnapshot,
  type BudgetCategory,
  type YearSnapshot,
} from './annualBudgetStorage';
import {
  ASSETS_BANK_LINE_ID,
  ASSETS_BF_CATEGORY_ID,
  budgetConsumptionRatio,
} from './annualBudgetTracking';
import {
  convertMovementsToDisplayCurrency,
  type CurrencySymbol,
} from './EffectiveExchangeRates';
import type { BudgetProgressRow } from '../components/MonthlyBudgetProgressSection';
import type { MonthlyTotalDto } from '@/shared/transactionQueryTypes';
import { isRowIgnoredForSoutienTotals } from '@/shared/soutienIgnoreColumn';
import type { SourceDataResult } from './SourceDataCSVService';

const BUDGET_PROGRESS_MIN_GBP = 0.005;
const PACE_AHEAD_FACTOR = 1.15;
const PACE_UNDER_FACTOR = 0.85;
const MAX_INSIGHTS = 5;
const MAX_DONATION_TITLES = 5;

export type MonthlyInsightKind = 'underPace' | 'underBudget' | 'overBudget' | 'aheadPace';

export type MonthlyInsight = {
  kind: MonthlyInsightKind;
  side: 'expense' | 'income';
  type: string;
  actual: number;
  budget: number;
  remaining: number;
  over: number;
  pct: number;
  elapsedPct: number;
};

export type DonationTitleTotal = {
  title: string;
  amount: number;
};

export type MonthlyOverviewSummary = {
  year: number;
  month: number;
  monthKey: string;
  hasBudgetSnapshot: boolean;
  /** Fraction du mois écoulée (0–1). */
  monthElapsed: number;
  entries: number;
  exits: number;
  net: number;
  expenseBudget: number;
  expenseActual: number;
  incomeBudget: number;
  incomeActual: number;
  expenseRows: BudgetProgressRow[];
  incomeRows: BudgetProgressRow[];
  positives: MonthlyInsight[];
  vigilance: MonthlyInsight[];
  donationsTotal: number;
  donationsByTitle: DonationTitleTotal[];
  donationCount: number;
};

function isBroughtForwardBudgetLine(lineId: string, categoryId: string): boolean {
  return lineId === ASSETS_BANK_LINE_ID || categoryId === ASSETS_BF_CATEGORY_ID;
}

/** Forecast annuel (GBP) → part mensuelle, convertie dans la devise d’affichage. */
export function monthlyForecastForTypeDisplay(
  type: string,
  snap: YearSnapshot | null,
  displayCurrency: CurrencySymbol
): number | null {
  if (!snap) return null;
  const lineId = resolveBalanceLineIdForTransactionType(type, snap.lineAssignedTypes);
  if (!lineId) return null;
  const annualGbp = snap.budgetValues[lineId] ?? 0;
  const monthlyGbp = annualGbp / 12;
  return convertMovementsToDisplayCurrency(monthlyGbp, displayCurrency);
}

/**
 * Lignes de progression budget (même logique que MonthlyAccounting).
 */
export function buildBudgetProgressRowsFromSnapshot(
  snap: YearSnapshot,
  year: number,
  displayCurrency: CurrencySymbol,
  byTypeSorties: Record<string, number>,
  byTypeEntrées: Record<string, number>
): { expenses: BudgetProgressRow[]; income: BudgetProgressRow[] } {
  const structure = getYearBilanStructure(year) ?? snap.bilanStructure ?? null;
  const assets: BudgetCategory[] = structure?.assets ?? [];
  const liabilities: BudgetCategory[] = structure?.liabilities ?? [];
  const lineLabels = structure?.lineLabels ?? {};
  const defaultMap = getDefaultLineAssignedTypes();
  const lineAssigned = snap.lineAssignedTypes ?? {};

  const expenses: BudgetProgressRow[] = [];
  const income: BudgetProgressRow[] = [];
  const seenExpense = new Set<string>();
  const seenIncome = new Set<string>();

  const hasMeaningfulAmount = (n: number) => Math.abs(n) >= BUDGET_PROGRESS_MIN_GBP;

  const labelsForLine = (lineId: string, fallbackLabel: string): string[] => {
    const assigned =
      lineAssigned[lineId] !== undefined
        ? lineAssigned[lineId]
        : (defaultMap[lineId] ?? []);
    return assigned.length > 0
      ? assigned.map((t) => t.trim()).filter(Boolean)
      : [lineLabels[lineId] ?? fallbackLabel];
  };

  const pushSide = (side: 'assets' | 'liabilities', cats: BudgetCategory[]) => {
    const actualMap = side === 'assets' ? byTypeEntrées : byTypeSorties;
    const out = side === 'assets' ? income : expenses;
    const seen = side === 'assets' ? seenIncome : seenExpense;

    for (const cat of cats) {
      for (const line of cat.lines ?? []) {
        if (!line?.id) continue;
        if (isBroughtForwardBudgetLine(line.id, cat.id)) continue;
        const annualGbp = snap.budgetValues[line.id] ?? 0;
        const hasBudget = hasMeaningfulAmount(annualGbp);
        const labels = labelsForLine(line.id, line.label);
        const hasMovement = labels.some((label) =>
          hasMeaningfulAmount(actualMap[label] ?? 0)
        );
        if (!hasBudget && !hasMovement) continue;

        const monthlyBudget = hasBudget
          ? Math.abs(convertMovementsToDisplayCurrency(annualGbp / 12, displayCurrency))
          : 0;

        for (const label of labels) {
          if (seen.has(label)) continue;
          const actual = actualMap[label] ?? 0;
          if (!hasBudget && !hasMeaningfulAmount(actual)) continue;
          seen.add(label);
          out.push({
            type: label,
            actual,
            budget: monthlyBudget,
          });
        }
      }
    }
  };

  pushSide('liabilities', liabilities);
  pushSide('assets', assets);

  if (expenses.length === 0 && income.length === 0) {
    const knownLineIds = new Set<string>();
    for (const cat of [...assets, ...liabilities]) {
      for (const line of cat.lines ?? []) knownLineIds.add(line.id);
    }
    for (const [lineId, annualGbp] of Object.entries(snap.budgetValues ?? {})) {
      if (lineId === ASSETS_BANK_LINE_ID) continue;
      if (!hasMeaningfulAmount(annualGbp)) continue;
      if (knownLineIds.has(lineId)) continue;
      const side: 'assets' | 'liabilities' = annualGbp < 0 ? 'liabilities' : 'assets';
      const actualMap = side === 'assets' ? byTypeEntrées : byTypeSorties;
      const out = side === 'assets' ? income : expenses;
      const seen = side === 'assets' ? seenIncome : seenExpense;
      const monthlyBudget = Math.abs(
        convertMovementsToDisplayCurrency(annualGbp / 12, displayCurrency)
      );
      const labels = labelsForLine(lineId, lineId);
      for (const label of labels) {
        if (seen.has(label)) continue;
        seen.add(label);
        out.push({
          type: label,
          actual: actualMap[label] ?? 0,
          budget: monthlyBudget,
        });
      }
    }
  }

  const pushOrphanMovements = (
    actualMap: Record<string, number>,
    out: BudgetProgressRow[],
    seen: Set<string>
  ) => {
    for (const [label, actual] of Object.entries(actualMap)) {
      if (!label || seen.has(label)) continue;
      if (!hasMeaningfulAmount(actual)) continue;
      seen.add(label);
      out.push({ type: label, actual, budget: 0 });
    }
  };
  pushOrphanMovements(byTypeSorties, expenses, seenExpense);
  pushOrphanMovements(byTypeEntrées, income, seenIncome);

  return { expenses, income };
}

/** Fraction du mois civil écoulée (0–1). Mois passés → 1 ; futurs → 0. */
export function monthElapsedFraction(
  year: number,
  month: number,
  now: Date = new Date()
): number {
  const y = now.getFullYear();
  const m = now.getMonth() + 1;
  if (year < y || (year === y && month < m)) return 1;
  if (year > y || (year === y && month > m)) return 0;
  const daysInMonth = new Date(year, month, 0).getDate();
  const day = Math.min(Math.max(now.getDate(), 1), daysInMonth);
  return day / daysInMonth;
}

export function currentMonthKey(now: Date = new Date()): string {
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  return `${y}-${m}`;
}

export function parseMonthKey(monthKey: string): { year: number; month: number } | null {
  const m = /^(\d{4})-(\d{2})$/.exec(monthKey.trim());
  if (!m) return null;
  const year = parseInt(m[1]!, 10);
  const month = parseInt(m[2]!, 10);
  if (month < 1 || month > 12) return null;
  return { year, month };
}

/** Décale une clé `YYYY-MM` de `delta` mois (peut être négatif). */
export function shiftMonthKey(monthKey: string, delta: number): string {
  const parsed = parseMonthKey(monthKey);
  if (!parsed) return currentMonthKey();
  const d = new Date(parsed.year, parsed.month - 1 + delta, 1);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
}

/** Snapshot budget « défini » s’il existe au moins une ligne avec montant significatif. */
export function hasDefinedBudgetForYear(year: number): boolean {
  const snap = getYearSnapshot(year);
  if (!snap) return false;
  return Object.values(snap.budgetValues ?? {}).some(
    (v) => Math.abs(v ?? 0) >= BUDGET_PROGRESS_MIN_GBP
  );
}

function parseDateFromCell(raw: string): Date | null {
  const s = (raw ?? '').trim();
  if (!s) return null;
  const iso = /^(\d{4})-(\d{2})-(\d{2})/;
  const dmy = /^(\d{1,2})[./](\d{1,2})[./](\d{4}|\d{2})/;
  const mi = s.match(iso);
  if (mi) {
    const y = parseInt(mi[1]!, 10);
    const mo = parseInt(mi[2]!, 10);
    const d = parseInt(mi[3]!, 10);
    if (mo < 1 || mo > 12 || d < 1 || d > 31) return null;
    const dt = new Date(y, mo - 1, d);
    return Number.isNaN(dt.getTime()) ? null : dt;
  }
  const md = s.match(dmy);
  if (md) {
    const day = parseInt(md[1]!, 10);
    const month = parseInt(md[2]!, 10);
    const yy =
      md[3]!.length === 2
        ? parseInt(md[3]!, 10) < 50
          ? 2000 + parseInt(md[3]!, 10)
          : 1900 + parseInt(md[3]!, 10)
        : parseInt(md[3]!, 10);
    if (Number.isNaN(yy) || month < 1 || month > 12 || day < 1 || day > 31) return null;
    const dt = new Date(yy, month - 1, day);
    return Number.isNaN(dt.getTime()) ? null : dt;
  }
  return null;
}

function parseNumericCell(raw: string | null | undefined): number | null {
  const s = (raw ?? '').trim().replace(/\s/g, '').replace(',', '.');
  if (s === '') return null;
  const n = parseFloat(s);
  return Number.isNaN(n) ? null : n;
}

export function aggregateSupportForMonth(
  support: SourceDataResult | null,
  year: number,
  month: number,
  displayCurrency: CurrencySymbol
): { total: number; byTitle: DonationTitleTotal[]; count: number } {
  if (!support?.rows?.length) return { total: 0, byTitle: [], count: 0 };
  const headers = support.headers ?? [];
  const dateH = headers.find((h) => /^date$/i.test(h)) ?? null;
  const titleH = headers.find((h) => /^title$/i.test(h)) ?? null;
  const amountGbpH = headers.find((h) => /^amount\s*gbp$/i.test(h)) ?? null;
  const ignoreH = headers.find((h) => /^soutien_ignorer$/i.test(h)) ?? null;
  if (!dateH || !amountGbpH) return { total: 0, byTitle: [], count: 0 };

  const byTitleMap = new Map<string, number>();
  let total = 0;
  let count = 0;

  for (const row of support.rows) {
    if (isRowIgnoredForSoutienTotals(row, ignoreH)) continue;
    const d = parseDateFromCell(row[dateH] ?? '');
    if (!d || d.getFullYear() !== year || d.getMonth() + 1 !== month) continue;
    const gbp = parseNumericCell(row[amountGbpH]);
    if (gbp === null || Math.abs(gbp) < BUDGET_PROGRESS_MIN_GBP) continue;
    const display = convertMovementsToDisplayCurrency(gbp, displayCurrency);
    total += display;
    count += 1;
    const title = (titleH ? row[titleH] : '')?.trim() || '—';
    byTitleMap.set(title, (byTitleMap.get(title) ?? 0) + display);
  }

  const byTitle = [...byTitleMap.entries()]
    .map(([title, amount]) => ({ title, amount }))
    .sort((a, b) => Math.abs(b.amount) - Math.abs(a.amount))
    .slice(0, MAX_DONATION_TITLES);

  return { total, byTitle, count };
}

function buildInsights(
  expenseRows: BudgetProgressRow[],
  incomeRows: BudgetProgressRow[],
  elapsed: number
): { positives: MonthlyInsight[]; vigilance: MonthlyInsight[] } {
  const elapsedPct = Math.round(elapsed * 100);
  const positives: MonthlyInsight[] = [];
  const vigilance: MonthlyInsight[] = [];

  const consider = (row: BudgetProgressRow, side: 'expense' | 'income') => {
    const budget = Math.abs(row.budget);
    const actual = Math.abs(row.actual);
    if (budget < BUDGET_PROGRESS_MIN_GBP) return;
    const ratio = budgetConsumptionRatio(actual, budget);
    if (ratio === null) return;
    const remaining = Math.max(0, budget - actual);
    const over = Math.max(0, actual - budget);
    const pct = Math.round(ratio * 100);
    const base = {
      side,
      type: row.type,
      actual,
      budget,
      remaining,
      over,
      pct,
      elapsedPct,
    };

    if (side === 'expense') {
      if (actual > budget) {
        vigilance.push({ ...base, kind: 'overBudget' });
      } else if (elapsed > 0.05 && ratio > elapsed * PACE_AHEAD_FACTOR) {
        vigilance.push({ ...base, kind: 'aheadPace' });
      } else if (elapsed > 0.15 && ratio < elapsed * PACE_UNDER_FACTOR && remaining > 0) {
        positives.push({ ...base, kind: 'underPace' });
      } else if (remaining > budget * 0.2 && ratio < 0.7) {
        positives.push({ ...base, kind: 'underBudget' });
      }
    } else {
      // Income: over target or ahead of pace = positive; behind pace = vigilance
      if (actual > budget) {
        positives.push({ ...base, kind: 'underBudget' });
      } else if (elapsed > 0.15 && ratio > elapsed * PACE_AHEAD_FACTOR) {
        positives.push({ ...base, kind: 'underPace' });
      } else if (elapsed > 0.3 && ratio < elapsed * PACE_UNDER_FACTOR) {
        vigilance.push({ ...base, kind: 'aheadPace' });
      }
    }
  };

  for (const row of expenseRows) consider(row, 'expense');
  for (const row of incomeRows) consider(row, 'income');

  const severity = (i: MonthlyInsight) =>
    i.kind === 'overBudget' ? i.over : i.kind === 'aheadPace' ? i.pct : i.remaining;

  positives.sort((a, b) => severity(b) - severity(a));
  vigilance.sort((a, b) => severity(b) - severity(a));

  return {
    positives: positives.slice(0, MAX_INSIGHTS),
    vigilance: vigilance.slice(0, MAX_INSIGHTS),
  };
}

export function buildMonthlyOverviewSummary(params: {
  monthKey: string;
  monthlyTotal: MonthlyTotalDto | null;
  displayCurrency: CurrencySymbol;
  support: SourceDataResult | null;
  now?: Date;
}): MonthlyOverviewSummary {
  const { monthKey, monthlyTotal, displayCurrency, support, now = new Date() } = params;
  const parsed = parseMonthKey(monthKey) ?? {
    year: now.getFullYear(),
    month: now.getMonth() + 1,
  };
  const { year, month } = parsed;
  const snap = getYearSnapshot(year);
  const hasBudgetSnapshot = Boolean(snap);
  const elapsed = monthElapsedFraction(year, month, now);

  const byTypeSortiesRaw = monthlyTotal?.byTypeSorties ?? {};
  const byTypeEntréesRaw = monthlyTotal?.byTypeEntrées ?? {};

  const byTypeSorties: Record<string, number> = {};
  const byTypeEntrées: Record<string, number> = {};
  for (const [k, v] of Object.entries(byTypeSortiesRaw)) {
    byTypeSorties[k] = convertMovementsToDisplayCurrency(v, displayCurrency);
  }
  for (const [k, v] of Object.entries(byTypeEntréesRaw)) {
    byTypeEntrées[k] = convertMovementsToDisplayCurrency(v, displayCurrency);
  }

  const entries = convertMovementsToDisplayCurrency(monthlyTotal?.entrées ?? 0, displayCurrency);
  const exits = convertMovementsToDisplayCurrency(monthlyTotal?.sorties ?? 0, displayCurrency);

  let expenseRows: BudgetProgressRow[] = [];
  let incomeRows: BudgetProgressRow[] = [];
  if (snap) {
    const built = buildBudgetProgressRowsFromSnapshot(
      snap,
      year,
      displayCurrency,
      byTypeSorties,
      byTypeEntrées
    );
    expenseRows = built.expenses;
    incomeRows = built.income;
  }

  const expenseBudget = expenseRows.reduce((s, r) => s + Math.abs(r.budget), 0);
  const expenseActual = expenseRows.reduce((s, r) => s + Math.abs(r.actual), 0);
  const incomeBudget = incomeRows.reduce((s, r) => s + Math.abs(r.budget), 0);
  const incomeActual = incomeRows.reduce((s, r) => s + Math.abs(r.actual), 0);

  const { positives, vigilance } = buildInsights(expenseRows, incomeRows, elapsed);
  const donations = aggregateSupportForMonth(support, year, month, displayCurrency);

  return {
    year,
    month,
    monthKey,
    hasBudgetSnapshot,
    monthElapsed: elapsed,
    entries,
    exits,
    net: entries - exits,
    expenseBudget,
    expenseActual,
    incomeBudget,
    incomeActual,
    expenseRows,
    incomeRows,
    positives,
    vigilance,
    donationsTotal: donations.total,
    donationsByTitle: donations.byTitle,
    donationCount: donations.count,
  };
}
