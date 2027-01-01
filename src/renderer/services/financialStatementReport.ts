/**
 * Données du bilan exportable : suivi budget vs réel + comparaison soldes
 * (1er janvier de l’année vs 1er du mois en cours).
 */

import { loadRecognisedAccountsFromStorage } from '../constants/recognisedAccountsStorage';
import {
  ACCOUNT_CODE_TO_CURRENCY,
  getBalanceCodeForSettingsAccountName,
  getDisplayNameForAccountCode,
  type AccountFiatCurrency,
  type BalanceRow,
} from './AccountBalanceCSVService';
import {
  convertToAxisCurrency,
  type CurrencySymbol,
} from './EffectiveExchangeRates';
import {
  buildAnnualBudgetTrackingSummary,
  type AnnualBudgetTrackingSummary,
  type BudgetTrackingCategory,
} from './annualBudgetTracking';

const ZERO_EPS = 0.005;

export function isBilanLineCompletelyZero(forecastGbp: number, actualGbp: number): boolean {
  return Math.abs(forecastGbp) < ZERO_EPS && Math.abs(actualGbp) < ZERO_EPS;
}

/** Retire les lignes (et catégories vides) entièrement à zéro du détail bilan. Totaux inchangés. */
export function filterBilanCategoriesHideZeros(
  categories: BudgetTrackingCategory[]
): BudgetTrackingCategory[] {
  return categories
    .map((cat) => ({
      ...cat,
      lines: cat.lines.filter(
        (line) => !isBilanLineCompletelyZero(line.forecastGbp, line.actualGbp)
      ),
    }))
    .filter(
      (cat) =>
        cat.lines.length > 0 || !isBilanLineCompletelyZero(cat.forecastGbp, cat.actualGbp)
    );
}

/** Fin de période soldes : année révolue → 1er janv. N+1 ; sinon → 1er du mois en cours. */
export type AccountsEndKind = 'year_end' | 'current_month';

export type AccountBalanceComparisonRow = {
  code: string;
  label: string;
  startGbp: number | null;
  endGbp: number | null;
  deltaGbp: number | null;
};

export type AccountBalancesComparison = {
  startTarget: Date;
  endTarget: Date;
  endKind: AccountsEndKind;
  startDate: Date | null;
  endDate: Date | null;
  rows: AccountBalanceComparisonRow[];
  totalStartGbp: number | null;
  totalEndGbp: number | null;
  totalDeltaGbp: number | null;
};

/**
 * Cible de fin pour l’état des comptes :
 * - année strictement antérieure à l’année civile courante → 1er janvier N+1 ;
 * - sinon → 1er du mois calendaire en cours.
 */
export function resolveAccountsEndTarget(
  year: number,
  now: Date = new Date()
): { target: Date; kind: AccountsEndKind } {
  if (year < now.getFullYear()) {
    return {
      target: new Date(year + 1, 0, 1),
      kind: 'year_end',
    };
  }
  return {
    target: new Date(now.getFullYear(), now.getMonth(), 1),
    kind: 'current_month',
  };
}

export type FinancialStatementReport = {
  year: number;
  generatedAt: Date;
  bilan: AnnualBudgetTrackingSummary;
  accounts: AccountBalancesComparison;
};

function fiatSymbolForCode(
  accountCode: string,
  fiatByCode: Map<string, AccountFiatCurrency>
): CurrencySymbol {
  const fiat = fiatByCode.get(accountCode);
  const currencyStr = fiat
    ? fiat === 'GBP'
      ? '£'
      : fiat === 'CHF'
        ? 'CHF'
        : '€'
    : ACCOUNT_CODE_TO_CURRENCY[accountCode] ?? '£';
  return currencyStr === '€' ? '€' : currencyStr === 'CHF' ? 'CHF' : '£';
}

function buildFiatByCodeMap(): Map<string, AccountFiatCurrency> {
  const entries = loadRecognisedAccountsFromStorage();
  const fiatByCode = new Map<string, AccountFiatCurrency>();
  for (const e of entries) {
    const c = getBalanceCodeForSettingsAccountName(e.name);
    if (c) fiatByCode.set(c, e.currency);
  }
  return fiatByCode;
}

/** Convertit les soldes d’une ligne AccountBalance en GBP (somme par compte). */
export function balancesRowToGbpByCode(
  row: BalanceRow | null | undefined
): Map<string, number> {
  const out = new Map<string, number>();
  if (!row?.balances) return out;
  const fiatByCode = buildFiatByCodeMap();
  for (const [accountCode, amount] of Object.entries(row.balances)) {
    const currency = fiatSymbolForCode(accountCode, fiatByCode);
    const gbp = convertToAxisCurrency(Number(amount), currency, '£');
    if (Number.isFinite(gbp)) out.set(accountCode, gbp);
  }
  return out;
}

export function sumBalancesGbp(byCode: Map<string, number>): number | null {
  if (byCode.size === 0) return null;
  let total = 0;
  for (const v of byCode.values()) total += v;
  return Number.isFinite(total) ? total : null;
}

export function buildAccountBalancesComparison(params: {
  startRow: BalanceRow | null;
  endRow: BalanceRow | null;
  startTarget: Date;
  endTarget: Date;
  endKind: AccountsEndKind;
}): AccountBalancesComparison {
  const { startRow, endRow, startTarget, endTarget, endKind } = params;
  const startByCode = balancesRowToGbpByCode(startRow);
  const endByCode = balancesRowToGbpByCode(endRow);

  const recognisedNames = loadRecognisedAccountsFromStorage().map((e) => e.name);
  const codes = new Set<string>([...startByCode.keys(), ...endByCode.keys()]);
  const sortedCodes = Array.from(codes).sort((a, b) => {
    const la = getDisplayNameForAccountCode(a, recognisedNames);
    const lb = getDisplayNameForAccountCode(b, recognisedNames);
    return la.localeCompare(lb, undefined, { sensitivity: 'base' });
  });

  const rows: AccountBalanceComparisonRow[] = sortedCodes.map((code) => {
    const startGbp = startByCode.has(code) ? (startByCode.get(code) as number) : null;
    const endGbp = endByCode.has(code) ? (endByCode.get(code) as number) : null;
    const deltaGbp = startGbp != null && endGbp != null ? endGbp - startGbp : null;
    return {
      code,
      label: getDisplayNameForAccountCode(code, recognisedNames),
      startGbp,
      endGbp,
      deltaGbp,
    };
  });

  const totalStartGbp = sumBalancesGbp(startByCode);
  const totalEndGbp = sumBalancesGbp(endByCode);
  const totalDeltaGbp =
    totalStartGbp != null && totalEndGbp != null ? totalEndGbp - totalStartGbp : null;

  return {
    startTarget,
    endTarget,
    endKind,
    startDate: startRow?.date ?? null,
    endDate: endRow?.date ?? null,
    rows,
    totalStartGbp,
    totalEndGbp,
    totalDeltaGbp,
  };
}

export function buildFinancialStatementReport(params: {
  year: number;
  byType: Record<string, number>;
  bankBalanceJan1Gbp: number | null;
  startRow: BalanceRow | null;
  endRow: BalanceRow | null;
  startTarget: Date;
  endTarget: Date;
  endKind: AccountsEndKind;
  generatedAt?: Date;
}): FinancialStatementReport {
  const {
    year,
    byType,
    bankBalanceJan1Gbp,
    startRow,
    endRow,
    startTarget,
    endTarget,
    endKind,
    generatedAt = new Date(),
  } = params;

  const bilan = buildAnnualBudgetTrackingSummary({
    year,
    byType,
    bankBalanceJan1Gbp,
  });

  const accounts = buildAccountBalancesComparison({
    startRow,
    endRow,
    startTarget,
    endTarget,
    endKind,
  });

  return { year, generatedAt, bilan, accounts };
}
