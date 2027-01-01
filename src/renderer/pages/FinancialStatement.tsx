import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import {
  AccountBalanceCSVService,
  type BalanceRow,
} from '../services/AccountBalanceCSVService';
import { SourceDataCSVService } from '../services/SourceDataCSVService';
import {
  convertMovementsToDisplayCurrency,
  type CurrencySymbol,
} from '../services/EffectiveExchangeRates';
import {
  coerceDisplayCurrency,
  displayCurrencyOptionsFromWorking,
} from '../utils/displayCurrencyOptions';
import { persistDisplayCurrencyPref } from '../services/displayCurrenciesProfileService';
import { formatCurrency } from '../utils/format';
import { listBudgetYears } from '../services/annualBudgetStorage';
import {
  balancesRowToGbpByCode,
  buildFinancialStatementReport,
  filterBilanCategoriesHideZeros,
  resolveAccountsEndTarget,
  sumBalancesGbp,
  type FinancialStatementReport,
} from '../services/financialStatementReport';
import {
  buildFinancialStatementPdfHtml,
  type FinancialStatementPdfLabels,
} from '../services/financialStatementPdfHtml';
import type { TransactionsAnnualBudgetYearDto } from '@/shared/transactionQueryTypes';

const YEAR_STORAGE_KEY = 'financial-statement-selected-year';
const DISPLAY_CURRENCY_STORAGE_KEY = 'financial-statement-display-currency';
const HIDE_ZERO_ROWS_KEY = 'financial-statement-hide-zero-rows';

function loadHideZeroRows(): boolean {
  try {
    const s = localStorage.getItem(HIDE_ZERO_ROWS_KEY);
    if (s === 'true' || s === 'false') return s === 'true';
  } catch {
    /* ignore */
  }
  return false;
}

function byTypeFromAnnualBudgetDto(dto: TransactionsAnnualBudgetYearDto): Record<string, number> {
  const byType: Record<string, number> = {};
  dto.types.forEach((type, typeIndex) => {
    let typeTotal = 0;
    for (let m = 1; m <= 12; m++) {
      typeTotal += dto.byTypeAndMonthFlat[typeIndex * 12 + (m - 1)] ?? 0;
    }
    byType[type] = typeTotal;
  });
  return byType;
}

function readStoredYear(): number {
  try {
    const saved = localStorage.getItem(YEAR_STORAGE_KEY);
    if (saved) {
      const y = parseInt(saved, 10);
      if (!Number.isNaN(y) && y >= 2000 && y <= 2100) return y;
    }
  } catch {
    /* ignore */
  }
  return new Date().getFullYear();
}

function readStoredDisplayCurrency(): CurrencySymbol {
  try {
    return coerceDisplayCurrency(localStorage.getItem(DISPLAY_CURRENCY_STORAGE_KEY));
  } catch {
    return coerceDisplayCurrency(null);
  }
}

function yearOptions(selectedYear: number): number[] {
  const years = new Set(listBudgetYears());
  years.add(selectedYear);
  years.add(new Date().getFullYear());
  return Array.from(years).sort((a, b) => b - a);
}

const FinancialStatement: React.FC = () => {
  const { t, i18n } = useTranslation();
  const [selectedYear, setSelectedYear] = useState<number>(() => readStoredYear());
  const [displayCurrency, setDisplayCurrency] = useState<CurrencySymbol>(() =>
    readStoredDisplayCurrency()
  );
  const displayCurrencies = displayCurrencyOptionsFromWorking();

  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [byType, setByType] = useState<Record<string, number>>({});
  const [startRow, setStartRow] = useState<BalanceRow | null>(null);
  const [endRow, setEndRow] = useState<BalanceRow | null>(null);
  const [exporting, setExporting] = useState(false);
  const [exportMessage, setExportMessage] = useState<string | null>(null);
  const [hideZeroRows, setHideZeroRows] = useState(loadHideZeroRows);

  const startTarget = useMemo(() => new Date(selectedYear, 0, 1), [selectedYear]);
  const accountsEnd = useMemo(() => resolveAccountsEndTarget(selectedYear), [selectedYear]);
  const endTarget = accountsEnd.target;
  const endKind = accountsEnd.kind;

  const dateLocale = i18n.language?.startsWith('en') ? 'en-GB' : 'fr-FR';

  const formatStatementDate = useCallback(
    (d: Date | null | undefined, fallbackTarget?: Date) => {
      const value = d && Number.isFinite(d.getTime()) ? d : fallbackTarget;
      if (!value || !Number.isFinite(value.getTime())) {
        return t('financialStatement.pdf.dateMissing');
      }
      try {
        return new Intl.DateTimeFormat(dateLocale, {
          day: 'numeric',
          month: 'short',
          year: 'numeric',
        }).format(value);
      } catch {
        return value.toISOString().slice(0, 10);
      }
    },
    [dateLocale, t]
  );

  const displayCurrenciesKey = displayCurrencies.map((o) => o.value).join('|');

  useEffect(() => {
    setDisplayCurrency((prev) => {
      const next = coerceDisplayCurrency(prev);
      return next === prev ? prev : next;
    });
  }, [displayCurrenciesKey]);

  useEffect(() => {
    try {
      localStorage.setItem(YEAR_STORAGE_KEY, String(selectedYear));
    } catch {
      /* ignore */
    }
  }, [selectedYear]);

  useEffect(() => {
    try {
      localStorage.setItem(DISPLAY_CURRENCY_STORAGE_KEY, displayCurrency);
    } catch {
      /* ignore */
    }
    persistDisplayCurrencyPref(DISPLAY_CURRENCY_STORAGE_KEY, displayCurrency);
  }, [displayCurrency]);

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    setError(null);
    const startMs = new Date(startTarget).setHours(0, 0, 0, 0);
    const endMs = new Date(endTarget).setHours(0, 0, 0, 0);

    Promise.all([
      SourceDataCSVService.aggregateAnnualBudgetYear(selectedYear),
      AccountBalanceCSVService.loadNearestBalanceRow(startMs),
      AccountBalanceCSVService.loadNearestBalanceRow(endMs),
    ])
      .then(([agg, start, end]) => {
        if (cancelled) return;
        setByType(agg ? byTypeFromAnnualBudgetDto(agg) : {});
        setStartRow(start);
        setEndRow(end);
        if (!agg) setError(t('financialStatement.errors.noSourceData'));
      })
      .catch((err: unknown) => {
        if (cancelled) return;
        setByType({});
        setStartRow(null);
        setEndRow(null);
        setError(err instanceof Error ? err.message : t('financialStatement.errors.loadFailed'));
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, [selectedYear, startTarget, endTarget, t]);

  const bankBalanceJan1Gbp = useMemo(() => {
    const byCode = balancesRowToGbpByCode(startRow);
    return sumBalancesGbp(byCode);
  }, [startRow]);

  const report: FinancialStatementReport | null = useMemo(() => {
    if (loading) return null;
    return buildFinancialStatementReport({
      year: selectedYear,
      byType,
      bankBalanceJan1Gbp,
      startRow,
      endRow,
      startTarget,
      endTarget,
      endKind,
    });
  }, [
    loading,
    selectedYear,
    byType,
    bankBalanceJan1Gbp,
    startRow,
    endRow,
    startTarget,
    endTarget,
    endKind,
  ]);

  const startColumnLabel = useMemo(
    () => formatStatementDate(report?.accounts.startDate ?? null, startTarget),
    [formatStatementDate, report?.accounts.startDate, startTarget]
  );
  const endColumnLabel = useMemo(
    () => formatStatementDate(report?.accounts.endDate ?? null, endTarget),
    [formatStatementDate, report?.accounts.endDate, endTarget]
  );

  /** Aperçu / PDF : optionnellement sans lignes bilan entièrement à zéro. */
  const displayReport: FinancialStatementReport | null = useMemo(() => {
    if (!report) return null;
    if (!hideZeroRows) return report;
    return {
      ...report,
      bilan: {
        ...report.bilan,
        categories: filterBilanCategoriesHideZeros(report.bilan.categories),
      },
    };
  }, [report, hideZeroRows]);

  const fmtMoney = useCallback(
    (gbp: number | null | undefined) => {
      if (gbp == null || !Number.isFinite(gbp)) return '—';
      return formatCurrency(convertMovementsToDisplayCurrency(gbp, displayCurrency), displayCurrency);
    },
    [displayCurrency]
  );

  const accountsSubtitleKey =
    endKind === 'year_end'
      ? 'financialStatement.accountsPreviewSubtitleYearEnd'
      : 'financialStatement.accountsPreviewSubtitleInProgress';

  const pdfLabels = useCallback((): FinancialStatementPdfLabels => {
    return {
      title: t('financialStatement.pdf.title'),
      subtitle: t('financialStatement.pdf.subtitle', { year: '{{year}}' }),
      generatedAt: t('financialStatement.pdf.generatedAt'),
      bilanTitle: t('financialStatement.pdf.bilanTitle'),
      line: t('annualBudget.tracking.line'),
      forecast: t('annualBudget.sheet.forecast'),
      actual: t('annualBudget.sheet.actual'),
      delta: t('annualBudget.tracking.delta'),
      totalAssets: t('annualBudget.sheet.totalAssets'),
      totalLiabilities: t('annualBudget.sheet.totalLiabilities'),
      totalFundCF: t('annualBudget.sheet.totalFundCF'),
      accountsTitle: t('financialStatement.pdf.accountsTitle'),
      accountsSubtitle: t(
        endKind === 'year_end'
          ? 'financialStatement.pdf.accountsSubtitleYearEnd'
          : 'financialStatement.pdf.accountsSubtitleInProgress',
        { start: '{{start}}', end: '{{end}}' }
      ),
      account: t('financialStatement.pdf.account'),
      startColumn: startColumnLabel,
      endColumn: endColumnLabel,
      total: t('financialStatement.pdf.total'),
      noBilan: t('financialStatement.pdf.noBilan'),
      noAccounts: t('financialStatement.pdf.noAccounts'),
      dateMissing: t('financialStatement.pdf.dateMissing'),
    };
  }, [t, endKind, startColumnLabel, endColumnLabel]);

  const handleExportPdf = useCallback(async () => {
    if (!displayReport) return;
    const api = window.electronAPI;
    if (!api?.exportHtmlToPdf) {
      setExportMessage(t('financialStatement.errors.exportUnavailable'));
      return;
    }
    setExporting(true);
    setExportMessage(null);
    try {
      const html = buildFinancialStatementPdfHtml({
        report: displayReport,
        displayCurrency,
        labels: pdfLabels(),
        locale: i18n.language?.startsWith('en') ? 'en-GB' : 'fr-FR',
      });
      const defaultFileName = `bilan-${selectedYear}-${new Date().toISOString().slice(0, 10)}.pdf`;
      const result = await api.exportHtmlToPdf({ html, defaultFileName });
      if (result.canceled) {
        setExportMessage(null);
        return;
      }
      if (!result.success) {
        setExportMessage(result.error ?? t('financialStatement.errors.exportFailed'));
        return;
      }
      setExportMessage(
        result.path
          ? t('financialStatement.exportSuccessPath', { path: result.path })
          : t('financialStatement.exportSuccess')
      );
    } catch (err: unknown) {
      setExportMessage(err instanceof Error ? err.message : t('financialStatement.errors.exportFailed'));
    } finally {
      setExporting(false);
    }
  }, [displayReport, displayCurrency, pdfLabels, i18n.language, selectedYear, t]);

  const years = yearOptions(selectedYear);

  return (
    <div className="mx-auto max-w-5xl px-4 py-6 sm:px-6">
      <header className="mb-6">
        <h1 className="text-2xl font-bold tracking-tight text-gray-900 sm:text-3xl">
          {t('financialStatement.title')}
        </h1>
        <p className="mt-1 text-sm text-gray-500">{t('financialStatement.subtitle')}</p>
      </header>

      <div className="mb-6 flex flex-col gap-3 rounded-xl border border-gray-200 bg-white p-4 shadow-sm sm:flex-row sm:flex-wrap sm:items-end sm:justify-between">
        <div className="flex flex-wrap gap-4">
          <label className="flex flex-col gap-1 text-sm text-gray-700">
            <span className="font-medium">{t('financialStatement.year')}</span>
            <select
              className="rounded-md border border-gray-300 bg-white px-3 py-2 text-sm shadow-sm focus:border-blue-500 focus:outline-none focus:ring-1 focus:ring-blue-500"
              value={selectedYear}
              onChange={(e) => setSelectedYear(parseInt(e.target.value, 10))}
            >
              {years.map((y) => (
                <option key={y} value={y}>
                  {y}
                </option>
              ))}
            </select>
          </label>
          <label className="flex flex-col gap-1 text-sm text-gray-700">
            <span className="font-medium">{t('financialStatement.currency')}</span>
            <select
              className="rounded-md border border-gray-300 bg-white px-3 py-2 text-sm shadow-sm focus:border-blue-500 focus:outline-none focus:ring-1 focus:ring-blue-500"
              value={displayCurrency}
              onChange={(e) => setDisplayCurrency(e.target.value as CurrencySymbol)}
            >
              {displayCurrencies.map((opt) => (
                <option key={opt.value} value={opt.value}>
                  {opt.label}
                </option>
              ))}
            </select>
          </label>
          <label className="flex items-end gap-2 pb-2 text-sm text-gray-700 cursor-pointer select-none">
            <input
              type="checkbox"
              checked={hideZeroRows}
              onChange={(e) => {
                const next = e.target.checked;
                setHideZeroRows(next);
                try {
                  localStorage.setItem(HIDE_ZERO_ROWS_KEY, String(next));
                } catch {
                  /* ignore */
                }
              }}
              className="h-4 w-4 rounded border-gray-300 text-blue-600 focus:ring-blue-500"
            />
            <span>{t('financialStatement.hideZeroRows')}</span>
          </label>
        </div>
        <button
          type="button"
          disabled={loading || !displayReport || exporting}
          onClick={() => void handleExportPdf()}
          className="inline-flex items-center justify-center rounded-lg bg-blue-600 px-4 py-2.5 text-sm font-semibold text-white shadow-sm hover:bg-blue-700 disabled:cursor-not-allowed disabled:opacity-50"
        >
          {exporting ? t('financialStatement.exporting') : t('financialStatement.exportPdf')}
        </button>
      </div>

      {exportMessage && (
        <div className="mb-4 rounded-lg border border-emerald-200 bg-emerald-50 px-3 py-2 text-sm text-emerald-900">
          {exportMessage}
        </div>
      )}
      {error && (
        <div className="mb-4 rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-sm text-amber-900">
          {error}
        </div>
      )}

      {loading || !displayReport ? (
        <div className="py-12 text-center text-sm text-gray-500">{t('financialStatement.loading')}</div>
      ) : (
        <div className="space-y-8">
          <section className="overflow-hidden rounded-xl border border-gray-200 bg-white shadow-sm">
            <div className="border-b border-gray-100 px-4 py-3">
              <h2 className="text-lg font-semibold text-gray-900">
                {t('financialStatement.bilanPreviewTitle')}
              </h2>
              <p className="text-sm text-gray-500">
                {t('financialStatement.bilanPreviewSubtitle', { year: selectedYear })}
              </p>
            </div>
            {!displayReport.bilan.hasBudgetSheet || displayReport.bilan.categories.length === 0 ? (
              <p className="px-4 py-8 text-center text-sm text-gray-500">
                {t('financialStatement.pdf.noBilan')}
              </p>
            ) : (
              <div className="overflow-x-auto">
                <table className="min-w-full text-sm">
                  <thead className="bg-gray-50 text-left text-xs uppercase tracking-wide text-gray-500">
                    <tr>
                      <th className="px-3 py-2 font-medium">{t('annualBudget.tracking.line')}</th>
                      <th className="px-3 py-2 text-right font-medium">
                        {t('annualBudget.sheet.forecast')}
                      </th>
                      <th className="px-3 py-2 text-right font-medium">
                        {t('annualBudget.sheet.actual')}
                      </th>
                      <th className="px-3 py-2 text-right font-medium">
                        {t('annualBudget.tracking.delta')}
                      </th>
                    </tr>
                  </thead>
                  <tbody>
                    {displayReport.bilan.categories.map((cat) => (
                      <React.Fragment key={cat.id}>
                        <tr className="border-t border-gray-100 bg-slate-50/80">
                          <td className="px-3 py-2 font-semibold text-gray-900">{cat.label}</td>
                          <td className="px-3 py-2 text-right tabular-nums">{fmtMoney(cat.forecastGbp)}</td>
                          <td className="px-3 py-2 text-right tabular-nums">{fmtMoney(cat.actualGbp)}</td>
                          <td className="px-3 py-2 text-right tabular-nums">
                            {fmtMoney(cat.actualGbp - cat.forecastGbp)}
                          </td>
                        </tr>
                        {cat.lines.map((line) => (
                          <tr key={line.id} className="border-t border-gray-50">
                            <td className="px-3 py-1.5 pl-6 text-gray-700">{line.label}</td>
                            <td className="px-3 py-1.5 text-right tabular-nums text-gray-700">
                              {fmtMoney(line.forecastGbp)}
                            </td>
                            <td className="px-3 py-1.5 text-right tabular-nums text-gray-700">
                              {fmtMoney(line.actualGbp)}
                            </td>
                            <td className="px-3 py-1.5 text-right tabular-nums text-gray-700">
                              {fmtMoney(line.actualGbp - line.forecastGbp)}
                            </td>
                          </tr>
                        ))}
                      </React.Fragment>
                    ))}
                    <tr className="border-t border-gray-300 bg-gray-50 font-semibold">
                      <td className="px-3 py-2">{t('annualBudget.sheet.totalAssets')}</td>
                      <td className="px-3 py-2 text-right tabular-nums">
                        {fmtMoney(displayReport.bilan.totalAssetsForecastGbp)}
                      </td>
                      <td className="px-3 py-2 text-right tabular-nums">
                        {fmtMoney(displayReport.bilan.totalAssetsActualGbp)}
                      </td>
                      <td className="px-3 py-2 text-right tabular-nums">
                        {fmtMoney(
                          displayReport.bilan.totalAssetsActualGbp -
                            displayReport.bilan.totalAssetsForecastGbp
                        )}
                      </td>
                    </tr>
                    <tr className="border-t border-gray-200 bg-gray-50 font-semibold">
                      <td className="px-3 py-2">{t('annualBudget.sheet.totalLiabilities')}</td>
                      <td className="px-3 py-2 text-right tabular-nums">
                        {fmtMoney(displayReport.bilan.totalLiabilitiesForecastGbp)}
                      </td>
                      <td className="px-3 py-2 text-right tabular-nums">
                        {fmtMoney(displayReport.bilan.totalLiabilitiesActualGbp)}
                      </td>
                      <td className="px-3 py-2 text-right tabular-nums">
                        {fmtMoney(
                          displayReport.bilan.totalLiabilitiesActualGbp -
                            displayReport.bilan.totalLiabilitiesForecastGbp
                        )}
                      </td>
                    </tr>
                    <tr className="border-t-2 border-gray-900 bg-indigo-50 font-bold">
                      <td className="px-3 py-2">{t('annualBudget.sheet.totalFundCF')}</td>
                      <td className="px-3 py-2 text-right tabular-nums">
                        {fmtMoney(displayReport.bilan.totalFundCfForecastGbp)}
                      </td>
                      <td className="px-3 py-2 text-right tabular-nums">
                        {fmtMoney(displayReport.bilan.totalFundCfActualGbp)}
                      </td>
                      <td className="px-3 py-2 text-right tabular-nums">
                        {fmtMoney(
                          displayReport.bilan.totalFundCfActualGbp -
                            displayReport.bilan.totalFundCfForecastGbp
                        )}
                      </td>
                    </tr>
                  </tbody>
                </table>
              </div>
            )}
          </section>

          <section className="overflow-hidden rounded-xl border border-gray-200 bg-white shadow-sm">
            <div className="border-b border-gray-100 px-4 py-3">
              <h2 className="text-lg font-semibold text-gray-900">
                {t('financialStatement.accountsPreviewTitle')}
              </h2>
              <p className="text-sm text-gray-500">
                {t(accountsSubtitleKey, {
                  start: startColumnLabel,
                  end: endColumnLabel,
                  year: selectedYear,
                  nextYear: selectedYear + 1,
                })}
              </p>
            </div>
            {displayReport.accounts.rows.length === 0 ? (
              <p className="px-4 py-8 text-center text-sm text-gray-500">
                {t('financialStatement.pdf.noAccounts')}
              </p>
            ) : (
              <div className="overflow-x-auto">
                <table className="min-w-full text-sm">
                  <thead className="bg-gray-50 text-left text-xs uppercase tracking-wide text-gray-500">
                    <tr>
                      <th className="px-3 py-2 font-medium">{t('financialStatement.pdf.account')}</th>
                      <th className="px-3 py-2 text-right font-medium">{startColumnLabel}</th>
                      <th className="px-3 py-2 text-right font-medium">{endColumnLabel}</th>
                      <th className="px-3 py-2 text-right font-medium">
                        {t('annualBudget.tracking.delta')}
                      </th>
                    </tr>
                  </thead>
                  <tbody>
                    {displayReport.accounts.rows.map((row) => (
                      <tr key={row.code} className="border-t border-gray-100">
                        <td className="px-3 py-2 text-gray-900">{row.label}</td>
                        <td className="px-3 py-2 text-right tabular-nums">{fmtMoney(row.startGbp)}</td>
                        <td className="px-3 py-2 text-right tabular-nums">
                          {fmtMoney(row.endGbp)}
                        </td>
                        <td className="px-3 py-2 text-right tabular-nums">{fmtMoney(row.deltaGbp)}</td>
                      </tr>
                    ))}
                    <tr className="border-t border-gray-300 bg-gray-50 font-semibold">
                      <td className="px-3 py-2">{t('financialStatement.pdf.total')}</td>
                      <td className="px-3 py-2 text-right tabular-nums">
                        {fmtMoney(displayReport.accounts.totalStartGbp)}
                      </td>
                      <td className="px-3 py-2 text-right tabular-nums">
                        {fmtMoney(displayReport.accounts.totalEndGbp)}
                      </td>
                      <td className="px-3 py-2 text-right tabular-nums">
                        {fmtMoney(displayReport.accounts.totalDeltaGbp)}
                      </td>
                    </tr>
                  </tbody>
                </table>
              </div>
            )}
          </section>
        </div>
      )}
    </div>
  );
};

export default FinancialStatement;
