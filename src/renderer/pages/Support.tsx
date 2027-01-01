/// <reference path="../vite-env.d.ts" />
import React, { useState, useEffect, useMemo, useCallback, useRef } from 'react';
import { Trans, useTranslation } from 'react-i18next';
import { Link } from 'react-router-dom';
import { startOfMonth, endOfMonth, startOfYear, endOfYear } from 'date-fns';
import {
  SourceDataCSVService,
  type SourceDataResult,
  SOURCE_DATA_PATH,
  normalizeOrderAndIndex,
  stripSourceColumnFromSourceData,
  stripAccountColumnFromSupportData,
} from '../services/SourceDataCSVService';
import { SupportDataCSVService, SUPPORT_DATA_CSV_PATH } from '../services/SupportDataCSVService';
import { EXCLUDE_ANOMALY_COLUMN } from '../services/AnomalyDetectionService';
import { canonicalAccountFromSource, accountLabelFromSource } from '../constants/accountSourceLabels';
import { formatDateDDMMYYYY, formatEur, formatGbp, formatAmountGbpForCsv, formatCurrency } from '../utils/format';
import {
  amountToGbp,
  convertToAxisCurrency,
  type CurrencySymbol,
} from '../services/EffectiveExchangeRates';
import {
  coerceDisplayCurrency,
  displayCurrencyOptionsFromWorking,
} from '../utils/displayCurrencyOptions';
import { persistDisplayCurrencyPref } from '../services/displayCurrenciesProfileService';
import { axisSymbolToCurrencyCode, isAmountIndicatorHeader } from '@/shared/workingCurrencies';
import { getUiMessageTone, uiMessageClass } from '../utils/uiMessageTone';
import {
  TRANSACTION_SOURCE_COLUMN,
  TRANSACTION_SOURCE_VALUE_FILE,
  TRANSACTION_SOURCE_VALUE_MANUAL,
  isManualTransactionSourceValue,
} from '@/shared/transactionRowSource';
import { SOUTIEN_IGNORE_COLUMN, isRowIgnoredForSoutienTotals } from '@/shared/soutienIgnoreColumn';
import { TRANSACTION_PROJET_COLUMN } from '@/shared/transactionsImportCore';
import {
  readSoutienBlocksFromStorage,
  writeSoutienBlocksToStorage,
} from '../constants/soutienBlocksStorage';
import {
  readSupportBridgeEnabledFromStorage,
  SUPPORT_BRIDGE_CHANGED_EVENT,
} from '../constants/supportBridgeStorage';
import {
  clampSoutienDateRange,
  readSoutienDateRangeFromStorage,
  readSoutienFullYearsFromStorage,
  writeSoutienDateRangeToStorage,
  writeSoutienFullYearsToStorage,
} from '../constants/soutienDateRangeStorage';
import {
  readSoutienTitleCombineFromStorage,
  writeSoutienTitleCombineToStorage,
  rebalanceTitleCombineGroups,
  type SoutienTitleCombineGroup,
  type SoutienTitleCombinePersisted,
} from '../constants/soutienTitleCombineGroupsStorage';
import {
  buildTitleColumnFilterValues,
  expandTitleColumnFilterSelection,
  parseTitleCombineFilterKey,
  titleCombineGroupDisplayLabel,
} from '@/shared/soutienTitleCombine';
import {
  buildProjectColumnFilterValues,
  expandProjectColumnFilterSelection,
  parseProjectSubtotalFilterKey,
  projectSubtotalGroupDisplayLabel,
  PROJECT_FILTER_NO_PROJECT_KEY,
} from '@/shared/soutienProjectSubtotals';
import {
  readSoutienProjectSubtotalFromStorage,
  writeSoutienProjectSubtotalToStorage,
  updateProjectSubtotalGroupKeys,
  type SoutienProjectSubtotalGroup,
  type SoutienProjectSubtotalPersisted,
} from '../constants/soutienProjectSubtotalGroupsStorage';
import { useProjectsFromStorage } from '../hooks/useProjectsFromStorage';
import { projetLabelForId, projetBackgroundStyle } from '../constants/projectsStorage';
import { ProjetDisplayCell, ProjetSelectCell } from '../components/ProjetColumnCells';
import DateRangeSlider from '../components/Common/DateRangeSlider';
import ColumnValueFilter from '../components/Common/ColumnValueFilter';
import {
  filterRowsByColumnValues,
  hasAnyColumnValueFilter,
  uniqueValuesForColumn,
  type ColumnValueFilters,
} from '../utils/columnValueFilters';
import {
  getSuggestions,
  getDateSuggestionsForMonth,
  completeDateForMonth,
} from '../services/SuggestInputService';
import SupportImportPrepSection from '../components/SupportImportPrepSection';
import ImportWizardPastePanel from '../components/ImportWizardPastePanel';
import HelpInfoDialog, { HelpInfoButton } from '../components/HelpInfoDialog';
import { useSupportImportPrepWizard } from '../hooks/useSupportImportPrepWizard';
import {
  buildSupportExistingSignatures,
  type SupportImportDraft,
} from '../services/supportImportWizardService';
import { supportImportFile } from '@/shared/dataPaths';

type DraftFields = {
  date: string;
  title: string;
  amount: string;
  currency: string;
  projet: string;
};

const DISPLAY_CURRENCY_STORAGE_KEY = 'support-display-currency';
const SUPPORT_IMPORT_MODULE_EXPANDED_KEY = 'support-import-module-expanded';

function readSupportImportModuleExpanded(): boolean {
  try {
    const v = localStorage.getItem(SUPPORT_IMPORT_MODULE_EXPANDED_KEY);
    if (v === 'false') return false;
    if (v === 'true') return true;
  } catch {
    /* ignore */
  }
  return true;
}

function readStoredDisplayCurrency(): CurrencySymbol {
  try {
    return coerceDisplayCurrency(localStorage.getItem(DISPLAY_CURRENCY_STORAGE_KEY));
  } catch {
    return coerceDisplayCurrency(null);
  }
}

/** Mois YYYY-MM déduit de la saisie date (sinon mois courant) pour les suggestions de date. */
function inferMonthKeyFromDateDraft(raw: string): string {
  const s = (raw ?? '').trim();
  const dmy = /^(\d{1,2})[./](\d{1,2})(?:[./](\d{2,4}))?/.exec(s);
  if (dmy) {
    const month = parseInt(dmy[2], 10);
    let year = dmy[3] ? parseInt(dmy[3], 10) : new Date().getFullYear();
    if (year < 100) year += 2000;
    if (month >= 1 && month <= 12) {
      return `${year}-${String(month).padStart(2, '0')}`;
    }
  }
  const iso = /^(\d{4})-(\d{2})/.exec(s);
  if (iso) return `${iso[1]}-${iso[2]}`;
  const now = new Date();
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}`;
}

function mergeDateSuggestionValues(
  fromRows: ReturnType<typeof getSuggestions>,
  fromMonth: string[],
  limit: number = 10
): string[] {
  const seen = new Set<string>();
  const out: string[] = [];
  for (const s of fromRows) {
    if (seen.has(s.value)) continue;
    seen.add(s.value);
    out.push(s.value);
  }
  for (const d of fromMonth) {
    if (seen.has(d)) continue;
    seen.add(d);
    out.push(d);
  }
  return out.slice(0, limit);
}

function focusNextSupportDraftInput(current: HTMLInputElement) {
  setTimeout(() => {
    const form = current.closest('[data-support-add-form]');
    const inputs = form?.querySelectorAll<HTMLInputElement>('input:not([disabled])');
    if (!inputs) return;
    const idx = Array.from(inputs).indexOf(current);
    inputs[idx + 1]?.focus();
  }, 0);
}

/** Parse une cellule date (ISO, JJ/MM/AAAA, JJ.MM.AAAA, JJ.MM.AA) → Date locale ou null. */
function parseDateFromCell(raw: string): Date | null {
  const s = (raw ?? '').trim();
  if (!s) return null;
  const iso = /^(\d{4})-(\d{2})-(\d{2})/;
  const dmy = /^(\d{1,2})[./](\d{1,2})[./](\d{4}|\d{2})/;
  const mi = s.match(iso);
  if (mi) {
    const y = parseInt(mi[1], 10);
    const m = parseInt(mi[2], 10);
    const d = parseInt(mi[3], 10);
    if (m < 1 || m > 12 || d < 1 || d > 31) return null;
    const dt = new Date(y, m - 1, d);
    return Number.isNaN(dt.getTime()) ? null : dt;
  }
  const md = s.match(dmy);
  if (md) {
    const day = parseInt(md[1], 10);
    const month = parseInt(md[2], 10);
    const yy =
      md[3].length === 2
        ? parseInt(md[3], 10) < 50
          ? 2000 + parseInt(md[3], 10)
          : 1900 + parseInt(md[3], 10)
        : parseInt(md[3], 10);
    if (Number.isNaN(yy) || month < 1 || month > 12 || day < 1 || day > 31) return null;
    const dt = new Date(yy, month - 1, day);
    return Number.isNaN(dt.getTime()) ? null : dt;
  }
  return null;
}

/** Snap une plage d’indices mois aux années civiles couvertes. */
function snapRangeIndicesToFullYears(ds: Date[], range: [number, number]): [number, number] {
  if (ds.length === 0) return range;
  const lo = Math.min(range[0], range[1]);
  const hi = Math.max(range[0], range[1]);
  const startTs = startOfYear(ds[lo] ?? ds[0]!).getTime();
  const endTs = endOfYear(ds[hi] ?? ds[ds.length - 1]!).getTime();
  let startIdx = ds.findIndex((d) => d.getTime() >= startTs);
  if (startIdx === -1) startIdx = ds.length - 1;
  let endIdx = 0;
  for (let i = 0; i < ds.length; i++) {
    if (ds[i]!.getTime() <= endTs) endIdx = i;
  }
  if (startIdx > endIdx) endIdx = startIdx;
  return [startIdx, endIdx];
}

function parseNumericCell(raw: string | null | undefined): number | null {
  const s = (raw ?? '').trim().replace(/\s/g, '').replace(',', '.');
  if (s === '') return null;
  const n = parseFloat(s);
  return Number.isNaN(n) ? null : n;
}

function currencyCodeToSymbol(currency: string | null | undefined): CurrencySymbol | null {
  const code = (currency ?? '').trim().toUpperCase();
  if (code === 'GBP') return '£';
  if (code === 'EUR') return '€';
  if (code === 'CHF') return 'CHF';
  return null;
}

function formatDisplayAmount(amount: number, displayCurrency: CurrencySymbol): string {
  return formatCurrency(amount, displayCurrency);
}

function getDisplayCurrencyCode(displayCurrency: CurrencySymbol): string {
  return axisSymbolToCurrencyCode(displayCurrency);
}

function getSupportRowDisplayAmount(
  row: Record<string, string>,
  displayCurrency: CurrencySymbol,
  amountHeader: string | null,
  currencyHeader: string | null,
  amountGbpHeader: string | null
): number | null {
  const amount = amountHeader ? parseNumericCell(row[amountHeader]) : null;
  const amountGbp = amountGbpHeader ? parseNumericCell(row[amountGbpHeader]) : null;
  const nativeCurrency = currencyCodeToSymbol(currencyHeader ? row[currencyHeader] : '');

  if (nativeCurrency === displayCurrency && amount !== null) return amount;
  if (displayCurrency === '£' && amountGbp !== null) return amountGbp;
  if (nativeCurrency && amount !== null) return convertToAxisCurrency(amount, nativeCurrency, displayCurrency);
  if (amountGbp !== null) return convertToAxisCurrency(amountGbp, '£', displayCurrency);
  return null;
}

function sumDisplayAmountForRows(
  rows: Record<string, string>[],
  displayCurrency: CurrencySymbol,
  amountHeader: string | null,
  currencyHeader: string | null,
  amountGbpHeader: string | null
): number | null {
  if (!amountHeader && !amountGbpHeader) return null;
  let total = 0;
  let any = false;
  for (const row of rows) {
    const amount = getSupportRowDisplayAmount(row, displayCurrency, amountHeader, currencyHeader, amountGbpHeader);
    if (amount !== null) {
      total += amount;
      any = true;
    }
  }
  return any ? total : 0;
}

/** Clé interne pour les lignes sans libellé (affichage traduit via `support.untitled`). */
const UNTITLED_TITLE_KEY = '(Sans titre)';

/** Sommes dans la devise d'affichage regroupées par libellé (colonne TITLE), pour les lignes données. */
function aggregateDisplayAmountByTitle(
  rows: Record<string, string>[],
  titleHeader: string,
  displayCurrency: CurrencySymbol,
  amountHeader: string | null,
  currencyHeader: string | null,
  amountGbpHeader: string | null
): { title: string; totalAmount: number }[] {
  const map = new Map<string, number>();
  for (const row of rows) {
    const rawTitle = (row[titleHeader] ?? '').trim();
    const key = rawTitle || UNTITLED_TITLE_KEY;
    const amount = getSupportRowDisplayAmount(row, displayCurrency, amountHeader, currencyHeader, amountGbpHeader);
    if (amount === null) continue;
    map.set(key, (map.get(key) ?? 0) + amount);
  }
  return [...map.entries()]
    .map(([title, totalAmount]) => ({ title, totalAmount }))
    .sort((a, b) => a.title.localeCompare(b.title, undefined, { sensitivity: 'base' }));
}

type SoutienTitleTotalDisplayRow = {
  rowKey: string;
  displayTitle: string;
  /** Détail sous le libellé (ex. titres d’origine pour une ligne combinée). */
  detail?: string;
  totalAmount: number;
};

/** Applique les regroupements : chaque titre n’apparaît que dans un groupe au plus ; le reste reste ligne à ligne. */
function buildTitleTotalsDisplayRows(
  base: { title: string; totalAmount: number }[],
  applyCombine: boolean,
  groups: SoutienTitleCombineGroup[],
  labelFor: (title: string) => string = (x) => x
): SoutienTitleTotalDisplayRow[] {
  if (!applyCombine || !groups.length) {
    return base.map((x) => ({
      rowKey: `raw:${x.title}`,
      displayTitle: labelFor(x.title),
      totalAmount: x.totalAmount,
    }));
  }

  const amountByTitle = new Map(base.map((x) => [x.title, x.totalAmount]));
  const consumed = new Set<string>();
  const out: SoutienTitleTotalDisplayRow[] = [];

  for (const g of groups) {
    const titles = g.titles.map((t) => t.trim()).filter(Boolean);
    if (!titles.length) continue;

    let sum = 0;
    const matched: string[] = [];
    for (const t of titles) {
      if (!amountByTitle.has(t)) continue;
      sum += amountByTitle.get(t)!;
      consumed.add(t);
      matched.push(t);
    }

    if (!matched.length) continue;

    const label = (g.label ?? '').trim() || matched.map(labelFor).join(' + ');
    out.push({
      rowKey: `combine:${g.id}`,
      displayTitle: label,
      detail: matched.map(labelFor).join(' + '),
      totalAmount: sum,
    });
  }

  for (const x of base) {
    if (!consumed.has(x.title)) {
      out.push({
        rowKey: `raw:${x.title}`,
        displayTitle: labelFor(x.title),
        totalAmount: x.totalAmount,
      });
    }
  }

  return out;
}

function newTitleCombineGroupId(): string {
  return `tcg-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
}

function newProjectSubtotalGroupId(): string {
  return `psg-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
}

type ProjectTotalRow = {
  projectKey: string;
  displayName: string;
  color: string | null;
  totalAmount: number;
};

type ProjectSubtotalDisplayRow = {
  rowKey: string;
  displayLabel: string;
  detail: string;
  totalAmount: number;
};

/**
 * Construit les lignes de sous-total à afficher après les projets et avant le total général.
 * Les lignes projets restent inchangées ; chaque sous-total additionne les projets sélectionnés.
 */
function buildProjectSubtotalDisplayRows(
  base: ProjectTotalRow[],
  applySubtotals: boolean,
  groups: SoutienProjectSubtotalGroup[]
): ProjectSubtotalDisplayRow[] {
  if (!applySubtotals || !groups.length) return [];

  const amountByKey = new Map(base.map((x) => [x.projectKey, x.totalAmount]));
  const nameByKey = new Map(base.map((x) => [x.projectKey, x.displayName]));
  const out: ProjectSubtotalDisplayRow[] = [];

  for (const g of groups) {
    const keys = g.projectKeys.map((t) => t.trim()).filter(Boolean);
    if (!keys.length) continue;

    let sum = 0;
    const matchedNames: string[] = [];
    for (const k of keys) {
      if (!amountByKey.has(k)) continue;
      sum += amountByKey.get(k)!;
      matchedNames.push(nameByKey.get(k) ?? k);
    }

    if (!matchedNames.length) continue;

    const label = (g.label ?? '').trim() || matchedNames.join(' + ');
    out.push({
      rowKey: `subtotal:${g.id}`,
      displayLabel: label,
      detail: matchedNames.join(' + '),
      totalAmount: sum,
    });
  }

  return out;
}

/** Sommes dans la devise d'affichage regroupées par PROJET (`__sans_projet__` si cellule vide). */
function aggregateDisplayAmountByProject(
  rows: Record<string, string>[],
  projetHeader: string,
  displayCurrency: CurrencySymbol,
  amountHeader: string | null,
  currencyHeader: string | null,
  amountGbpHeader: string | null
): { projectKey: string; totalAmount: number }[] {
  const map = new Map<string, number>();
  for (const row of rows) {
    const pid = (row[projetHeader] ?? '').trim();
    const key = pid || '__sans_projet__';
    const amount = getSupportRowDisplayAmount(row, displayCurrency, amountHeader, currencyHeader, amountGbpHeader);
    if (amount === null) continue;
    map.set(key, (map.get(key) ?? 0) + amount);
  }
  return [...map.entries()].map(([projectKey, totalAmount]) => ({ projectKey, totalAmount }));
}

function soutienCellDisplay(
  header: string,
  raw: string,
  row: Record<string, string>,
  displayCurrency: CurrencySymbol,
  amountHeader: string | null,
  currencyHeader: string | null,
  amountGbpHeader: string | null
): React.ReactNode {
  const isDateColumn = /date/i.test(header);
  const isAmountColumn = /^amount$/i.test(header);
  const isCurrencyColumn = /^currency$/i.test(header);
  const isAmountGbpColumn = /^amount\s*gbp$/i.test(header);
  const isAccountColumn = /^account$/i.test(header) || /compte/i.test(header);
  const isSourceCol = /^source$/i.test(header);
  const nativeCurrency = currencyCodeToSymbol(currencyHeader ? row[currencyHeader] : '');
  const nativeAmount = amountHeader ? parseNumericCell(row[amountHeader]) : null;
  if (isDateColumn) return formatDateDDMMYYYY(raw);
  if (isAmountColumn) {
    return nativeCurrency && nativeAmount !== null ? formatDisplayAmount(nativeAmount, nativeCurrency) : formatEur(raw);
  }
  if (isCurrencyColumn) return (raw ?? '').trim().toUpperCase();
  if (isAmountGbpColumn) {
    const amount = getSupportRowDisplayAmount(row, displayCurrency, amountHeader, currencyHeader, amountGbpHeader);
    return amount === null ? formatGbp(raw) : formatDisplayAmount(amount, displayCurrency);
  }
  if (isAccountColumn) return accountLabelFromSource(raw) || raw;
  if (isSourceCol) return raw || TRANSACTION_SOURCE_VALUE_FILE;
  return raw;
}

function displaySupportHeaderLabel(header: string, displayCurrency: CurrencySymbol): string {
  if (isAmountIndicatorHeader(header)) return `AMOUNT ${getDisplayCurrencyCode(displayCurrency)}`;
  return header;
}

function getCompareValue(header: string, raw: string): number | string {
  const s = (raw ?? '').trim();
  if (s === '') {
    if (/date/i.test(header) || /^amount$|^currency$|^amount\s*gbp$/i.test(header)) return Infinity;
    if (/^index$/i.test(header)) return Infinity;
    return '';
  }
  if (/^index$/i.test(header)) {
    const n = parseInt(s.replace(/\s/g, ''), 10);
    return Number.isNaN(n) ? s : n;
  }
  if (/date/i.test(header)) {
    const iso = /^(\d{4})-(\d{2})-(\d{2})/;
    const dmy = /^(\d{1,2})[./](\d{1,2})[./](\d{4}|\d{2})/;
    let y: number, m: number, d: number;
    const mi = s.match(iso);
    if (mi) {
      y = parseInt(mi[1], 10);
      m = parseInt(mi[2], 10);
      d = parseInt(mi[3], 10);
    } else {
      const md = s.match(dmy);
      if (md) {
        d = parseInt(md[1], 10);
        m = parseInt(md[2], 10);
        const yy = md[3].length === 2 ? (parseInt(md[3], 10) < 50 ? 2000 + parseInt(md[3], 10) : 1900 + parseInt(md[3], 10)) : parseInt(md[3], 10);
        y = yy;
      } else return s;
    }
    return y * 10000 + m * 100 + d;
  }
  if (/^amount$|^currency$|^amount\s*gbp$/i.test(header)) {
    const n = parseFloat(s.replace(/\s/g, '').replace(',', '.'));
    return Number.isNaN(n) ? s : n;
  }
  if (/^account$/i.test(header) || /compte/i.test(header)) {
    return canonicalAccountFromSource(s).toLowerCase() || s.toLowerCase();
  }
  return s.toLowerCase();
}

function filterSupportRowsBySearch(
  rows: Record<string, string>[],
  filterText: string,
  filterColumn: string,
  headers: string[] | undefined
): Record<string, string>[] {
  const q = filterText.trim().toLowerCase();
  if (!q) return rows;
  const cols =
    filterColumn === '__all__'
      ? (headers ?? []).filter((h) => h !== EXCLUDE_ANOMALY_COLUMN && !/^index$/i.test(h))
      : [filterColumn];
  return rows.filter((row) => cols.some((h) => (row[h] ?? '').toLowerCase().includes(q)));
}

function sortSupportRows(
  rows: Record<string, string>[],
  sortColumn: string | null,
  sortDirection: 'asc' | 'desc',
  headers: string[] | undefined
): Record<string, string>[] {
  if (!sortColumn || !headers?.includes(sortColumn)) return rows;
  return [...rows].sort((a, b) => {
    const va = getCompareValue(sortColumn, a[sortColumn] ?? '');
    const vb = getCompareValue(sortColumn, b[sortColumn] ?? '');
    const na = typeof va === 'number';
    const nb = typeof vb === 'number';
    let cmp: number;
    if (na && nb) cmp = (va as number) - (vb as number);
    else if (na) cmp = -1;
    else if (nb) cmp = 1;
    else cmp = String(va).localeCompare(String(vb), undefined, { sensitivity: 'base' });
    return sortDirection === 'asc' ? cmp : -cmp;
  });
}

function ensureHeadersForWrite(headersIn: string[]): string[] {
  let headers = [...headersIn];
  if (!headers.some((h) => /^source$/i.test(h))) {
    const typeIdx = headers.findIndex((h) => /^type$/i.test(h));
    const insertAt = typeIdx >= 0 ? typeIdx + 1 : headers.length;
    headers = [...headers.slice(0, insertAt), TRANSACTION_SOURCE_COLUMN, ...headers.slice(insertAt)];
  }
  if (!headers.includes(EXCLUDE_ANOMALY_COLUMN)) {
    headers = [...headers, EXCLUDE_ANOMALY_COLUMN];
  }
  if (!headers.some((h) => /^soutien_ignorer$/i.test(h))) {
    headers = [...headers, SOUTIEN_IGNORE_COLUMN];
  }
  if (!headers.some((h) => /^projet$/i.test(h))) {
    const typeIdx = headers.findIndex((h) => /^type$/i.test(h));
    const insertAt = typeIdx >= 0 ? typeIdx + 1 : headers.length;
    headers = [...headers.slice(0, insertAt), TRANSACTION_PROJET_COLUMN, ...headers.slice(insertAt)];
  }
  return headers;
}

function splitRowsByOrigin(
  rows: Record<string, string>[],
  rowOrigins: ('src' | 'support')[]
): { srcRows: Record<string, string>[]; supportRows: Record<string, string>[] } {
  const srcRows: Record<string, string>[] = [];
  const supportRows: Record<string, string>[] = [];
  for (let i = 0; i < rows.length; i++) {
    const r = rows[i];
    if (!r) continue;
    if (rowOrigins[i] === 'support') supportRows.push({ ...r });
    else srcRows.push({ ...r });
  }
  return { srcRows, supportRows };
}

const SUPPORT_MATCHED_SOURCE_VALUE = 'src_transactions_data.csv';

function buildSupportRowMatchKey(
  row: Record<string, string>,
  headers: {
    date: string | null;
    title: string | null;
    amount: string | null;
    amountGbp: string | null;
    account: string | null;
  }
): string | null {
  const { date, title, amount, amountGbp, account } = headers;
  if (!date || !title || !amount || !amountGbp || !account) return null;
  const value = (h: string) => (row[h] ?? '').toString().trim().toLowerCase();
  return [value(date), value(title), value(amount), value(amountGbp), value(account)].join('|');
}

const Support: React.FC = () => {
  const { t } = useTranslation();
  const projects = useProjectsFromStorage();
  const [data, setData] = useState<SourceDataResult | null>(null);
  /** Pour chaque ligne de `data.rows` : fichier src_transaction_data.csv ou Support_data.csv. */
  const [rowOrigins, setRowOrigins] = useState<('src' | 'support')[]>([]);
  /** Afficher les transactions bancaires typées Support dans les dons (préférence Profil). */
  const [bridgeEnabled, setBridgeEnabled] = useState(() => readSupportBridgeEnabledFromStorage());
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  /** Filtre / tri du tableau unique. */
  const [filterText, setFilterText] = useState('');
  const [filterColumn, setFilterColumn] = useState('__all__');
  /** Filtres multi-valeurs par colonne (style Excel). */
  const [columnValueFilters, setColumnValueFilters] = useState<ColumnValueFilters>({});
  const [sortColumn, setSortColumn] = useState<string | null>(null);
  const [sortDirection, setSortDirection] = useState<'asc' | 'desc'>('asc');
  /** Indices mois sur l’axe `supportMonthDates` (persisté). */
  const [dateRange, setDateRange] = useState<[number, number]>([0, 0]);
  const dateRangeHydratedRef = useRef(false);
  const [fullYearsMode, setFullYearsMode] = useState(() => readSoutienFullYearsFromStorage());
  /** Bloc « totaux par titre » : développé par défaut (persisté, localStorage). */
  const [titleTotalsBlockExpanded, setTitleTotalsBlockExpanded] = useState(() => {
    const s = readSoutienBlocksFromStorage();
    return s?.titleTotalsExpanded ?? true;
  });
  /** Tri du tableau « totaux par titre » (clic sur chaque en-tête : croissant / décroissant). */
  const [titleTotalsTableSort, setTitleTotalsTableSort] = useState<{
    key: 'title' | 'amount';
    dir: 'asc' | 'desc';
  }>({ key: 'title', dir: 'asc' });
  /** N’afficher que les lignes issues d’un regroupement de libellés. */
  const [showCombinedTitlesOnly, setShowCombinedTitlesOnly] = useState(false);
  /** Regroupements de libellés pour le tableau des totaux par titre (profil AppState + cache LS). */
  const [titleCombineState, setTitleCombineState] = useState<SoutienTitleCombinePersisted>(() => {
    return (
      readSoutienTitleCombineFromStorage() ?? {
        applyCombine: true,
        groups: [],
        regroupementPanelExpanded: true,
      }
    );
  });
  /** Sous-totaux par projet pour le tableau « sommes par projet » (profil AppState + cache LS). */
  const [projectSubtotalState, setProjectSubtotalState] = useState<SoutienProjectSubtotalPersisted>(() => {
    return (
      readSoutienProjectSubtotalFromStorage() ?? {
        applySubtotals: true,
        groups: [],
        panelExpanded: true,
      }
    );
  });
  /** Bloc « sommes par projet » (persisté). */
  const [projectTotalsBlockExpanded, setProjectTotalsBlockExpanded] = useState(() => {
    const s = readSoutienBlocksFromStorage();
    return s?.projectTotalsExpanded ?? true;
  });

  const [csvWriteLoading, setCsvWriteLoading] = useState(false);
  const [addMessage, setAddMessage] = useState<string | null>(null);
  const [importModuleExpanded, setImportModuleExpanded] = useState(() => readSupportImportModuleExpanded());
  const [importHelpOpen, setImportHelpOpen] = useState(false);
  const [importFolderReloadToken, setImportFolderReloadToken] = useState(0);
  const [importFileLoading, setImportFileLoading] = useState(false);
  const [importFileMessage, setImportFileMessage] = useState<string | null>(null);
  const [archiveLoading, setArchiveLoading] = useState(false);
  const [emptyImportConfirmOpen, setEmptyImportConfirmOpen] = useState(false);
  const [draftDate, setDraftDate] = useState('');
  const [draftTitle, setDraftTitle] = useState('');
  const [draftAmount, setDraftAmount] = useState('');
  const [draftCurrency, setDraftCurrency] = useState('EUR');
  const [draftProjet, setDraftProjet] = useState('');
  const [editOpen, setEditOpen] = useState(false);
  const [editDataRowIndex, setEditDataRowIndex] = useState<number | null>(null);
  const [editDate, setEditDate] = useState('');
  const [editTitle, setEditTitle] = useState('');
  const [editAmount, setEditAmount] = useState('');
  const [editCurrency, setEditCurrency] = useState('EUR');
  const [editMessage, setEditMessage] = useState<string | null>(null);
  const [displayCurrency, setDisplayCurrency] = useState<CurrencySymbol>(() => readStoredDisplayCurrency());
  const displayCurrencies = displayCurrencyOptionsFromWorking();
  const displayCurrenciesKey = displayCurrencies.map((o) => o.value).join('|');

  useEffect(() => {
    setDisplayCurrency((prev) => {
      const next = coerceDisplayCurrency(prev);
      if (next !== prev) {
        persistDisplayCurrencyPref(DISPLAY_CURRENCY_STORAGE_KEY, next);
      }
      return next;
    });
  }, [displayCurrenciesKey]);

  const loadData = useCallback((options?: { silent?: boolean }) => {
    const silent = options?.silent === true;
    if (!silent) setLoading(true);
    setError(null);
    Promise.all([SourceDataCSVService.load(), SupportDataCSVService.load()])
      .then(([main, support]) => {
        if (!main && (!support?.rows?.length)) {
          setData(null);
          setRowOrigins([]);
          setError(t('support.noData', { path: SOURCE_DATA_PATH }));
          return;
        }
        let headers = main?.headers ?? support?.headers ?? [];
        if (!headers.some((h) => /^source$/i.test(h))) {
          const typeIdx = headers.findIndex((h) => /^type$/i.test(h));
          const insertAt = typeIdx >= 0 ? typeIdx + 1 : headers.length;
          headers = [...headers.slice(0, insertAt), TRANSACTION_SOURCE_COLUMN, ...headers.slice(insertAt)];
        }
        const sourceHeader = headers.find((h) => /^source$/i.test(h)) ?? TRANSACTION_SOURCE_COLUMN;
        const typeHeader = headers.find((h) => /^type$/i.test(h)) ?? null;
        const dateHeader = headers.find((h) => /date/i.test(h)) ?? null;
        const titleHeader = headers.find((h) => /^title$/i.test(h)) ?? null;
        const amountHeader = headers.find((h) => /^amount$/i.test(h)) ?? null;
        const amountGbpHeader = headers.find((h) => /^amount\s*gbp$/i.test(h)) ?? null;
        const accountHeader = headers.find((h) => /^account$/i.test(h)) ?? null;
        const srcRows = main?.rows ?? [];
        const supportRowsRaw = support?.rows ?? [];
        const keyHeaders = {
          date: dateHeader,
          title: titleHeader,
          amount: amountHeader,
          amountGbp: amountGbpHeader,
          account: accountHeader,
        };
        const srcSupportKeys = new Set(
          srcRows
            .filter((row) =>
              typeHeader ? (row[typeHeader] ?? '').trim().toLowerCase() === 'support' : true
            )
            .map((row) => buildSupportRowMatchKey(row, keyHeaders))
            .filter((k): k is string => Boolean(k))
        );
        const supportRows = supportRowsRaw.map((row) => {
          const rowType = typeHeader ? (row[typeHeader] ?? '').trim().toLowerCase() : '';
          if (typeHeader && rowType !== 'support') return { ...row };
          const key = buildSupportRowMatchKey(row, keyHeaders);
          const sourceValue =
            key && srcSupportKeys.has(key) ? SUPPORT_MATCHED_SOURCE_VALUE : TRANSACTION_SOURCE_VALUE_MANUAL;
          return { ...row, [sourceHeader]: sourceValue };
        });
        const mergedRows = [...srcRows, ...supportRows];
        const normalized = normalizeOrderAndIndex({ headers, rows: mergedRows });
        setData(normalized);
        setRowOrigins([...srcRows.map(() => 'src' as const), ...supportRows.map(() => 'support' as const)]);
      })
      .catch((err) => {
        setError(err?.message ?? t('transactions.loadFailed'));
      })
      .finally(() => {
        if (!silent) setLoading(false);
      });
  }, [t]);

  useEffect(() => {
    loadData();
  }, [loadData]);

  useEffect(() => {
    const syncBridge = () => setBridgeEnabled(readSupportBridgeEnabledFromStorage());
    window.addEventListener(SUPPORT_BRIDGE_CHANGED_EVENT, syncBridge);
    return () => window.removeEventListener(SUPPORT_BRIDGE_CHANGED_EVENT, syncBridge);
  }, []);

  useEffect(() => {
    writeSoutienBlocksToStorage({
      titleTotalsExpanded: titleTotalsBlockExpanded,
      projectTotalsExpanded: projectTotalsBlockExpanded,
    });
  }, [titleTotalsBlockExpanded, projectTotalsBlockExpanded]);

  useEffect(() => {
    writeSoutienTitleCombineToStorage(titleCombineState);
  }, [titleCombineState]);

  useEffect(() => {
    writeSoutienProjectSubtotalToStorage(projectSubtotalState);
  }, [projectSubtotalState]);

  useEffect(() => {
    const refreshTitleCombine = () => {
      const next = readSoutienTitleCombineFromStorage();
      if (!next) return;
      setTitleCombineState((prev) => {
        if (JSON.stringify(prev) === JSON.stringify(next)) return prev;
        return next;
      });
    };
    const refreshSubtotals = () => {
      const next = readSoutienProjectSubtotalFromStorage();
      if (!next) return;
      setProjectSubtotalState((prev) => {
        if (JSON.stringify(prev) === JSON.stringify(next)) return prev;
        return next;
      });
    };
    window.addEventListener('chamaccounts-soutien-title-combine-changed', refreshTitleCombine);
    window.addEventListener('chamaccounts-soutien-project-subtotals-changed', refreshSubtotals);
    return () => {
      window.removeEventListener('chamaccounts-soutien-title-combine-changed', refreshTitleCombine);
      window.removeEventListener('chamaccounts-soutien-project-subtotals-changed', refreshSubtotals);
    };
  }, []);

  const typeHeader = useMemo(() => data?.headers.find((h) => /^type$/i.test(h)) ?? null, [data?.headers]);

  const sourceHeader = useMemo(
    () => data?.headers.find((h) => /^source$/i.test(h)) ?? TRANSACTION_SOURCE_COLUMN,
    [data?.headers]
  );

  const displayHeaders = useMemo(
    () =>
      (data?.headers ?? []).filter(
        (h) =>
          h !== EXCLUDE_ANOMALY_COLUMN &&
          !/^index$/i.test(h) &&
          !/^soutien_ignorer$/i.test(h)
      ),
    [data?.headers]
  );

  const tableDisplayHeaders = useMemo(
    () => displayHeaders.filter((h) => !/^type$/i.test(h)),
    [displayHeaders]
  );

  const soutienIgnoreHeader = useMemo(
    () => data?.headers.find((h) => /^soutien_ignorer$/i.test(h)) ?? null,
    [data?.headers]
  );

  const supportRowsOnly = useMemo(() => {
    if (!data?.rows || !typeHeader) return [] as Record<string, string>[];
    return data.rows.filter((row, i) => {
      if ((row[typeHeader] ?? '').trim().toLowerCase() !== 'support') return false;
      // Pont désactivé : masquer les transactions bancaires (affichage seul ; Support_data intact).
      if (!bridgeEnabled && rowOrigins[i] === 'src') return false;
      return true;
    });
  }, [data?.rows, typeHeader, bridgeEnabled, rowOrigins]);

  const dateColumn = useMemo(() => data?.headers.find((h) => /date/i.test(h)) ?? null, [data?.headers]);

  const amountGbpHeader = useMemo(
    () => data?.headers.find((h) => /^amount\s*gbp$/i.test(h)) ?? null,
    [data?.headers]
  );

  const titleColumnHeader = useMemo(
    () => data?.headers.find((h) => /^title$/i.test(h)) ?? null,
    [data?.headers]
  );

  const amountColumnHeader = useMemo(
    () => data?.headers.find((h) => /^amount$/i.test(h)) ?? null,
    [data?.headers]
  );

  const currencyColumnHeader = useMemo(
    () => data?.headers.find((h) => /^currency$/i.test(h)) ?? null,
    [data?.headers]
  );

  const setDisplayCurrencyPersist = useCallback((currency: CurrencySymbol) => {
    const next = coerceDisplayCurrency(currency);
    setDisplayCurrency(next);
    persistDisplayCurrencyPref(DISPLAY_CURRENCY_STORAGE_KEY, next);
  }, []);

  const draftDateSuggestions = useMemo(() => {
    if (!dateColumn) return [] as string[];
    const fromRows = getSuggestions(supportRowsOnly, dateColumn, draftDate, 10);
    const monthKey = inferMonthKeyFromDateDraft(draftDate);
    const fromMonth = getDateSuggestionsForMonth(monthKey, draftDate);
    return mergeDateSuggestionValues(fromRows, fromMonth, 10);
  }, [supportRowsOnly, dateColumn, draftDate]);

  const draftTitleSuggestions = useMemo(() => {
    if (!titleColumnHeader) return [] as ReturnType<typeof getSuggestions>;
    return getSuggestions(supportRowsOnly, titleColumnHeader, draftTitle, 10);
  }, [supportRowsOnly, titleColumnHeader, draftTitle]);

  const draftAmountSuggestions = useMemo(() => {
    if (!amountColumnHeader) return [] as ReturnType<typeof getSuggestions>;
    return getSuggestions(supportRowsOnly, amountColumnHeader, draftAmount, 10);
  }, [supportRowsOnly, amountColumnHeader, draftAmount]);

  const isSupportDraftEmpty = useMemo(
    () =>
      !draftDate.trim() &&
      !draftTitle.trim() &&
      !draftAmount.trim() &&
      draftCurrency === 'EUR' &&
      !draftProjet.trim(),
    [draftDate, draftTitle, draftAmount, draftCurrency, draftProjet]
  );

  const isSupportDraftComplete = useMemo(() => {
    const dateTrim = draftDate.trim();
    const titleTrim = draftTitle.trim();
    const amountTrim = draftAmount.trim().replace(',', '.');
    if (!dateTrim || !titleTrim || !amountTrim) return false;
    const amountNum = parseFloat(amountTrim);
    if (Number.isNaN(amountNum) || amountNum === 0) return false;
    const cur = (draftCurrency ?? '').trim().toUpperCase() || 'EUR';
    return ['EUR', 'GBP', 'CHF'].includes(cur);
  }, [draftDate, draftTitle, draftAmount, draftCurrency]);

  const projetColumnHeader = useMemo(
    () => data?.headers.find((h) => /^projet$/i.test(h)) ?? null,
    [data?.headers]
  );

  /** Mois distincts présents dans les dons (1er du mois), triés. */
  const supportMonthDates = useMemo(() => {
    if (!dateColumn) return [] as Date[];
    const tsSet = new Set<number>();
    for (const row of supportRowsOnly) {
      const d = parseDateFromCell(row[dateColumn] ?? '');
      if (!d) continue;
      tsSet.add(startOfMonth(d).getTime());
    }
    return Array.from(tsSet)
      .sort((a, b) => a - b)
      .map((ts) => new Date(ts));
  }, [supportRowsOnly, dateColumn]);

  useEffect(() => {
    const n = supportMonthDates.length;
    if (n === 0) {
      dateRangeHydratedRef.current = false;
      setDateRange([0, 0]);
      return;
    }
    setDateRange((prev) => {
      if (!dateRangeHydratedRef.current) {
        dateRangeHydratedRef.current = true;
        const saved = readSoutienDateRangeFromStorage(n);
        const base = saved ?? ([0, n - 1] as [number, number]);
        return fullYearsMode ? snapRangeIndicesToFullYears(supportMonthDates, base) : base;
      }
      const clamped = clampSoutienDateRange(prev, n);
      return fullYearsMode ? snapRangeIndicesToFullYears(supportMonthDates, clamped) : clamped;
    });
  }, [supportMonthDates, fullYearsMode]);

  const dateRangeBoundsMs = useMemo(() => {
    const n = supportMonthDates.length;
    if (n === 0) return null as { startMs: number; endMs: number } | null;
    const [lo, hi] = clampSoutienDateRange(dateRange, n);
    const startDate = supportMonthDates[lo]!;
    const endDate = supportMonthDates[hi]!;
    const startMs = (fullYearsMode ? startOfYear(startDate) : startOfMonth(startDate)).getTime();
    const endMs = (fullYearsMode ? endOfYear(endDate) : endOfMonth(endDate)).getTime();
    return { startMs, endMs };
  }, [supportMonthDates, dateRange, fullYearsMode]);

  const sliderStartDate = useMemo(() => {
    const n = supportMonthDates.length;
    if (n === 0) return undefined;
    const [lo] = clampSoutienDateRange(dateRange, n);
    const d = supportMonthDates[lo]!;
    return fullYearsMode ? startOfYear(d) : d;
  }, [supportMonthDates, dateRange, fullYearsMode]);

  const sliderEndDate = useMemo(() => {
    const n = supportMonthDates.length;
    if (n === 0) return undefined;
    const [, hi] = clampSoutienDateRange(dateRange, n);
    const d = supportMonthDates[hi]!;
    return fullYearsMode ? endOfYear(d) : endOfMonth(d);
  }, [supportMonthDates, dateRange, fullYearsMode]);

  const handleDateRangeChange = useCallback(
    (startDate: Date, endDate: Date) => {
      const ds = supportMonthDates;
      if (ds.length === 0) return;
      const startTs = startOfMonth(startDate).getTime();
      const endTs = endOfMonth(endDate).getTime();
      let startIdx = ds.findIndex((d) => d.getTime() >= startTs);
      if (startIdx === -1) startIdx = ds.length - 1;
      let endIdx = 0;
      for (let i = 0; i < ds.length; i++) {
        if (ds[i]!.getTime() <= endTs) endIdx = i;
      }
      if (startIdx > endIdx) endIdx = startIdx;
      const range: [number, number] = [startIdx, endIdx];
      setDateRange(range);
      writeSoutienDateRangeToStorage(range);
    },
    [supportMonthDates]
  );

  const handleFullYearsModeChange = useCallback(
    (enabled: boolean) => {
      setFullYearsMode(enabled);
      writeSoutienFullYearsToStorage(enabled);
      const ds = supportMonthDates;
      if (ds.length === 0) return;
      if (enabled) {
        setDateRange((prev) => {
          const next = snapRangeIndicesToFullYears(ds, clampSoutienDateRange(prev, ds.length));
          writeSoutienDateRangeToStorage(next);
          return next;
        });
      }
    },
    [supportMonthDates]
  );

  /** Lignes Support dans la plage de dates (dates invalides toujours incluses). */
  const supportRowsInDateRange = useMemo(() => {
    if (!dateColumn || !dateRangeBoundsMs) return supportRowsOnly;
    const { startMs, endMs } = dateRangeBoundsMs;
    return supportRowsOnly.filter((row) => {
      const d = parseDateFromCell(row[dateColumn] ?? '');
      if (!d) return true;
      const ts = d.getTime();
      return ts >= startMs && ts <= endMs;
    });
  }, [supportRowsOnly, dateColumn, dateRangeBoundsMs]);

  /**
   * Filtres colonnes avec clés synthétiques TITLE / PROJET développées en valeurs membres
   * (pour le filtrage des lignes et la cascade Excel des autres colonnes).
   */
  const effectiveColumnValueFilters = useMemo(() => {
    let next: ColumnValueFilters = columnValueFilters;

    if (titleColumnHeader) {
      const selected = next[titleColumnHeader];
      if (selected && [...selected].some((v) => parseTitleCombineFilterKey(v) != null)) {
        next = {
          ...next,
          [titleColumnHeader]: expandTitleColumnFilterSelection(selected, titleCombineState.groups),
        };
      }
    }

    if (projetColumnHeader) {
      const selected = next[projetColumnHeader];
      if (selected && [...selected].some((v) => parseProjectSubtotalFilterKey(v) != null)) {
        next = {
          ...next,
          [projetColumnHeader]: expandProjectColumnFilterSelection(
            selected,
            projectSubtotalState.groups
          ),
        };
      }
    }

    return next;
  }, [
    columnValueFilters,
    titleColumnHeader,
    titleCombineState.groups,
    projetColumnHeader,
    projectSubtotalState.groups,
  ]);

  /** Après filtre date + valeurs de colonnes. */
  const supportRowsAfterValueFilters = useMemo(
    () => filterRowsByColumnValues(supportRowsInDateRange, effectiveColumnValueFilters),
    [supportRowsInDateRange, effectiveColumnValueFilters]
  );

  /** Après filtre date + valeurs + recherche texte. */
  const filteredSupportRows = useMemo(
    () =>
      filterSupportRowsBySearch(supportRowsAfterValueFilters, filterText, filterColumn, data?.headers),
    [supportRowsAfterValueFilters, filterText, filterColumn, data?.headers]
  );

  /** Valeurs uniques par colonne (cascade Excel : hors filtre de la colonne elle-même). */
  const uniqueValuesByColumn = useMemo(() => {
    const map: Record<string, string[]> = {};
    for (const h of tableDisplayHeaders) {
      const raw = uniqueValuesForColumn(supportRowsInDateRange, h, effectiveColumnValueFilters);
      if (titleColumnHeader && h === titleColumnHeader) {
        map[h] = buildTitleColumnFilterValues(raw, titleCombineState.groups);
      } else if (projetColumnHeader && h === projetColumnHeader) {
        map[h] = buildProjectColumnFilterValues(raw, projectSubtotalState.groups);
      } else {
        map[h] = raw;
      }
    }
    return map;
  }, [
    tableDisplayHeaders,
    supportRowsInDateRange,
    effectiveColumnValueFilters,
    titleColumnHeader,
    titleCombineState.groups,
    projetColumnHeader,
    projectSubtotalState.groups,
  ]);

  const sortedSupportRows = useMemo(
    () => sortSupportRows(filteredSupportRows, sortColumn, sortDirection, data?.headers),
    [filteredSupportRows, sortColumn, sortDirection, data?.headers]
  );

  const sortedSupportRowsForSum = useMemo(
    () => sortedSupportRows.filter((row) => !isRowIgnoredForSoutienTotals(row, soutienIgnoreHeader)),
    [sortedSupportRows, soutienIgnoreHeader]
  );

  const filteredViewTotal = useMemo(
    () =>
      sumDisplayAmountForRows(
        sortedSupportRowsForSum,
        displayCurrency,
        amountColumnHeader,
        currencyColumnHeader,
        amountGbpHeader
      ),
    [
      sortedSupportRowsForSum,
      displayCurrency,
      amountColumnHeader,
      currencyColumnHeader,
      amountGbpHeader,
    ]
  );

  /** Lignes Support comptées dans les totaux (hors ignorées), même filtre date + recherche. */
  const supportRowsForAggregates = useMemo(
    () =>
      filteredSupportRows.filter((row) => !isRowIgnoredForSoutienTotals(row, soutienIgnoreHeader)),
    [filteredSupportRows, soutienIgnoreHeader]
  );

  /** Alias pour les récap titre / projet (même jeu filtré). */
  const supportRowsForTitleTotals = supportRowsForAggregates;

  const titleTotalsByTitle = useMemo(() => {
    if (!titleColumnHeader || (!amountColumnHeader && !amountGbpHeader)) {
      return [] as { title: string; totalAmount: number }[];
    }
    return aggregateDisplayAmountByTitle(
      supportRowsForTitleTotals,
      titleColumnHeader,
      displayCurrency,
      amountColumnHeader,
      currencyColumnHeader,
      amountGbpHeader
    );
  }, [supportRowsForTitleTotals, titleColumnHeader, displayCurrency, amountColumnHeader, currencyColumnHeader, amountGbpHeader]);

  const titleLabelFor = useCallback(
    (title: string) => (title === UNTITLED_TITLE_KEY ? t('support.untitled') : title),
    [t]
  );

  const titleTotalsDisplayRows = useMemo(
    () =>
      buildTitleTotalsDisplayRows(
        titleTotalsByTitle,
        titleCombineState.applyCombine,
        titleCombineState.groups,
        titleLabelFor
      ),
    [titleTotalsByTitle, titleCombineState.applyCombine, titleCombineState.groups, titleLabelFor]
  );

  const titleCombineActive =
    titleCombineState.applyCombine && titleCombineState.groups.some((g) => g.titles.length > 0);

  const combinedTitlesOnlyActive = showCombinedTitlesOnly && titleCombineActive;

  const titleTotalsDisplayRowsFiltered = useMemo(() => {
    if (!combinedTitlesOnlyActive) return titleTotalsDisplayRows;
    return titleTotalsDisplayRows.filter((r) => r.rowKey.startsWith('combine:'));
  }, [titleTotalsDisplayRows, combinedTitlesOnlyActive]);

  const titleTotalsDisplayRowsSorted = useMemo(() => {
    const list = [...titleTotalsDisplayRowsFiltered];
    const { key, dir } = titleTotalsTableSort;
    const mult = dir === 'asc' ? 1 : -1;
    if (key === 'title') {
      list.sort(
        (a, b) => mult * a.displayTitle.localeCompare(b.displayTitle, undefined, { sensitivity: 'base' })
      );
    } else {
      list.sort((a, b) => {
        const cmp = mult * (a.totalAmount - b.totalAmount);
        if (cmp !== 0) return cmp;
        return a.displayTitle.localeCompare(b.displayTitle, undefined, { sensitivity: 'base' });
      });
    }
    return list;
  }, [titleTotalsDisplayRowsFiltered, titleTotalsTableSort]);

  const titleTotalsGrand = useMemo(
    () =>
      combinedTitlesOnlyActive
        ? titleTotalsDisplayRowsSorted.reduce((s, x) => s + x.totalAmount, 0)
        : titleTotalsByTitle.reduce((s, x) => s + x.totalAmount, 0),
    [combinedTitlesOnlyActive, titleTotalsDisplayRowsSorted, titleTotalsByTitle]
  );

  const titleKeysInCurrentTotals = useMemo(
    () => new Set(titleTotalsByTitle.map((x) => x.title)),
    [titleTotalsByTitle]
  );

  const titleOptionsForCombineUi = useMemo(() => {
    const set = new Set<string>();
    for (const x of titleTotalsByTitle) set.add(x.title);
    for (const g of titleCombineState.groups) {
      for (const gt of g.titles) {
        const u = gt.trim();
        if (u) set.add(u);
      }
    }
    return [...set].sort((a, b) => a.localeCompare(b, undefined, { sensitivity: 'base' }));
  }, [titleTotalsByTitle, titleCombineState.groups]);

  const projectTotalsList = useMemo(() => {
    if (!projetColumnHeader || (!amountColumnHeader && !amountGbpHeader)) {
      return [] as ProjectTotalRow[];
    }
    const list = aggregateDisplayAmountByProject(
      supportRowsForTitleTotals,
      projetColumnHeader,
      displayCurrency,
      amountColumnHeader,
      currencyColumnHeader,
      amountGbpHeader
    );
    return list
      .map((x) => ({
        projectKey: x.projectKey,
        totalAmount: x.totalAmount,
        displayName:
          x.projectKey === '__sans_projet__'
            ? t('support.noProject')
            : projetLabelForId(projects, x.projectKey) || x.projectKey,
        color:
          x.projectKey === '__sans_projet__'
            ? null
            : (projects.find((p) => p.id === x.projectKey)?.color ?? null),
      }))
      .sort((a, b) => {
        if (a.projectKey === '__sans_projet__') return 1;
        if (b.projectKey === '__sans_projet__') return -1;
        return a.displayName.localeCompare(b.displayName, undefined, { sensitivity: 'base' });
      });
  }, [supportRowsForTitleTotals, projetColumnHeader, displayCurrency, amountColumnHeader, currencyColumnHeader, amountGbpHeader, projects, t]);

  const projectSubtotalDisplayRows = useMemo(
    () =>
      buildProjectSubtotalDisplayRows(
        projectTotalsList,
        projectSubtotalState.applySubtotals,
        projectSubtotalState.groups
      ),
    [projectTotalsList, projectSubtotalState.applySubtotals, projectSubtotalState.groups]
  );

  const projectKeysInCurrentTotals = useMemo(
    () => new Set(projectTotalsList.map((x) => x.projectKey)),
    [projectTotalsList]
  );

  const projectOptionsForSubtotalUi = useMemo(() => {
    const map = new Map<string, string>();
    for (const x of projectTotalsList) map.set(x.projectKey, x.displayName);
    for (const g of projectSubtotalState.groups) {
      for (const k of g.projectKeys) {
        const key = k.trim();
        if (!key || map.has(key)) continue;
        map.set(
          key,
          key === '__sans_projet__' ? t('support.noProject') : projetLabelForId(projects, key) || key
        );
      }
    }
    return [...map.entries()]
      .map(([projectKey, displayName]) => ({ projectKey, displayName }))
      .sort((a, b) => {
        if (a.projectKey === '__sans_projet__') return 1;
        if (b.projectKey === '__sans_projet__') return -1;
        return a.displayName.localeCompare(b.displayName, undefined, { sensitivity: 'base' });
      });
  }, [projectTotalsList, projectSubtotalState.groups, projects, t]);

  const projectSubtotalActive =
    projectSubtotalState.applySubtotals &&
    projectSubtotalState.groups.some((g) => g.projectKeys.length > 0);

  const projectTotalsGrand = useMemo(
    () => projectTotalsList.reduce((s, x) => s + x.totalAmount, 0),
    [projectTotalsList]
  );

  const handleSortTable = useCallback((header: string) => {
    setSortColumn((prevCol) => {
      if (prevCol === header) {
        setSortDirection((d) => (d === 'asc' ? 'desc' : 'asc'));
        return prevCol;
      }
      setSortDirection('asc');
      return header;
    });
  }, []);

  const handleSortTableDirection = useCallback((header: string, direction: 'asc' | 'desc') => {
    setSortColumn(header);
    setSortDirection(direction);
  }, []);

  const projectKeyLabelFor = useCallback(
    (projectKey: string) =>
      projectKey === PROJECT_FILTER_NO_PROJECT_KEY
        ? t('support.noProject')
        : projetLabelForId(projects, projectKey) || projectKey,
    [projects, t]
  );

  const columnValueFilterLabel = useCallback(
    (column: string, raw: string) => {
      if (projetColumnHeader && column === projetColumnHeader) {
        const subtotalId = parseProjectSubtotalFilterKey(raw);
        if (subtotalId != null) {
          const group = projectSubtotalState.groups.find((g) => g.id === subtotalId);
          if (group) {
            return t('support.subtotals.filterLabel', {
              label: projectSubtotalGroupDisplayLabel(group, projectKeyLabelFor),
            });
          }
        }
        return projetLabelForId(projects, raw) || raw || t('support.noProject');
      }
      if (/^projet$/i.test(column)) {
        return projetLabelForId(projects, raw) || raw || t('columnValueFilter.blank');
      }
      if (/^account$/i.test(column) || /compte/i.test(column)) {
        return accountLabelFromSource(raw) || raw;
      }
      if (/date/i.test(column)) {
        return formatDateDDMMYYYY(raw) || raw;
      }
      if (titleColumnHeader && column === titleColumnHeader) {
        const combineId = parseTitleCombineFilterKey(raw);
        if (combineId != null) {
          const group = titleCombineState.groups.find((g) => g.id === combineId);
          if (group) {
            return t('support.titleCombine.filterLabel', {
              label: titleCombineGroupDisplayLabel(group, titleLabelFor),
            });
          }
        }
        if (raw === '' || raw === UNTITLED_TITLE_KEY) return t('support.untitled');
      }
      return raw;
    },
    [
      projects,
      t,
      projetColumnHeader,
      projectSubtotalState.groups,
      projectKeyLabelFor,
      titleColumnHeader,
      titleCombineState.groups,
      titleLabelFor,
    ]
  );

  const resetDraft = useCallback(() => {
    setDraftDate('');
    setDraftTitle('');
    setDraftAmount('');
    setDraftCurrency('EUR');
    setDraftProjet('');
  }, []);

  const closeEditModal = useCallback(() => {
    setEditOpen(false);
    setEditDataRowIndex(null);
    setEditMessage(null);
    setEditDate('');
    setEditTitle('');
    setEditAmount('');
    setEditCurrency('EUR');
  }, []);

  const isManualRow = useCallback(
    (row: Record<string, string>) => isManualTransactionSourceValue(row[sourceHeader] ?? ''),
    []
  );

  const buildManualSupportRow = useCallback(
    (
      draft: DraftFields,
      base: SourceDataResult,
      typeH: string,
      originalRow: Record<string, string> | null
    ): { row: Record<string, string>; error: string | null } => {
      const dateTrim = draft.date.trim();
      const titleTrim = draft.title.trim();
      const amountTrim = draft.amount.trim().replace(',', '.');
      if (!dateTrim || !titleTrim || !amountTrim) {
        return { row: {}, error: t('support.validation.minFields') };
      }
      const amountNum = parseFloat(amountTrim);
      if (Number.isNaN(amountNum) || amountNum === 0) {
        return { row: {}, error: t('support.validation.invalidAmount') };
      }
      const cur = (draft.currency ?? '').trim().toUpperCase() || 'EUR';
      if (!['EUR', 'GBP', 'CHF'].includes(cur)) {
        return { row: {}, error: t('support.validation.currency') };
      }

      const dateH = base.headers.find((h) => /date/i.test(h));
      const titleH = base.headers.find((h) => /^title$/i.test(h));
      const amountH = base.headers.find((h) => /^amount$/i.test(h));
      const currencyH = base.headers.find((h) => /^currency$/i.test(h));
      const amountGbpH = base.headers.find((h) => /^amount\s*gbp$/i.test(h));
      if (!dateH || !titleH || !amountH || !currencyH) {
        return { row: {}, error: t('support.validation.missingColumns') };
      }

      const headers = ensureHeadersForWrite(base.headers);
      const sourceH = headers.find((h) => /^source$/i.test(h)) ?? TRANSACTION_SOURCE_COLUMN;
      const ignoreH = headers.find((h) => /^soutien_ignorer$/i.test(h)) ?? null;
      const projetH = headers.find((h) => /^projet$/i.test(h)) ?? null;

      const amountStr = String(amountNum).replace('.', ',');
      let amountGbpStr = '';
      if (amountGbpH) {
        if (cur === 'EUR' || cur === 'CHF') {
          const gbp = amountToGbp(amountNum, cur);
          if (gbp !== null) amountGbpStr = formatAmountGbpForCsv(gbp);
        } else if (cur === 'GBP') {
          amountGbpStr = formatAmountGbpForCsv(amountNum);
        }
      }

      const row: Record<string, string> = originalRow ? { ...originalRow } : {};
      headers.forEach((h) => {
        if (/^index$/i.test(h)) return;
        if (!originalRow && !(h in row)) row[h] = '';
      });
      row[dateH] = dateTrim;
      row[titleH] = titleTrim;
      row[amountH] = amountStr;
      row[currencyH] = cur;
      if (amountGbpH) row[amountGbpH] = amountGbpStr;
      row[typeH] = 'Support';
      row[sourceH] = TRANSACTION_SOURCE_VALUE_MANUAL;
      if (!row[EXCLUDE_ANOMALY_COLUMN]) row[EXCLUDE_ANOMALY_COLUMN] = '';
      if (ignoreH) row[ignoreH] = '';
      if (projetH) row[projetH] = (draft.projet ?? '').trim();
      return { row, error: null };
    },
    [t]
  );

  const persistMergedFiles = useCallback(
    async (
      mergedRows: Record<string, string>[],
      headersFromData: string[],
      origins: ('src' | 'support')[]
    ): Promise<{ success: boolean; error?: string }> => {
      const { srcRows, supportRows } = splitRowsByOrigin(mergedRows, origins);
      const headers = ensureHeadersForWrite(headersFromData);
      const withIndexHeader = headers.some((h) => /^index$/i.test(h)) ? headers : ['Index', ...headers];
      const normSrcRaw = normalizeOrderAndIndex({ headers: withIndexHeader, rows: srcRows });
      const normSrc = stripSourceColumnFromSourceData(normSrcRaw);
      const normSupportRaw = normalizeOrderAndIndex({ headers: withIndexHeader, rows: supportRows });
      const normSupport = stripAccountColumnFromSupportData(normSupportRaw);
      const r1 = await SourceDataCSVService.replaceAll(normSrc.rows);
      if (!r1.success) return r1;
      return SupportDataCSVService.replaceAll(normSupport.rows);
    },
    []
  );

  const handleAppendSupportLine = useCallback(async () => {
    if (!data?.headers?.length || !typeHeader) {
      setAddMessage(t('support.dataNotLoaded'));
      return;
    }
    const draft: DraftFields = {
      date: draftDate,
      title: draftTitle,
      amount: draftAmount,
      currency: draftCurrency,
      projet: draftProjet,
    };
    const built = buildManualSupportRow(draft, data, typeHeader, null);
    if (built.error || !built.row) {
      setAddMessage(built.error ?? t('common.error'));
      return;
    }

    setCsvWriteLoading(true);
    setAddMessage(null);
    try {
      const mergedRows = [...data.rows.map((r) => ({ ...r })), built.row];
      const nextOrigins = [...rowOrigins, 'support' as const];
      const result = await persistMergedFiles(mergedRows, data.headers, nextOrigins);
      if (result.success) {
        setAddMessage(t('support.lineAdded', { path: SUPPORT_DATA_CSV_PATH }));
        resetDraft();
        loadData({ silent: true });
      } else {
        setAddMessage(result.error ?? t('support.saveError'));
      }
    } finally {
      setCsvWriteLoading(false);
    }
  }, [
    data,
    typeHeader,
    draftDate,
    draftTitle,
    draftAmount,
    draftCurrency,
    draftProjet,
    buildManualSupportRow,
    persistMergedFiles,
    loadData,
    resetDraft,
    rowOrigins,
    t,
  ]);

  const handleImportSupportWizardLines = useCallback(
    async (
      drafts: SupportImportDraft[]
    ): Promise<{ success: boolean; error?: string; appendedCount?: number }> => {
      if (!data?.headers?.length || !typeHeader) {
        return { success: false, error: t('support.dataNotLoaded') };
      }
      setCsvWriteLoading(true);
      setAddMessage(null);
      try {
        const newRows: Record<string, string>[] = [];
        for (const d of drafts) {
          const built = buildManualSupportRow(
            {
              date: d.date,
              title: d.title,
              amount: d.amount,
              currency: d.currency,
              projet: d.projet ?? '',
            },
            data,
            typeHeader,
            null
          );
          if (built.error || !built.row) {
            return { success: false, error: built.error ?? t('support.batchRowError') };
          }
          newRows.push(built.row);
        }
        const mergedRows = [...data.rows.map((r) => ({ ...r })), ...newRows];
        const nextOrigins = [...rowOrigins, ...newRows.map(() => 'support' as const)];
        const result = await persistMergedFiles(mergedRows, data.headers, nextOrigins);
        if (result.success) {
          loadData({ silent: true });
          return { success: true, appendedCount: newRows.length };
        }
        return { success: false, error: result.error ?? t('support.saveError') };
      } finally {
        setCsvWriteLoading(false);
      }
    },
    [data, typeHeader, buildManualSupportRow, persistMergedFiles, loadData, rowOrigins, t]
  );

  const existingSupportSignatures = useMemo(
    () =>
      buildSupportExistingSignatures(supportRowsOnly, {
        date: dateColumn,
        title: titleColumnHeader,
        amount: amountColumnHeader,
        currency: currencyColumnHeader,
      }),
    [supportRowsOnly, dateColumn, titleColumnHeader, amountColumnHeader, currencyColumnHeader]
  );

  const supportPrepWizard = useSupportImportPrepWizard({
    onImportLines: handleImportSupportWizardLines,
    projects,
    existingSignatures: existingSupportSignatures,
    folderReloadToken: importFolderReloadToken,
  });

  const handleImportCsvFile = useCallback(async () => {
    const api = (window as unknown as {
      electronAPI?: {
        selectFile: (opts?: {
          filters?: { name: string; extensions: string[] }[];
          allowMultiple?: boolean;
        }) => Promise<{ success: boolean; path?: string; paths?: string[]; canceled?: boolean; error?: string }>;
        readExternalFile: (path: string) => Promise<{ success: boolean; data?: string; error?: string }>;
        writeFile: (path: string, content: string) => Promise<{ success: boolean; error?: string }>;
      };
    }).electronAPI;
    if (!api?.selectFile || !api?.readExternalFile || !api?.writeFile) return;
    setImportFileLoading(true);
    setImportFileMessage(null);
    try {
      const selectResult = await api.selectFile({
        filters: [{ name: 'Fichiers CSV', extensions: ['csv'] }],
        allowMultiple: true,
      });
      if (selectResult.canceled) {
        setImportFileMessage(null);
        return;
      }
      const paths =
        selectResult.paths?.length ? selectResult.paths : selectResult.path ? [selectResult.path] : [];
      if (paths.length === 0) {
        setImportFileMessage(null);
        return;
      }
      const copied: string[] = [];
      for (const sourcePath of paths) {
        const readResult = await api.readExternalFile(sourcePath);
        if (!readResult.success || readResult.data === undefined) {
          setImportFileMessage(readResult.error ?? t('support.importWizard.readFailed'));
          return;
        }
        const fileName = sourcePath.replace(/^.*[/\\]/, '');
        const destPath = supportImportFile(fileName);
        const writeResult = await api.writeFile(destPath, readResult.data);
        if (!writeResult.success) {
          setImportFileMessage(writeResult.error ?? t('support.importWizard.copyFailed'));
          return;
        }
        copied.push(fileName);
      }
      setImportFolderReloadToken((k) => k + 1);
      setImportFileMessage(
        copied.length === 1
          ? t('transactions.importWizard.fileCopied', { name: copied[0] })
          : t('transactions.importWizard.filesCopied', {
              count: copied.length,
              names: copied.join(', '),
            })
      );
    } finally {
      setImportFileLoading(false);
    }
  }, [t]);

  const handleConfirmEmptySupportImport = useCallback(async () => {
    setEmptyImportConfirmOpen(false);
    const api = (window as unknown as {
      electronAPI?: {
        trashSupportImportFiles: () => Promise<{
          success: boolean;
          error?: string;
          movedCount?: number;
          message?: string;
        }>;
      };
    }).electronAPI;
    if (!api?.trashSupportImportFiles) return;
    setImportFileMessage(null);
    setArchiveLoading(true);
    try {
      const result = await api.trashSupportImportFiles();
      if (result.success) {
        setImportFileMessage(
          result.message ??
            (result.movedCount
              ? t('transactions.importWizard.filesMoved', { count: result.movedCount })
              : t('support.importWizard.noFiles'))
        );
        setImportFolderReloadToken((k) => k + 1);
      } else {
        setImportFileMessage(result.error ?? t('support.importWizard.emptyFailed'));
      }
    } finally {
      setArchiveLoading(false);
    }
  }, [t]);

  const toggleImportModuleExpanded = useCallback(() => {
    setImportModuleExpanded((v) => {
      const next = !v;
      try {
        localStorage.setItem(SUPPORT_IMPORT_MODULE_EXPANDED_KEY, String(next));
      } catch {
        /* ignore */
      }
      return next;
    });
  }, []);

  const openEditModal = useCallback(
    (dataRowIndex: number) => {
      if (!data?.rows[dataRowIndex] || !typeHeader) return;
      const row = data.rows[dataRowIndex];
      if (!isManualRow(row)) return;

      const dateH = data.headers.find((h) => /date/i.test(h));
      const titleH = data.headers.find((h) => /^title$/i.test(h));
      const amountH = data.headers.find((h) => /^amount$/i.test(h));
      const currencyH = data.headers.find((h) => /^currency$/i.test(h));
      if (!dateH || !titleH || !amountH || !currencyH) return;

      setEditDataRowIndex(dataRowIndex);
      setEditDate((row[dateH] ?? '').trim());
      setEditTitle((row[titleH] ?? '').trim());
      setEditAmount((row[amountH] ?? '').trim());
      setEditCurrency(((row[currencyH] ?? '').trim().toUpperCase() || 'EUR').slice(0, 3));
      setEditMessage(null);
      setEditOpen(true);
    },
    [data, typeHeader, isManualRow]
  );

  const handleSaveEdit = useCallback(async () => {
    if (!data || editDataRowIndex == null || !typeHeader) return;
    const original = data.rows[editDataRowIndex];
    if (!original || !isManualRow(original)) {
      setEditMessage(t('support.rowNotEditable'));
      return;
    }
    const projetH = data.headers.find((h) => /^projet$/i.test(h));
    const draft: DraftFields = {
      date: editDate,
      title: editTitle,
      amount: editAmount,
      currency: editCurrency,
      projet: projetH ? (original[projetH] ?? '').trim() : '',
    };
    const built = buildManualSupportRow(draft, data, typeHeader, original);
    if (built.error) {
      setEditMessage(built.error);
      return;
    }

    setCsvWriteLoading(true);
    setEditMessage(null);
    try {
      const nextRows = data.rows.map((r, i) => (i === editDataRowIndex ? built.row : { ...r }));
      const result = await persistMergedFiles(nextRows, data.headers, rowOrigins);
      if (result.success) {
        closeEditModal();
        loadData({ silent: true });
      } else {
        setEditMessage(result.error ?? t('support.saveError'));
      }
    } finally {
      setCsvWriteLoading(false);
    }
  }, [
    data,
    editDataRowIndex,
    typeHeader,
    editDate,
    editTitle,
    editAmount,
    editCurrency,
    buildManualSupportRow,
    persistMergedFiles,
    loadData,
    closeEditModal,
    isManualRow,
    rowOrigins,
    t,
  ]);

  const handleDeleteManualRow = useCallback(
    async (dataRowIndex: number) => {
      if (!data?.rows[dataRowIndex] || !typeHeader) return;
      const row = data.rows[dataRowIndex];
      if (!isManualRow(row)) return;
      if (!window.confirm(t('support.confirmDelete'))) {
        return;
      }

      setCsvWriteLoading(true);
      setAddMessage(null);
      try {
        const nextRows = data.rows.filter((_, i) => i !== dataRowIndex);
        const nextOrigins = rowOrigins.filter((_, i) => i !== dataRowIndex);
        const result = await persistMergedFiles(nextRows, data.headers, nextOrigins);
        if (result.success) {
          setAddMessage(t('support.lineDeleted'));
          loadData({ silent: true });
        } else {
          setAddMessage(result.error ?? t('support.deleteError'));
        }
      } finally {
        setCsvWriteLoading(false);
      }
    },
    [data, typeHeader, isManualRow, persistMergedFiles, loadData, rowOrigins, t]
  );

  const isFileImportedSupportRow = useCallback(
    (row: Record<string, string>) => !isManualRow(row),
    [isManualRow]
  );

  const handleToggleSoutienIgnoreRow = useCallback(
    async (dataRowIndex: number) => {
      if (!data?.rows[dataRowIndex] || !typeHeader) return;
      if (rowOrigins[dataRowIndex] !== 'src') return;
      const row = data.rows[dataRowIndex];
      if (!isFileImportedSupportRow(row)) return;

      const headers = ensureHeadersForWrite(data.headers);
      const ignoreH = headers.find((h) => /^soutien_ignorer$/i.test(h));
      if (!ignoreH) return;

      const currentlyIgnored = isRowIgnoredForSoutienTotals(row, ignoreH);
      const nextVal = currentlyIgnored ? '' : '1';

      setCsvWriteLoading(true);
      setAddMessage(null);
      try {
        const nextRows = data.rows.map((r, i) =>
          i === dataRowIndex ? { ...r, [ignoreH]: nextVal } : { ...r }
        );
        const result = await persistMergedFiles(nextRows, data.headers, rowOrigins);
        if (result.success) {
          setAddMessage(currentlyIgnored ? t('support.lineReactivated') : t('support.lineIgnored'));
          loadData({ silent: true });
        } else {
          setAddMessage(result.error ?? t('support.saveError'));
        }
      } finally {
        setCsvWriteLoading(false);
      }
    },
    [data, typeHeader, isFileImportedSupportRow, persistMergedFiles, loadData, rowOrigins, t]
  );

  const handleSetProjetRow = useCallback(
    async (dataRowIndex: number, projectId: string) => {
      if (!data?.rows[dataRowIndex] || !typeHeader) return;
      const headers = ensureHeadersForWrite(data.headers);
      const projetH = headers.find((h) => /^projet$/i.test(h));
      if (!projetH) return;
      setCsvWriteLoading(true);
      setAddMessage(null);
      try {
        const nextRows = data.rows.map((r, i) =>
          i === dataRowIndex ? { ...r, [projetH]: projectId } : { ...r }
        );
        const result = await persistMergedFiles(nextRows, data.headers, rowOrigins);
        if (result.success) loadData({ silent: true });
        else setAddMessage(result.error ?? t('support.saveError'));
      } finally {
        setCsvWriteLoading(false);
      }
    },
    [data, typeHeader, persistMergedFiles, loadData, rowOrigins, t]
  );

  const valueFiltersActive = hasAnyColumnValueFilter(columnValueFilters);
  const filterActive = filterText.trim().length > 0 || valueFiltersActive;
  const dateFilterActive =
    supportMonthDates.length > 0 &&
    !(dateRange[0] === 0 && dateRange[1] === supportMonthDates.length - 1);

  /** Résumé du nombre de lignes pris en compte dans les récapitulatifs par titre / projet. */
  const aggregateRowsSummary = `${t('support.countedInSummary', { count: supportRowsForAggregates.length })}${
    filteredSupportRows.length > supportRowsForAggregates.length
      ? t('support.ignoredSuffix', {
          count: filteredSupportRows.length - supportRowsForAggregates.length,
        })
      : ''
  }${filterActive || dateFilterActive ? t('support.afterFiltersSuffix') : ''}`;

  return (
    <>
      <main className="flex-1 flex flex-col min-w-0 p-4">
        <div className="mb-4 flex flex-wrap items-start justify-between gap-4">
          <div className="space-y-3">
            <h1 className="text-2xl font-bold text-gray-800">{t('nav.support')}</h1>
            <p className="text-sm text-gray-600 max-w-3xl">
              {t('support.pageDescription', {
                srcPath: SOURCE_DATA_PATH,
                supportPath: SUPPORT_DATA_CSV_PATH,
                fileValue: TRANSACTION_SOURCE_VALUE_FILE,
                manualValue: TRANSACTION_SOURCE_VALUE_MANUAL,
              })}
            </p>
          </div>
          <div
            className="inline-flex rounded-lg border border-gray-300 bg-white p-0.5 shadow-sm"
            role="group"
            aria-label={t('support.displayCurrencyAria')}
          >
            {displayCurrencies.map(({ value, label }) => (
              <button
                key={value}
                type="button"
                onClick={() => setDisplayCurrencyPersist(value)}
                aria-pressed={displayCurrency === value}
                className={`rounded-md px-3 py-1.5 text-sm font-medium transition-colors ${
                  displayCurrency === value
                    ? 'bg-gray-800 text-white'
                    : 'text-gray-700 hover:bg-gray-100'
                }`}
              >
                {label}
              </button>
            ))}
          </div>
        </div>

        <section
          className="mb-6 rounded-xl border-2 border-blue-200 bg-gradient-to-b from-blue-50 to-blue-50/40 p-3 sm:p-4 space-y-3 shadow-sm"
          aria-labelledby="support-entry-zone-title"
          aria-label={t('support.zones.entryAria')}
        >
          <div className="flex flex-wrap items-center gap-2 px-0.5 pb-0.5">
            <span className="inline-flex items-center rounded-md bg-blue-700 px-2 py-0.5 text-[11px] font-semibold uppercase tracking-wide text-white">
              {t('support.zones.entryBadge')}
            </span>
            <h2 id="support-entry-zone-title" className="text-sm font-semibold text-blue-950">
              {t('support.zones.entryTitle')}
            </h2>
          </div>

        <div className="bg-white rounded-lg shadow-sm p-4 border border-blue-100">
          <div className="flex items-stretch gap-2 mb-0">
            <div
              className="flex flex-1 min-w-0 items-center justify-between gap-3 cursor-pointer select-none"
              onClick={toggleImportModuleExpanded}
              role="button"
              tabIndex={0}
              onKeyDown={(e) => {
                if (e.key === 'Enter' || e.key === ' ') {
                  e.preventDefault();
                  toggleImportModuleExpanded();
                }
              }}
              aria-expanded={importModuleExpanded}
              aria-controls="support-import-module"
            >
              <div className="flex items-center gap-2 min-w-0">
                <span
                  className="inline-block transition-transform duration-200 text-blue-600 shrink-0"
                  style={{ transform: importModuleExpanded ? 'rotate(0deg)' : 'rotate(-90deg)' }}
                  aria-hidden
                >
                  ▼
                </span>
                <div className="min-w-0">
                  <h3 className="text-lg font-semibold text-gray-800">
                    {t('transactions.importWizard.title')}
                  </h3>
                  <p className="text-sm text-gray-500 mt-0.5">
                    {importModuleExpanded
                      ? t('support.importModule.close')
                      : t('support.importModule.open')}
                  </p>
                </div>
              </div>
            </div>
            <div className="flex items-center shrink-0">
              <HelpInfoButton
                label={t('support.importPrep.helpToggle')}
                onClick={() => setImportHelpOpen(true)}
              />
            </div>
          </div>
          <HelpInfoDialog
            open={importHelpOpen}
            onClose={() => setImportHelpOpen(false)}
            title={t('support.importPrep.stepsTitle')}
          >
            <ol className="list-decimal list-inside space-y-1.5">
              <li>{t('support.importPrep.step1')}</li>
              <li>{t('support.importPrep.step2')}</li>
              <li>{t('support.importPrep.step3')}</li>
              <li>{t('support.importPrep.step4')}</li>
            </ol>
            <p className="mt-3 text-[11px] text-gray-600">
              <Trans
                i18nKey="support.importPrep.description"
                components={{
                  mw: <strong className="font-semibold text-gray-800" />,
                  code: <code className="text-gray-800" />,
                }}
              />
            </p>
            {projects.length === 0 && (
              <p className="mt-3 text-[11px] text-amber-900 rounded border border-amber-200 bg-amber-50 px-2 py-1.5">
                {t('support.importPrep.profileTip')}{' '}
                <Link
                  to="/profile"
                  className="font-semibold underline hover:text-amber-950"
                  onClick={() => setImportHelpOpen(false)}
                >
                  {t('support.importPrep.profileTipCta')}
                </Link>
              </p>
            )}
          </HelpInfoDialog>
          {importModuleExpanded && (
            <div id="support-import-module" className="mt-3">
              <div
                className="rounded-lg border border-gray-200 bg-gray-50/50 p-4"
                aria-label={t('transactions.importWizard.zoneLabel')}
              >
                <div className="space-y-4">
                  <div>
                    <h3 className="text-sm font-semibold text-gray-700 mb-2">
                      {t('transactions.importWizard.prepTitle')}
                    </h3>
                    <div className="flex flex-wrap items-center gap-2">
                      <button
                        type="button"
                        onClick={() => void handleImportCsvFile()}
                        disabled={importFileLoading}
                        className="rounded border border-gray-400 bg-white px-3 py-1.5 text-sm font-medium text-gray-700 hover:bg-gray-50"
                      >
                        {importFileLoading
                          ? t('transactions.importWizard.importing')
                          : t('transactions.importWizard.importFiles')}
                      </button>
                      <button
                        type="button"
                        onClick={() => void supportPrepWizard.handleOpenImportFolder()}
                        className="rounded border border-gray-400 bg-white px-3 py-1.5 text-sm font-medium text-gray-700 hover:bg-gray-50"
                      >
                        {t('transactions.importWizard.openImportFolder')}
                      </button>
                      <button
                        type="button"
                        onClick={() => setEmptyImportConfirmOpen(true)}
                        disabled={archiveLoading}
                        className="rounded border border-red-600 bg-red-600 px-3 py-1.5 text-sm font-medium text-white hover:bg-red-700 disabled:opacity-50"
                      >
                        {archiveLoading
                          ? t('transactions.importWizard.emptying')
                          : t('transactions.importWizard.emptyImport')}
                      </button>
                      <button
                        type="button"
                        onClick={() => void supportPrepWizard.handleImportLinesToSupport()}
                        disabled={
                          csvWriteLoading ||
                          supportPrepWizard.importLinesLoading ||
                          supportPrepWizard.importWizardLoading ||
                          !supportPrepWizard.mappingWizardActive ||
                          !supportPrepWizard.supportImportWizardModel?.rows.length ||
                          supportPrepWizard.importPreviewImportableRows.length === 0
                        }
                        title={
                          !supportPrepWizard.mappingWizardActive
                            ? t('support.importModule.needMapping')
                            : supportPrepWizard.importPreviewImportableRows.length === 0
                              ? t('support.importModule.noImportableRows')
                              : undefined
                        }
                        className="rounded border border-blue-600 bg-blue-600 px-3 py-1.5 text-sm font-medium text-white hover:bg-blue-700 disabled:opacity-50"
                      >
                        {supportPrepWizard.importLinesLoading
                          ? t('transactions.importWizard.importLinesShort')
                          : t('transactions.importWizard.importLines')}
                      </button>
                      {supportPrepWizard.mappingWizardActive && (
                        <label
                          className="inline-flex items-center gap-1.5 text-sm text-gray-700 cursor-pointer select-none"
                          title={t('support.importWizard.removeImportedTitle')}
                        >
                          <input
                            type="checkbox"
                            className="shrink-0"
                            checked={supportPrepWizard.removeImportedFromImportFolder}
                            onChange={(e) =>
                              supportPrepWizard.setRemoveImportedFromImportFolder(e.target.checked)
                            }
                            disabled={supportPrepWizard.importLinesLoading}
                          />
                          {t('transactions.importWizard.removeImported')}
                        </label>
                      )}
                    </div>
                    <div className="mt-3 flex flex-wrap items-end gap-3">
                      <label className="flex flex-col gap-1 text-sm min-w-[12rem] max-w-xs">
                        <span className="font-medium text-gray-700">
                          {t('support.importPrep.batchProjetLabel')}
                        </span>
                        <span className="text-[11px] text-gray-500 leading-snug">
                          {t('support.importPrep.batchProjetHint')}
                        </span>
                        <ProjetSelectCell
                          rawId={supportPrepWizard.batchProjet}
                          projects={projects}
                          disabled={
                            csvWriteLoading ||
                            supportPrepWizard.importLinesLoading ||
                            !supportPrepWizard.supportImportWizardModel?.rows.length
                          }
                          onChange={supportPrepWizard.setBatchProjet}
                          className="border-gray-300"
                        />
                      </label>
                      <label className="flex flex-col gap-1 text-sm min-w-[8rem]">
                        <span className="font-medium text-gray-700">
                          {t('support.importPrep.batchCurrencyLabel')}
                        </span>
                        <span className="text-[11px] text-gray-500 leading-snug">
                          {t('support.importPrep.batchCurrencyHint')}
                        </span>
                        <select
                          value={supportPrepWizard.batchCurrency}
                          onChange={(e) => supportPrepWizard.setBatchCurrency(e.target.value)}
                          disabled={
                            csvWriteLoading ||
                            supportPrepWizard.importLinesLoading ||
                            !supportPrepWizard.supportImportWizardModel?.rows.length
                          }
                          className="rounded border border-gray-300 bg-white px-2 py-1.5 text-sm text-gray-900 focus:ring-2 focus:ring-blue-500 focus:border-blue-500 disabled:opacity-50"
                          aria-label={t('support.importPrep.batchCurrencyLabel')}
                        >
                          <option value="">—</option>
                          <option value="EUR">EUR</option>
                          <option value="GBP">GBP</option>
                          <option value="CHF">CHF</option>
                        </select>
                      </label>
                    </div>
                    {supportPrepWizard.mappingWizardActive &&
                      supportPrepWizard.importSummary.total > 0 && (
                        <p className="mt-2 text-xs text-gray-600">
                          {t('support.importPrep.summaryLine', {
                            importable: supportPrepWizard.importSummary.importable,
                            total: supportPrepWizard.importSummary.total,
                            skipped: supportPrepWizard.importSummary.skipped,
                            duplicates: supportPrepWizard.importSummary.duplicates,
                            alerts: supportPrepWizard.importSummary.alerts,
                            currencies:
                              supportPrepWizard.importSummary.currencyParts.length > 0
                                ? supportPrepWizard.importSummary.currencyParts
                                    .map((c) => `${c.count} ${c.currency}`)
                                    .join(' · ')
                                : '—',
                            projet: supportPrepWizard.importSummary.projetMixed
                              ? t('support.importPrep.summaryProjetMixed')
                              : supportPrepWizard.importSummary.projetLabel ||
                                t('support.importPrep.summaryProjetNone'),
                          })}
                        </p>
                      )}
                    {importFileMessage && (
                      <p
                        className={`mt-2 text-sm rounded border px-2 py-1 ${uiMessageClass(
                          getUiMessageTone(importFileMessage)
                        )}`}
                      >
                        {importFileMessage}
                      </p>
                    )}
                    <div className="mt-3">
                      <ImportWizardPastePanel
                        description={t('support.importPrep.pasteDescription')}
                        disabled={supportPrepWizard.importWizardLoading}
                        onPaste={(raw, opts) =>
                          supportPrepWizard.applySupportWizardClipboardPaste(raw, opts)
                        }
                        footer={
                          <div className="mt-2 flex flex-wrap items-center gap-2">
                            {supportPrepWizard.supportImportWizardModel?.rows.length ? (
                              <button
                                type="button"
                                onClick={() => supportPrepWizard.clearWizardBatch()}
                                className="rounded-md border border-gray-300 bg-white px-3 py-1.5 text-xs font-medium text-gray-700 hover:bg-gray-100"
                              >
                                {t('support.importPrep.clearBatch')}
                              </button>
                            ) : null}
                            {supportPrepWizard.supportImportWizardModel?.rows.length ? (
                              <div className="flex flex-wrap items-center gap-1.5">
                                <span className="text-[11px] font-medium text-gray-600">
                                  {t('support.importPrep.sourcesLabel')}
                                </span>
                                {[
                                  ...new Set(
                                    supportPrepWizard.supportImportWizardModel.rows.map(
                                      (r) => r.sourceFile
                                    )
                                  ),
                                ].map((name) => (
                                  <span
                                    key={name}
                                    className="inline-flex items-center gap-1 rounded-full border border-gray-300 bg-white pl-2 pr-1 py-0.5 text-[11px] text-gray-800"
                                    title={name}
                                  >
                                    <span className="max-w-[10rem] truncate">{name}</span>
                                    <button
                                      type="button"
                                      onClick={() => supportPrepWizard.removeSourceFromBatch(name)}
                                      className="rounded-full px-1.5 text-gray-500 hover:bg-red-50 hover:text-red-700"
                                      aria-label={t('support.importPrep.sourceRemoveAria', { name })}
                                    >
                                      ×
                                    </button>
                                  </span>
                                ))}
                              </div>
                            ) : null}
                          </div>
                        }
                      />
                    </div>
                  </div>

                  <hr className="border-gray-200" />

                  <SupportImportPrepSection
                    {...supportPrepWizard}
                    sourceRowsForSuggestions={supportRowsOnly}
                    titleHeaderForSuggestions={titleColumnHeader}
                  />
                  <hr className="border-gray-200" />
                </div>
              </div>
            </div>
          )}
        </div>

        {data && !loading && typeHeader && (
          <div className="rounded-lg border border-blue-100 bg-white shadow-sm p-4 space-y-3">
              <h3 className="text-lg font-semibold text-gray-800">{t('support.addLine.title')}</h3>
              <p className="text-sm text-gray-600">
                {t('support.addLine.description')}
              </p>
              <div
                className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3 max-w-4xl"
                data-support-add-form
              >
                <label className="flex flex-col gap-1 text-sm">
                  <span className="font-medium text-gray-700">{t('support.fields.date')}</span>
                  <input
                    type="text"
                    value={draftDate}
                    onChange={(e) => setDraftDate(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key !== 'Tab' || e.shiftKey) return;
                      const monthKey = inferMonthKeyFromDateDraft(draftDate);
                      const completed = completeDateForMonth(draftDate, monthKey);
                      if (completed && draftDate.trim() !== completed) {
                        e.preventDefault();
                        setDraftDate(completed);
                        focusNextSupportDraftInput(e.currentTarget);
                        return;
                      }
                      if (draftDateSuggestions.length > 0) {
                        const first = draftDateSuggestions[0];
                        if (draftDate.trim() !== first) {
                          e.preventDefault();
                          setDraftDate(first);
                          focusNextSupportDraftInput(e.currentTarget);
                        }
                      }
                    }}
                    list={draftDateSuggestions.length > 0 ? 'support-draft-date-suggestions' : undefined}
                    placeholder={t('support.addLine.datePlaceholder')}
                    autoComplete="off"
                    className="rounded border border-gray-300 px-2 py-1.5 text-sm"
                    disabled={csvWriteLoading}
                  />
                  {draftDateSuggestions.length > 0 && (
                    <datalist id="support-draft-date-suggestions">
                      {draftDateSuggestions.map((value) => (
                        <option key={value} value={value} />
                      ))}
                    </datalist>
                  )}
                </label>
                <label className="flex flex-col gap-1 text-sm sm:col-span-2">
                  <span className="font-medium text-gray-700">{t('support.fields.title')}</span>
                  <input
                    type="text"
                    value={draftTitle}
                    onChange={(e) => setDraftTitle(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key !== 'Tab' || e.shiftKey) return;
                      if (draftTitleSuggestions.length === 0) return;
                      const first = draftTitleSuggestions[0].value;
                      if (draftTitle.trim() === first) return;
                      e.preventDefault();
                      setDraftTitle(first);
                      focusNextSupportDraftInput(e.currentTarget);
                    }}
                    list={draftTitleSuggestions.length > 0 ? 'support-draft-title-suggestions' : undefined}
                    autoComplete="off"
                    className="rounded border border-gray-300 px-2 py-1.5 text-sm"
                    disabled={csvWriteLoading}
                  />
                  {draftTitleSuggestions.length > 0 && (
                    <datalist id="support-draft-title-suggestions">
                      {draftTitleSuggestions.map((s) => (
                        <option key={`${s.value}-${s.count}`} value={s.value} />
                      ))}
                    </datalist>
                  )}
                </label>
                <label className="flex flex-col gap-1 text-sm">
                  <span className="font-medium text-gray-700">{t('support.fields.amount')}</span>
                  <input
                    type="text"
                    inputMode="decimal"
                    value={draftAmount}
                    onChange={(e) => setDraftAmount(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key !== 'Tab' || e.shiftKey) return;
                      if (draftAmountSuggestions.length === 0) return;
                      const first = draftAmountSuggestions[0].value;
                      if (draftAmount.trim() === first) return;
                      e.preventDefault();
                      setDraftAmount(first);
                      focusNextSupportDraftInput(e.currentTarget);
                    }}
                    list={draftAmountSuggestions.length > 0 ? 'support-draft-amount-suggestions' : undefined}
                    autoComplete="off"
                    className="rounded border border-gray-300 px-2 py-1.5 text-sm"
                    disabled={csvWriteLoading}
                  />
                  {draftAmountSuggestions.length > 0 && (
                    <datalist id="support-draft-amount-suggestions">
                      {draftAmountSuggestions.map((s) => (
                        <option key={`${s.value}-${s.count}`} value={s.value} />
                      ))}
                    </datalist>
                  )}
                </label>
                <label className="flex flex-col gap-1 text-sm">
                  <span className="font-medium text-gray-700">{t('support.fields.currency')}</span>
                  <select
                    value={draftCurrency}
                    onChange={(e) => setDraftCurrency(e.target.value)}
                    className="rounded border border-gray-300 px-2 py-1.5 text-sm bg-white"
                    disabled={csvWriteLoading}
                  >
                    <option value="EUR">EUR</option>
                    <option value="GBP">GBP</option>
                    <option value="CHF">CHF</option>
                  </select>
                </label>
                <label className="flex flex-col gap-1 text-sm">
                  <span className="font-medium text-gray-700">{t('support.fields.projet')}</span>
                  <ProjetSelectCell
                    rawId={draftProjet}
                    projects={projects}
                    disabled={csvWriteLoading}
                    onChange={setDraftProjet}
                    className="border-gray-300"
                  />
                </label>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={() => void handleAppendSupportLine()}
                  disabled={csvWriteLoading || !isSupportDraftComplete}
                  className="rounded border px-3 py-1.5 text-sm font-medium border-blue-600 bg-blue-600 text-white hover:bg-blue-700 disabled:cursor-not-allowed disabled:border-blue-300 disabled:bg-blue-300 disabled:text-white/80 disabled:hover:bg-blue-300"
                >
                  {csvWriteLoading ? t('common.saving') : t('support.addLine.submit')}
                </button>
                <button
                  type="button"
                  onClick={resetDraft}
                  disabled={csvWriteLoading || isSupportDraftEmpty}
                  className="rounded border px-3 py-1.5 text-sm font-medium border-gray-300 bg-white text-gray-700 hover:bg-gray-50 disabled:cursor-not-allowed disabled:border-gray-200 disabled:bg-gray-100 disabled:text-gray-400 disabled:hover:bg-gray-100"
                >
                  {t('support.addLine.clear')}
                </button>
                {addMessage && (
                  <p className={`text-sm rounded border px-2 py-1 ${uiMessageClass(getUiMessageTone(addMessage))}`}>
                    {addMessage}
                  </p>
                )}
              </div>
          </div>
        )}
        </section>

        {loading && (
          <div className="flex items-center justify-center py-12 text-gray-500">{t('common.loading')}</div>
        )}

        {error && !loading && (
          <div className="rounded-lg bg-amber-50 border border-amber-200 text-amber-800 px-4 py-3">{error}</div>
        )}

        {data && !loading && !typeHeader && (
          <div className="rounded-lg bg-amber-50 border border-amber-200 text-amber-800 px-4 py-3">
            {t('support.typeColumnMissing')}
          </div>
        )}

        {data && !loading && typeHeader && (
          <section
            className="rounded-xl border-2 border-slate-300 bg-gradient-to-b from-slate-100 to-slate-50/70 p-3 sm:p-4 space-y-4 shadow-sm"
            aria-labelledby="support-viz-zone-title"
            aria-label={t('support.zones.vizAria')}
          >
            <div className="flex flex-wrap items-center gap-2 px-0.5 pb-0.5">
              <span className="inline-flex items-center rounded-md bg-slate-700 px-2 py-0.5 text-[11px] font-semibold uppercase tracking-wide text-white">
                {t('support.zones.vizBadge')}
              </span>
              <h2 id="support-viz-zone-title" className="text-sm font-semibold text-slate-900">
                {t('support.zones.vizTitle')}
              </h2>
            </div>
          <div className="flex flex-col gap-6">
            <p className="text-sm text-slate-700 bg-white/70 border border-slate-200 rounded-lg px-3 py-2">
              {t('support.intro', {
                count: supportRowsOnly.length,
                fileValue: TRANSACTION_SOURCE_VALUE_FILE,
              })}
            </p>
            {supportRowsOnly.length === 0 ? (
              <p className="text-sm text-gray-500 px-2 py-6 text-center rounded-lg border border-dashed border-gray-200">
                {t('support.noSupportRows')}
              </p>
            ) : (
              <>
                <section
                  className="flex flex-col rounded-xl border-2 border-gray-200/90 bg-white shadow-md overflow-hidden"
                  aria-labelledby="soutien-bloc-titre-by-title"
                >
                  <header
                    className={`bg-gradient-to-br from-slate-50 to-white ${
                      titleTotalsBlockExpanded ? 'border-b-2 border-gray-200' : 'rounded-b-xl border-b-0'
                    }`}
                  >
                    <button
                      type="button"
                      className="w-full px-4 py-3 sm:py-4 text-left flex items-start gap-3 hover:bg-slate-50/90 transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-blue-500 focus-visible:ring-inset rounded-none"
                      aria-expanded={titleTotalsBlockExpanded}
                      aria-controls={
                        titleTotalsBlockExpanded ? 'soutien-panel-by-title-totals' : undefined
                      }
                      onClick={() => setTitleTotalsBlockExpanded((e) => !e)}
                    >
                      <span
                        className={`mt-1.5 shrink-0 text-gray-500 text-sm leading-none transition-transform duration-200 ${
                          titleTotalsBlockExpanded ? 'rotate-90' : ''
                        }`}
                        aria-hidden
                      >
                        ▶
                      </span>
                      <span className="min-w-0 flex-1">
                        <span
                          id="soutien-bloc-titre-by-title"
                          className="block text-xl sm:text-2xl font-bold text-gray-900 tracking-tight"
                        >
                          {t('support.titleTotals.title')}
                        </span>
                        <span className="block text-sm text-gray-500 mt-1.5">
                          {aggregateRowsSummary}
                          {titleTotalsByTitle.length > 0
                            ? `${t('support.titleTotals.distinctTitles', { count: titleTotalsByTitle.length })}${
                                titleCombineActive || combinedTitlesOnlyActive
                                  ? t('support.titleTotals.displayedRows', {
                                      count: titleTotalsDisplayRowsSorted.length,
                                    })
                                  : ''
                              }`
                            : ''}
                        </span>
                      </span>
                    </button>
                  </header>
                  {titleTotalsBlockExpanded ? (
                    <div
                      id="soutien-panel-by-title-totals"
                      className="flex flex-col min-h-0 px-4 pb-4 pt-3"
                      role="region"
                      aria-label={t('support.titleTotals.regionAria')}
                    >
                      {!titleColumnHeader || (!amountColumnHeader && !amountGbpHeader) ? (
                        <p className="text-sm text-amber-800 bg-amber-50 border border-amber-200 rounded-lg px-3 py-2">
                          {!titleColumnHeader && !amountColumnHeader && !amountGbpHeader
                            ? t('support.missing.titleAmountAll')
                            : !titleColumnHeader
                              ? t('support.missing.titleOnly')
                              : t('support.missing.amountBoth')}
                        </p>
                      ) : titleTotalsByTitle.length === 0 ? (
                        <p className="text-sm text-gray-500 py-4 text-center border border-dashed border-gray-200 rounded-lg">
                          {t('support.titleTotals.noUsableAmount')}
                        </p>
                      ) : (
                        <div className="flex flex-col gap-3">
                          {(titleTotalsByTitle.length > 0 || titleCombineState.groups.length > 0) && (
                            <div className="rounded-lg border border-slate-200 bg-slate-50/90 overflow-hidden">
                              <button
                                type="button"
                                className="w-full px-3 py-2.5 flex items-start gap-2 text-left hover:bg-slate-100/80 transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-blue-500 focus-visible:ring-inset"
                                aria-expanded={titleCombineState.regroupementPanelExpanded}
                                onClick={() =>
                                  setTitleCombineState((s) => ({
                                    ...s,
                                    regroupementPanelExpanded: !s.regroupementPanelExpanded,
                                  }))
                                }
                              >
                                <span
                                  className={`mt-0.5 shrink-0 text-gray-500 text-xs leading-none transition-transform duration-200 ${
                                    titleCombineState.regroupementPanelExpanded ? 'rotate-90' : ''
                                  }`}
                                  aria-hidden
                                >
                                  ▶
                                </span>
                                <span className="min-w-0 flex-1">
                                  <span className="block text-sm font-semibold text-gray-900">
                                    {t('support.titleCombine.title')}
                                  </span>
                                  {!titleCombineState.regroupementPanelExpanded ? (
                                    <span className="block text-xs text-gray-500 mt-0.5">
                                      {titleCombineState.groups.length === 0
                                        ? t('support.titleCombine.none')
                                        : t('support.titleCombine.groupCount', {
                                            count: titleCombineState.groups.length,
                                          })}
                                      {titleCombineState.applyCombine
                                        ? t('support.appliedToTable')
                                        : t('support.notApplied')}
                                    </span>
                                  ) : null}
                                </span>
                              </button>
                              {titleCombineState.regroupementPanelExpanded ? (
                                <div className="px-3 pb-3 pt-0 space-y-3 border-t border-slate-200/80">
                                  <div className="flex flex-wrap items-center justify-end gap-x-4 gap-y-2 pt-2">
                                    <label className="flex items-center gap-2 text-sm text-gray-700 cursor-pointer select-none shrink-0">
                                      <input
                                        type="checkbox"
                                        checked={titleCombineState.applyCombine}
                                        onChange={(e) =>
                                          setTitleCombineState((s) => ({
                                            ...s,
                                            applyCombine: e.target.checked,
                                          }))
                                        }
                                        disabled={csvWriteLoading}
                                        className="rounded border-gray-300 text-blue-600 focus:ring-blue-500"
                                      />
                                      {t('support.applyToTable')}
                                    </label>
                                    <label
                                      className={`flex items-center gap-2 text-sm select-none shrink-0 ${
                                        titleCombineActive
                                          ? 'text-gray-700 cursor-pointer'
                                          : 'text-gray-400 cursor-not-allowed'
                                      }`}
                                      title={
                                        titleCombineActive
                                          ? undefined
                                          : t('support.titleCombine.showCombinedOnlyDisabled')
                                      }
                                    >
                                      <input
                                        type="checkbox"
                                        checked={showCombinedTitlesOnly}
                                        onChange={(e) => setShowCombinedTitlesOnly(e.target.checked)}
                                        disabled={csvWriteLoading || !titleCombineActive}
                                        className="rounded border-gray-300 text-blue-600 focus:ring-blue-500 disabled:opacity-50"
                                      />
                                      {t('support.titleCombine.showCombinedOnly')}
                                    </label>
                                  </div>
                                  <p className="text-xs text-gray-600 leading-relaxed">
                                    {t('support.titleCombine.help')}
                                  </p>
                                  <div className="space-y-2">
                                    {titleCombineState.groups.map((g) => (
                                      <div
                                        key={g.id}
                                        className="rounded-md border border-gray-200 bg-white p-2.5 space-y-2 shadow-sm"
                                      >
                                        <div className="flex flex-wrap items-start gap-2 justify-between">
                                          <label className="flex flex-col gap-1 text-xs font-medium text-gray-700 flex-1 min-w-[12rem]">
                                            {t('support.titleCombine.nameLabel')}
                                            <input
                                              type="text"
                                              value={g.label}
                                              onChange={(e) =>
                                                setTitleCombineState((s) => ({
                                                  ...s,
                                                  groups: s.groups.map((x) =>
                                                    x.id === g.id ? { ...x, label: e.target.value } : x
                                                  ),
                                                }))
                                              }
                                              placeholder={t('support.titleCombine.namePlaceholder')}
                                              disabled={csvWriteLoading}
                                              className="rounded border border-gray-300 px-2 py-1.5 text-sm font-normal"
                                            />
                                          </label>
                                          <button
                                            type="button"
                                            onClick={() =>
                                              setTitleCombineState((s) => ({
                                                ...s,
                                                groups: s.groups.filter((x) => x.id !== g.id),
                                              }))
                                            }
                                            disabled={csvWriteLoading}
                                            className="rounded border border-red-200 bg-white px-2 py-1 text-xs font-medium text-red-700 hover:bg-red-50 disabled:opacity-50 shrink-0"
                                          >
                                            {t('support.actions.delete')}
                                          </button>
                                        </div>
                                        <div className="flex flex-col gap-1 text-xs font-medium text-gray-700">
                                          <span>{t('support.titleCombine.labelsToSum')}</span>
                                          <div className="rounded border border-gray-300 bg-white p-2 max-h-52 overflow-auto space-y-1.5">
                                            {titleOptionsForCombineUi.length === 0 ? (
                                              <p className="text-xs text-gray-500">{t('support.titleCombine.noLabels')}</p>
                                            ) : (
                                              titleOptionsForCombineUi.map((opt) => {
                                                const checked = g.titles.includes(opt);
                                                return (
                                                  <label
                                                    key={opt}
                                                    className="flex items-start gap-2 text-sm text-gray-700 cursor-pointer"
                                                  >
                                                    <input
                                                      type="checkbox"
                                                      checked={checked}
                                                      disabled={csvWriteLoading}
                                                      onChange={(e) => {
                                                        const nextTitles = e.target.checked
                                                          ? [...g.titles, opt]
                                                          : g.titles.filter((x) => x !== opt);
                                                        setTitleCombineState((s) => ({
                                                          ...s,
                                                          groups: rebalanceTitleCombineGroups(
                                                            s.groups,
                                                            g.id,
                                                            nextTitles
                                                          ),
                                                        }));
                                                      }}
                                                      className="mt-0.5 rounded border-gray-300 text-blue-600 focus:ring-blue-500"
                                                    />
                                                    <span>
                                                      {titleLabelFor(opt)}
                                                      {!titleKeysInCurrentTotals.has(opt) ? (
                                                        <span className="text-gray-500"> {t('support.outsideCurrentFilter')}</span>
                                                      ) : null}
                                                    </span>
                                                  </label>
                                                );
                                              })
                                            )}
                                          </div>
                                        </div>
                                      </div>
                                    ))}
                                  </div>
                                  <button
                                    type="button"
                                    onClick={() =>
                                      setTitleCombineState((s) => ({
                                        ...s,
                                        groups: [
                                          ...s.groups,
                                          { id: newTitleCombineGroupId(), label: '', titles: [] },
                                        ],
                                      }))
                                    }
                                    disabled={csvWriteLoading}
                                    className="rounded border border-blue-600 bg-white px-3 py-1.5 text-sm font-medium text-blue-700 hover:bg-blue-50 disabled:opacity-50"
                                  >
                                    {t('support.titleCombine.add')}
                                  </button>
                                </div>
                              ) : null}
                            </div>
                          )}
                        <div className="rounded-lg border border-gray-200 bg-white overflow-hidden shadow-inner">
                          <div className="overflow-auto max-h-[min(40vh,360px)] overscroll-contain">
                            <table className="w-full border-collapse text-sm min-w-[280px]">
                              <thead className="sticky top-0 bg-gray-100 border-b border-gray-200 z-10">
                                <tr>
                                  <th
                                    scope="col"
                                    className="text-left font-semibold text-gray-700 px-3 py-2 align-bottom"
                                    aria-sort={
                                      titleTotalsTableSort.key === 'title'
                                        ? titleTotalsTableSort.dir === 'asc'
                                          ? 'ascending'
                                          : 'descending'
                                        : 'none'
                                    }
                                  >
                                    <button
                                      type="button"
                                      className="-mx-1 -my-0.5 px-1 py-0.5 rounded text-left w-full min-w-0 font-semibold text-gray-700 hover:bg-gray-200/80 focus:outline-none focus-visible:ring-2 focus-visible:ring-blue-500"
                                      onClick={() =>
                                        setTitleTotalsTableSort((prev) =>
                                          prev.key === 'title'
                                            ? { key: 'title', dir: prev.dir === 'asc' ? 'desc' : 'asc' }
                                            : { key: 'title', dir: 'asc' }
                                        )
                                      }
                                    >
                                      <span className="inline-flex items-center gap-1.5">
                                        {t('support.titleTotals.columnTitle')}
                                        {titleTotalsTableSort.key === 'title' ? (
                                          <span className="tabular-nums text-xs font-normal text-gray-500" aria-hidden>
                                            {titleTotalsTableSort.dir === 'asc' ? '↑' : '↓'}
                                          </span>
                                        ) : null}
                                      </span>
                                    </button>
                                  </th>
                                  <th
                                    scope="col"
                                    className="text-right font-semibold text-gray-700 px-3 py-2 whitespace-nowrap align-bottom"
                                    aria-sort={
                                      titleTotalsTableSort.key === 'amount'
                                        ? titleTotalsTableSort.dir === 'asc'
                                          ? 'ascending'
                                          : 'descending'
                                        : 'none'
                                    }
                                  >
                                    <div className="flex justify-end">
                                      <button
                                        type="button"
                                        className="-mx-1 -my-0.5 px-1 py-0.5 rounded inline-flex items-center gap-1.5 font-semibold text-gray-700 hover:bg-gray-200/80 focus:outline-none focus-visible:ring-2 focus-visible:ring-blue-500"
                                        onClick={() =>
                                          setTitleTotalsTableSort((prev) =>
                                            prev.key === 'amount'
                                              ? { key: 'amount', dir: prev.dir === 'asc' ? 'desc' : 'asc' }
                                              : { key: 'amount', dir: 'asc' }
                                          )
                                        }
                                      >
                                        {`Σ ${getDisplayCurrencyCode(displayCurrency)}`}
                                        {titleTotalsTableSort.key === 'amount' ? (
                                          <span className="tabular-nums text-xs font-normal text-gray-500" aria-hidden>
                                            {titleTotalsTableSort.dir === 'asc' ? '↑' : '↓'}
                                          </span>
                                        ) : null}
                                      </button>
                                    </div>
                                  </th>
                                </tr>
                              </thead>
                              <tbody>
                                {titleTotalsDisplayRowsSorted.map((tot) => (
                                  <tr
                                    key={tot.rowKey}
                                    className={`border-b border-gray-100 hover:bg-gray-50/80 ${
                                      tot.rowKey.startsWith('combine:') ? 'bg-blue-50/50' : ''
                                    }`}
                                  >
                                    <td className="px-3 py-2 text-gray-800 align-top">
                                      <div className="font-medium text-gray-900">{tot.displayTitle}</div>
                                      {tot.detail ? (
                                        <div className="text-xs text-gray-500 mt-0.5 leading-snug">{tot.detail}</div>
                                      ) : null}
                                    </td>
                                    <td className="px-3 py-2 text-right tabular-nums font-medium text-gray-900 whitespace-nowrap">
                                      {formatDisplayAmount(tot.totalAmount, displayCurrency)}
                                    </td>
                                  </tr>
                                ))}
                              </tbody>
                              <tfoot>
                                <tr className="bg-slate-100/90 border-t-2 border-slate-300">
                                  <td className="px-3 py-2.5 font-semibold text-gray-900">{t('support.grandTotal')}</td>
                                  <td className="px-3 py-2.5 text-right text-base sm:text-lg font-bold text-slate-900 tabular-nums whitespace-nowrap">
                                    {formatDisplayAmount(titleTotalsGrand, displayCurrency)}
                                  </td>
                                </tr>
                              </tfoot>
                            </table>
                          </div>
                        </div>
                        </div>
                      )}
                    </div>
                  ) : null}
                </section>
                <section
                  className="flex flex-col rounded-xl border-2 border-gray-200/90 bg-white shadow-md overflow-hidden"
                  aria-labelledby="soutien-bloc-by-project"
                >
                  <header
                    className={`bg-gradient-to-br from-slate-50 to-white ${
                      projectTotalsBlockExpanded ? 'border-b-2 border-gray-200' : 'rounded-b-xl border-b-0'
                    }`}
                  >
                    <button
                      type="button"
                      className="w-full px-4 py-3 sm:py-4 text-left flex items-start gap-3 hover:bg-slate-50/90 transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-blue-500 focus-visible:ring-inset rounded-none"
                      aria-expanded={projectTotalsBlockExpanded}
                      aria-controls={projectTotalsBlockExpanded ? 'soutien-panel-by-project-totals' : undefined}
                      onClick={() => setProjectTotalsBlockExpanded((e) => !e)}
                    >
                      <span
                        className={`mt-1.5 shrink-0 text-gray-500 text-sm leading-none transition-transform duration-200 ${
                          projectTotalsBlockExpanded ? 'rotate-90' : ''
                        }`}
                        aria-hidden
                      >
                        ▶
                      </span>
                      <span className="min-w-0 flex-1">
                        <span
                          id="soutien-bloc-by-project"
                          className="block text-xl sm:text-2xl font-bold text-gray-900 tracking-tight"
                        >
                          {t('support.projectTotals.title')}
                        </span>
                        <span className="block text-sm text-gray-500 mt-1.5">
                          {aggregateRowsSummary}
                          {projectTotalsList.length > 0
                            ? `${t('support.projectTotals.projectCount', { count: projectTotalsList.length })}${
                                projectSubtotalActive && projectSubtotalDisplayRows.length > 0
                                  ? t('support.projectTotals.subtotalCount', {
                                      count: projectSubtotalDisplayRows.length,
                                    })
                                  : ''
                              }`
                            : ''}
                        </span>
                      </span>
                    </button>
                  </header>
                  {projectTotalsBlockExpanded ? (
                    <div
                      id="soutien-panel-by-project-totals"
                      className="flex flex-col min-h-0 px-4 pb-4 pt-3"
                      role="region"
                      aria-label={t('support.projectTotals.regionAria')}
                    >
                      {!projetColumnHeader || (!amountColumnHeader && !amountGbpHeader) ? (
                        <p className="text-sm text-amber-800 bg-amber-50 border border-amber-200 rounded-lg px-3 py-2">
                          {!projetColumnHeader && !amountColumnHeader && !amountGbpHeader
                            ? t('support.missing.projetAmountAll')
                            : !projetColumnHeader
                              ? t('support.missing.projetOnly')
                              : t('support.missing.amountBoth')}
                        </p>
                      ) : projectTotalsList.length === 0 ? (
                        <p className="text-sm text-gray-500 py-4 text-center border border-dashed border-gray-200 rounded-lg">
                          {t('support.projectTotals.noUsableAmount')}
                        </p>
                      ) : (
                        <div className="flex flex-col gap-3">
                          {(projectTotalsList.length > 0 || projectSubtotalState.groups.length > 0) && (
                            <div className="rounded-lg border border-slate-200 bg-slate-50/90 overflow-hidden">
                              <button
                                type="button"
                                className="w-full px-3 py-2.5 flex items-start gap-2 text-left hover:bg-slate-100/80 transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-blue-500 focus-visible:ring-inset"
                                aria-expanded={projectSubtotalState.panelExpanded}
                                onClick={() =>
                                  setProjectSubtotalState((s) => ({
                                    ...s,
                                    panelExpanded: !s.panelExpanded,
                                  }))
                                }
                              >
                                <span
                                  className={`mt-0.5 shrink-0 text-gray-500 text-xs leading-none transition-transform duration-200 ${
                                    projectSubtotalState.panelExpanded ? 'rotate-90' : ''
                                  }`}
                                  aria-hidden
                                >
                                  ▶
                                </span>
                                <span className="min-w-0 flex-1">
                                  <span className="block text-sm font-semibold text-gray-900">
                                    {t('support.subtotals.title')}
                                  </span>
                                  {!projectSubtotalState.panelExpanded ? (
                                    <span className="block text-xs text-gray-500 mt-0.5">
                                      {projectSubtotalState.groups.length === 0
                                        ? t('support.subtotals.none')
                                        : t('support.subtotals.count', {
                                            count: projectSubtotalState.groups.length,
                                          })}
                                      {projectSubtotalState.applySubtotals
                                        ? t('support.appliedToTable')
                                        : t('support.notApplied')}
                                    </span>
                                  ) : null}
                                </span>
                              </button>
                              {projectSubtotalState.panelExpanded ? (
                                <div className="px-3 pb-3 pt-0 space-y-3 border-t border-slate-200/80">
                                  <div className="flex flex-wrap items-center justify-end gap-2 pt-2">
                                    <label className="flex items-center gap-2 text-sm text-gray-700 cursor-pointer select-none shrink-0">
                                      <input
                                        type="checkbox"
                                        checked={projectSubtotalState.applySubtotals}
                                        onChange={(e) =>
                                          setProjectSubtotalState((s) => ({
                                            ...s,
                                            applySubtotals: e.target.checked,
                                          }))
                                        }
                                        disabled={csvWriteLoading}
                                        className="rounded border-gray-300 text-blue-600 focus:ring-blue-500"
                                      />
                                      {t('support.applyToTable')}
                                    </label>
                                  </div>
                                  <p className="text-xs text-gray-600 leading-relaxed">
                                    {t('support.subtotals.help')}
                                  </p>
                                  <div className="space-y-2">
                                    {projectSubtotalState.groups.map((g) => (
                                      <div
                                        key={g.id}
                                        className="rounded-md border border-gray-200 bg-white p-2.5 space-y-2 shadow-sm"
                                      >
                                        <div className="flex flex-wrap items-start gap-2 justify-between">
                                          <label className="flex flex-col gap-1 text-xs font-medium text-gray-700 flex-1 min-w-[12rem]">
                                            {t('support.subtotals.nameLabel')}
                                            <input
                                              type="text"
                                              value={g.label}
                                              onChange={(e) =>
                                                setProjectSubtotalState((s) => ({
                                                  ...s,
                                                  groups: s.groups.map((x) =>
                                                    x.id === g.id ? { ...x, label: e.target.value } : x
                                                  ),
                                                }))
                                              }
                                              placeholder={t('support.subtotals.namePlaceholder')}
                                              disabled={csvWriteLoading}
                                              className="rounded border border-gray-300 px-2 py-1.5 text-sm font-normal"
                                            />
                                          </label>
                                          <button
                                            type="button"
                                            onClick={() =>
                                              setProjectSubtotalState((s) => ({
                                                ...s,
                                                groups: s.groups.filter((x) => x.id !== g.id),
                                              }))
                                            }
                                            disabled={csvWriteLoading}
                                            className="rounded border border-red-200 bg-white px-2 py-1 text-xs font-medium text-red-700 hover:bg-red-50 disabled:opacity-50 shrink-0"
                                          >
                                            {t('support.actions.delete')}
                                          </button>
                                        </div>
                                        <div className="flex flex-col gap-1 text-xs font-medium text-gray-700">
                                          <span>{t('support.subtotals.projectsToSum')}</span>
                                          <div className="rounded border border-gray-300 bg-white p-2 max-h-52 overflow-auto space-y-1.5">
                                            {projectOptionsForSubtotalUi.length === 0 ? (
                                              <p className="text-xs text-gray-500">{t('support.subtotals.noProjects')}</p>
                                            ) : (
                                              projectOptionsForSubtotalUi.map((opt) => {
                                                const checked = g.projectKeys.includes(opt.projectKey);
                                                return (
                                                  <label
                                                    key={opt.projectKey}
                                                    className="flex items-start gap-2 text-sm text-gray-700 cursor-pointer"
                                                  >
                                                    <input
                                                      type="checkbox"
                                                      checked={checked}
                                                      disabled={csvWriteLoading}
                                                      onChange={(e) => {
                                                        const nextKeys = e.target.checked
                                                          ? [...g.projectKeys, opt.projectKey]
                                                          : g.projectKeys.filter((x) => x !== opt.projectKey);
                                                        setProjectSubtotalState((s) => ({
                                                          ...s,
                                                          groups: updateProjectSubtotalGroupKeys(
                                                            s.groups,
                                                            g.id,
                                                            nextKeys
                                                          ),
                                                        }));
                                                      }}
                                                      className="mt-0.5 rounded border-gray-300 text-blue-600 focus:ring-blue-500"
                                                    />
                                                    <span>
                                                      {opt.displayName}
                                                      {!projectKeysInCurrentTotals.has(opt.projectKey) ? (
                                                        <span className="text-gray-500"> {t('support.outsideCurrentFilter')}</span>
                                                      ) : null}
                                                    </span>
                                                  </label>
                                                );
                                              })
                                            )}
                                          </div>
                                        </div>
                                      </div>
                                    ))}
                                  </div>
                                  <button
                                    type="button"
                                    onClick={() =>
                                      setProjectSubtotalState((s) => ({
                                        ...s,
                                        groups: [
                                          ...s.groups,
                                          { id: newProjectSubtotalGroupId(), label: '', projectKeys: [] },
                                        ],
                                      }))
                                    }
                                    disabled={csvWriteLoading}
                                    className="rounded border border-blue-600 bg-white px-3 py-1.5 text-sm font-medium text-blue-700 hover:bg-blue-50 disabled:opacity-50"
                                  >
                                    {t('support.subtotals.add')}
                                  </button>
                                </div>
                              ) : null}
                            </div>
                          )}
                          <div className="rounded-lg border border-gray-200 bg-white overflow-hidden shadow-inner">
                            <div className="overflow-auto max-h-[min(40vh,360px)] overscroll-contain">
                              <table className="w-full border-collapse text-sm min-w-[280px]">
                                <thead className="sticky top-0 bg-gray-100 border-b border-gray-200 z-10">
                                  <tr>
                                    <th className="text-left font-semibold text-gray-700 px-3 py-2">{t('support.fields.projet')}</th>
                                    <th className="text-right font-semibold text-gray-700 px-3 py-2 whitespace-nowrap">
                                      {`Σ ${getDisplayCurrencyCode(displayCurrency)}`}
                                    </th>
                                  </tr>
                                </thead>
                                <tbody>
                                  {projectTotalsList.map((row) => (
                                    <tr
                                      key={row.projectKey}
                                      className="border-b border-gray-100 hover:bg-gray-50/80"
                                    >
                                      <td
                                        className="px-3 py-2 text-gray-800 align-top font-medium"
                                        style={row.color ? projetBackgroundStyle(row.color, 0.22) : undefined}
                                      >
                                        <span
                                          className={
                                            row.projectKey === '__sans_projet__'
                                              ? 'inline-flex rounded px-2 py-0.5 bg-gray-100 text-gray-700'
                                              : 'inline-flex rounded px-2 py-0.5'
                                          }
                                        >
                                          {row.displayName}
                                        </span>
                                      </td>
                                      <td className="px-3 py-2 text-right tabular-nums font-medium text-gray-900 whitespace-nowrap">
                                        {formatDisplayAmount(row.totalAmount, displayCurrency)}
                                      </td>
                                    </tr>
                                  ))}
                                  {projectSubtotalDisplayRows.map((sub) => (
                                    <tr
                                      key={sub.rowKey}
                                      className="border-b border-gray-100 bg-blue-50/50 hover:bg-blue-50/80"
                                    >
                                      <td className="px-3 py-2 text-gray-800 align-top">
                                        <div className="font-medium text-gray-900">{sub.displayLabel}</div>
                                        <div className="text-xs text-gray-500 mt-0.5 leading-snug">{sub.detail}</div>
                                      </td>
                                      <td className="px-3 py-2 text-right tabular-nums font-medium text-gray-900 whitespace-nowrap">
                                        {formatDisplayAmount(sub.totalAmount, displayCurrency)}
                                      </td>
                                    </tr>
                                  ))}
                                </tbody>
                                <tfoot>
                                  <tr className="bg-slate-100/90 border-t-2 border-slate-300">
                                    <td className="px-3 py-2.5 font-semibold text-gray-900">{t('support.grandTotal')}</td>
                                    <td className="px-3 py-2.5 text-right text-base sm:text-lg font-bold text-slate-900 tabular-nums whitespace-nowrap">
                                      {formatDisplayAmount(projectTotalsGrand, displayCurrency)}
                                    </td>
                                  </tr>
                                </tfoot>
                              </table>
                            </div>
                          </div>
                        </div>
                      )}
                    </div>
                  ) : null}
                </section>
                <hr
                  className="h-0 border-0 border-t-2 border-gray-200/90"
                  aria-hidden
                />
                <section
                  className="flex flex-col rounded-xl border-2 border-gray-200/90 bg-white shadow-md overflow-hidden"
                  aria-labelledby="soutien-bloc-titre-table"
                >
                  <header className="bg-gradient-to-br from-slate-50 to-white border-b-2 border-gray-200">
                    <div className="w-full px-4 py-3 sm:py-4 flex items-start gap-3">
                      <span className="min-w-0 flex-1">
                        <span
                          id="soutien-bloc-titre-table"
                          className="block text-xl sm:text-2xl font-bold text-gray-900 tracking-tight"
                        >
                          {t('support.table.title')}
                        </span>
                        <span className="block text-sm text-gray-500 mt-1.5">
                          {t('support.filters.shownCount', {
                            count: sortedSupportRows.length,
                            total: supportRowsOnly.length,
                          })}
                          {filterActive || dateFilterActive ? t('support.filters.activeHint') : ''}
                        </span>
                      </span>
                      {(amountColumnHeader || amountGbpHeader) && filteredViewTotal !== null ? (
                        <div className="shrink-0 ml-auto pl-2 self-center text-right min-w-0 sm:max-w-[min(100%,28rem)]">
                          <span className="block text-xs font-semibold uppercase tracking-wide text-slate-600 mb-1">
                            {`Σ ${getDisplayCurrencyCode(displayCurrency)}`}
                          </span>
                          <span className="block text-2xl sm:text-3xl font-bold text-slate-900 tabular-nums leading-tight">
                            {formatDisplayAmount(filteredViewTotal, displayCurrency)}
                          </span>
                        </div>
                      ) : null}
                    </div>
                  </header>
                  <div
                    id="soutien-panel-table"
                    className="flex flex-col min-h-0"
                    role="region"
                    aria-label={t('support.table.regionAria')}
                  >
                    {supportMonthDates.length > 0 ? (
                      <div className="w-full px-4 pt-4 pb-2">
                        <DateRangeSlider
                          minDate={supportMonthDates[0]!}
                          maxDate={supportMonthDates[supportMonthDates.length - 1]!}
                          startDate={sliderStartDate}
                          endDate={sliderEndDate}
                          onChange={handleDateRangeChange}
                          fullYearsMode={fullYearsMode}
                          onFullYearsModeChange={handleFullYearsModeChange}
                          fullYearsLabel={t('dashboard.dateRange.fullYears')}
                        />
                      </div>
                    ) : null}
                    <div className="shrink-0 px-4 py-2.5 border-b border-gray-100 bg-gray-50/80 flex flex-wrap items-center gap-3">
                      <div className="flex items-center gap-2 min-w-0">
                        <label htmlFor="soutien-col-filter" className="text-sm whitespace-nowrap text-gray-600">
                          {t('transactions.filters.column')}
                        </label>
                        <select
                          id="soutien-col-filter"
                          value={filterColumn}
                          onChange={(e) => setFilterColumn(e.target.value)}
                          className="rounded border border-gray-300 bg-white px-2 py-1.5 text-sm text-gray-800 focus:ring-2 focus:ring-blue-500 focus:border-blue-500 min-w-[120px]"
                          disabled={csvWriteLoading}
                        >
                          <option value="__all__">{t('transactions.filters.allColumns')}</option>
                          {tableDisplayHeaders.map((h) => (
                            <option key={h} value={h}>
                              {displaySupportHeaderLabel(h, displayCurrency)}
                            </option>
                          ))}
                        </select>
                      </div>
                      <div className="flex items-center gap-2 flex-1 min-w-[180px]">
                        <input
                          id="soutien-search-filter"
                          type="text"
                          placeholder={t('support.filters.placeholder')}
                          value={filterText}
                          onChange={(e) => setFilterText(e.target.value)}
                          className="flex-1 rounded border border-gray-300 bg-white px-3 py-1.5 text-sm text-gray-800 placeholder-gray-400 focus:ring-2 focus:ring-blue-500 focus:border-blue-500 min-w-0"
                          disabled={csvWriteLoading}
                          aria-label={t('support.filters.searchAria')}
                        />
                        {filterText ? (
                          <button
                            type="button"
                            onClick={() => setFilterText('')}
                            className="text-gray-500 hover:text-gray-700 text-sm whitespace-nowrap"
                          >
                            {t('transactions.filters.clear')}
                          </button>
                        ) : null}
                      </div>
                      {valueFiltersActive ? (
                        <button
                          type="button"
                          onClick={() => setColumnValueFilters({})}
                          className="text-blue-600 hover:text-blue-800 text-sm whitespace-nowrap"
                          disabled={csvWriteLoading}
                        >
                          {t('support.filters.clearValueFilters')}
                        </button>
                      ) : null}
                      <span className="text-gray-500 text-sm">
                        {t('support.filters.shownCount', {
                          count: sortedSupportRows.length,
                          total: supportRowsInDateRange.length,
                        })}
                      </span>
                    </div>
                    <div className="px-4 pt-3 pb-4">
                      <p className="text-xs font-medium uppercase tracking-wide text-gray-400 mb-2">
                        {t('transactions.title')}
                      </p>
                      <div className="rounded-lg border border-gray-200 bg-white overflow-hidden shadow-inner">
                        <div className="h-[min(50vh,520px)] overflow-auto overscroll-contain">
                          <table className="w-full border-collapse text-sm min-w-[640px]">
                            <thead className="sticky top-0 bg-gray-100 border-b border-gray-200 z-10">
                              <tr>
                                {tableDisplayHeaders.map((h) => (
                                  <th
                                    key={h}
                                    className="text-left font-semibold text-gray-700 px-3 py-2 whitespace-nowrap select-none hover:bg-gray-200 transition-colors"
                                  >
                                    <span className="inline-flex items-center gap-1 max-w-full">
                                      <button
                                        type="button"
                                        onClick={() => handleSortTable(h)}
                                        className="inline-flex items-center gap-1 min-w-0 text-left font-semibold text-gray-700 hover:text-gray-900 cursor-pointer"
                                      >
                                        <span className="truncate">
                                          {displaySupportHeaderLabel(h, displayCurrency)}
                                        </span>
                                        {sortColumn === h && (
                                          <span
                                            className="text-blue-600 shrink-0"
                                            aria-label={
                                              sortDirection === 'asc'
                                                ? t('transactions.table.sortAsc')
                                                : t('transactions.table.sortDesc')
                                            }
                                          >
                                            {sortDirection === 'asc' ? '↑' : '↓'}
                                          </span>
                                        )}
                                      </button>
                                      <ColumnValueFilter
                                        column={h}
                                        uniqueValues={uniqueValuesByColumn[h] ?? []}
                                        filters={columnValueFilters}
                                        onChange={setColumnValueFilters}
                                        getLabel={(raw) => columnValueFilterLabel(h, raw)}
                                        onSortAsc={() => handleSortTableDirection(h, 'asc')}
                                        onSortDesc={() => handleSortTableDirection(h, 'desc')}
                                        disabled={csvWriteLoading}
                                      />
                                    </span>
                                  </th>
                                ))}
                                <th className="text-left font-semibold text-gray-700 px-3 py-2 whitespace-nowrap bg-gray-100 sticky right-0 z-20 border-l border-gray-200 shadow-[-4px_0_6px_-2px_rgba(0,0,0,0.06)]">
                                  {t('support.actions.title')}
                                </th>
                              </tr>
                            </thead>
                            <tbody>
                              {sortedSupportRows.length === 0 ? (
                                <tr>
                                  <td
                                    colSpan={tableDisplayHeaders.length + 1}
                                    className="px-3 py-8 text-center text-sm text-gray-500"
                                  >
                                    {t('support.filters.noMatch')}
                                  </td>
                                </tr>
                              ) : (
                                sortedSupportRows.map((row, i) => {
                                  const dataRowIndex = data ? data.rows.findIndex((r) => r === row) : -1;
                                  const manual = dataRowIndex >= 0 && isManualRow(row);
                                  const fileImported = dataRowIndex >= 0 && isFileImportedSupportRow(row);
                                  const ignored = isRowIgnoredForSoutienTotals(row, soutienIgnoreHeader);
                                  return (
                                    <tr
                                      key={`soutien-row-${dataRowIndex}-${i}`}
                                      className={`border-b border-gray-100 hover:bg-gray-50 ${ignored ? 'opacity-65' : ''}`}
                                    >
                                      {tableDisplayHeaders.map((header) => (
                                        <td key={header} className="px-3 py-2 text-gray-800 whitespace-nowrap">
                                          {/^projet$/i.test(header) ? (
                                            dataRowIndex >= 0 ? (
                                              <ProjetSelectCell
                                                rawId={row[header] ?? ''}
                                                projects={projects}
                                                disabled={csvWriteLoading}
                                                onChange={(id) => void handleSetProjetRow(dataRowIndex, id)}
                                              />
                                            ) : (
                                              <ProjetDisplayCell rawId={row[header] ?? ''} projects={projects} />
                                            )
                                          ) : (
                                            soutienCellDisplay(
                                              header,
                                              row[header] ?? '',
                                              row,
                                              displayCurrency,
                                              amountColumnHeader,
                                              currencyColumnHeader,
                                              amountGbpHeader
                                            )
                                          )}
                                        </td>
                                      ))}
                                      <td className="px-2 py-2 whitespace-nowrap bg-gray-50/90 sticky right-0 z-[1] border-l border-gray-100 shadow-[-4px_0_6px_-2px_rgba(0,0,0,0.06)]">
                                        {manual && dataRowIndex >= 0 ? (
                                          <div className="flex flex-wrap gap-1">
                                            <button
                                              type="button"
                                              onClick={() => openEditModal(dataRowIndex)}
                                              disabled={csvWriteLoading || editOpen}
                                              className="rounded border border-blue-600 bg-white px-2 py-1 text-xs font-medium text-blue-700 hover:bg-blue-50 disabled:opacity-50"
                                            >
                                              {t('support.actions.edit')}
                                            </button>
                                            <button
                                              type="button"
                                              onClick={() => void handleDeleteManualRow(dataRowIndex)}
                                              disabled={csvWriteLoading}
                                              className="rounded border border-red-600 bg-white px-2 py-1 text-xs font-medium text-red-700 hover:bg-red-50 disabled:opacity-50"
                                            >
                                              {t('support.actions.delete')}
                                            </button>
                                          </div>
                                        ) : fileImported && dataRowIndex >= 0 ? (
                                          <div className="flex flex-wrap gap-1">
                                            <button
                                              type="button"
                                              onClick={() => void handleToggleSoutienIgnoreRow(dataRowIndex)}
                                              disabled={csvWriteLoading}
                                              className={`rounded border px-2 py-1 text-xs font-medium disabled:opacity-50 ${
                                                ignored
                                                  ? 'border-amber-600 bg-amber-50 text-amber-900 hover:bg-amber-100'
                                                  : 'border-gray-500 bg-white text-gray-800 hover:bg-gray-100'
                                              }`}
                                            >
                                              {ignored ? t('support.actions.reactivate') : t('support.actions.ignore')}
                                            </button>
                                          </div>
                                        ) : (
                                          <span className="text-gray-400 text-xs">—</span>
                                        )}
                                      </td>
                                    </tr>
                                  );
                                })
                              )}
                            </tbody>
                          </table>
                        </div>
                      </div>
                    </div>
                  </div>
                </section>
              </>
            )}
          </div>
          </section>
        )}
      </main>

      {editOpen && (
        <div
          className="fixed inset-0 z-[100] flex items-center justify-center bg-black/40 p-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="soutien-edit-title"
          onClick={() => !csvWriteLoading && closeEditModal()}
        >
          <div
            className="bg-white rounded-lg shadow-xl max-w-lg w-full p-6 space-y-4"
            onClick={(e) => e.stopPropagation()}
          >
            <h2 id="soutien-edit-title" className="text-lg font-semibold text-gray-900">
              {t('support.editModal.title')}
            </h2>
            <div className="grid grid-cols-1 gap-3">
              <label className="flex flex-col gap-1 text-sm">
                <span className="font-medium text-gray-700">{t('support.fields.date')}</span>
                <input
                  type="text"
                  value={editDate}
                  onChange={(e) => setEditDate(e.target.value)}
                  className="rounded border border-gray-300 px-2 py-1.5 text-sm"
                  disabled={csvWriteLoading}
                />
              </label>
              <label className="flex flex-col gap-1 text-sm">
                <span className="font-medium text-gray-700">{t('support.fields.title')}</span>
                <input
                  type="text"
                  value={editTitle}
                  onChange={(e) => setEditTitle(e.target.value)}
                  className="rounded border border-gray-300 px-2 py-1.5 text-sm"
                  disabled={csvWriteLoading}
                />
              </label>
              <label className="flex flex-col gap-1 text-sm">
                <span className="font-medium text-gray-700">{t('support.fields.amount')}</span>
                <input
                  type="text"
                  inputMode="decimal"
                  value={editAmount}
                  onChange={(e) => setEditAmount(e.target.value)}
                  className="rounded border border-gray-300 px-2 py-1.5 text-sm"
                  disabled={csvWriteLoading}
                />
              </label>
              <label className="flex flex-col gap-1 text-sm">
                <span className="font-medium text-gray-700">{t('support.fields.currency')}</span>
                <select
                  value={editCurrency}
                  onChange={(e) => setEditCurrency(e.target.value)}
                  className="rounded border border-gray-300 px-2 py-1.5 text-sm bg-white"
                  disabled={csvWriteLoading}
                >
                  <option value="EUR">EUR</option>
                  <option value="GBP">GBP</option>
                  <option value="CHF">CHF</option>
                </select>
              </label>
            </div>
            {editMessage && (
              <p className={`text-sm rounded border px-2 py-1 ${uiMessageClass(getUiMessageTone(editMessage))}`}>
                {editMessage}
              </p>
            )}
            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={closeEditModal}
                disabled={csvWriteLoading}
                className="rounded border border-gray-300 bg-white px-4 py-2 text-sm font-medium text-gray-700 hover:bg-gray-50"
              >
                {t('transactions.cancel')}
              </button>
              <button
                type="button"
                onClick={() => void handleSaveEdit()}
                disabled={csvWriteLoading}
                className="rounded border border-blue-600 bg-blue-600 px-4 py-2 text-sm font-medium text-white hover:bg-blue-700 disabled:opacity-50"
              >
                {csvWriteLoading ? t('common.saving') : t('support.actions.save')}
              </button>
            </div>
          </div>
        </div>
      )}
      {emptyImportConfirmOpen && (
        <div
          className="fixed inset-0 z-[100] flex items-center justify-center bg-black/40 p-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="support-empty-import-title"
          onClick={() => setEmptyImportConfirmOpen(false)}
        >
          <div
            className="bg-white rounded-lg shadow-xl max-w-md w-full p-6 space-y-4"
            onClick={(e) => e.stopPropagation()}
          >
            <h2 id="support-empty-import-title" className="text-lg font-semibold text-gray-900">
              {t('transactions.importWizard.emptyConfirmTitle')}
            </h2>
            <p className="text-sm text-gray-600">{t('support.importWizard.emptyConfirmBody')}</p>
            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setEmptyImportConfirmOpen(false)}
                className="rounded border border-gray-300 bg-white px-4 py-2 text-sm font-medium text-gray-700 hover:bg-gray-50"
              >
                {t('transactions.cancel')}
              </button>
              <button
                type="button"
                onClick={() => void handleConfirmEmptySupportImport()}
                className="rounded border border-red-600 bg-red-600 px-4 py-2 text-sm font-medium text-white hover:bg-red-700"
              >
                {t('transactions.confirm')}
              </button>
            </div>
          </div>
        </div>
      )}
    </>
  );
};

export default Support;
