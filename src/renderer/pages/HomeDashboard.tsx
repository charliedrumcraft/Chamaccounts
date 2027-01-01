import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { format as formatDateFns, type Locale } from 'date-fns';
import { enUS, fr as frLocale } from 'date-fns/locale';
import { Chart as ChartJS, ChartOptions, Filler, registerables } from 'chart.js';
import { Line } from 'react-chartjs-2';
import MonthlyDataChecklist from '../components/MonthlyDataChecklist';
import { SourceDataCSVService } from '../services/SourceDataCSVService';
import { SupportDataCSVService } from '../services/SupportDataCSVService';
import { AccountBalanceCSVService, type BalanceRow } from '../services/AccountBalanceCSVService';
import {
  buildMonthlyOverviewSummary,
  currentMonthKey,
  parseMonthKey,
  shiftMonthKey,
  type MonthlyInsight,
  type MonthlyOverviewSummary,
} from '../services/monthlyOverviewSummary';
import {
  buildAccountsMonthOverview,
  buildAnnualYearOverview,
  type AccountsCompareMode,
  type AccountsMonthOverview,
  type AnnualYearOverview,
} from '../services/homeDashboardExtras';
import {
  type CurrencySymbol,
} from '../services/EffectiveExchangeRates';
import {
  coerceDisplayCurrency,
  displayCurrencyOptionsFromWorking,
} from '../utils/displayCurrencyOptions';
import { formatCurrency } from '../utils/format';
import type {
  MonthlyTotalDto,
  TransactionsAnnualBudgetYearDto,
} from '@/shared/transactionQueryTypes';
import type { SourceDataResult } from '../services/SourceDataCSVService';
import { useSupportModuleEnabled } from '../hooks/useSupportModuleEnabled';

ChartJS.register(...registerables, Filler);

const HOME_DISPLAY_CURRENCY_KEY = 'home-dashboard-display-currency';
const HOME_SELECTED_MONTH_KEY = 'home-dashboard-selected-month';
const HOME_ACCOUNTS_COMPARE_KEY = 'home-dashboard-accounts-compare';

const ACCOUNTS_COMPARE_MODES: AccountsCompareMode[] = [
  'prevMonth',
  'jan1',
  'threeMonths',
];

function readAccountsCompareMode(): AccountsCompareMode {
  try {
    const saved = localStorage.getItem(HOME_ACCOUNTS_COMPARE_KEY);
    if (saved === 'prevMonth' || saved === 'jan1' || saved === 'threeMonths') {
      return saved;
    }
  } catch {
    /* ignore */
  }
  return 'prevMonth';
}

function readHomeDisplayCurrency(): CurrencySymbol {
  try {
    const saved = localStorage.getItem(HOME_DISPLAY_CURRENCY_KEY);
    return coerceDisplayCurrency(saved) as CurrencySymbol;
  } catch {
    return coerceDisplayCurrency(null) as CurrencySymbol;
  }
}

function readHomeSelectedMonth(): string {
  try {
    const saved = localStorage.getItem(HOME_SELECTED_MONTH_KEY);
    if (saved && parseMonthKey(saved)) return saved;
  } catch {
    /* ignore */
  }
  return currentMonthKey();
}

function formatMonthOptionLabel(monthKey: string, locale: Locale): string {
  const parsed = parseMonthKey(monthKey);
  if (!parsed) return monthKey;
  return formatDateFns(new Date(parsed.year, parsed.month - 1, 1), 'MMMM yyyy', {
    locale,
  });
}

function insightCaption(
  insight: MonthlyInsight,
  currency: CurrencySymbol,
  t: (key: string, opts?: Record<string, string | number>) => string
): string {
  const type = insight.type;
  const remaining = formatCurrency(insight.remaining, currency);
  const budget = formatCurrency(insight.budget, currency);
  const actual = formatCurrency(insight.actual, currency);
  const over = formatCurrency(insight.over, currency);

  if (insight.kind === 'underPace') {
    if (insight.side === 'income') {
      return t('homeDashboard.positives.incomeAhead', { type, actual, budget });
    }
    return t('homeDashboard.positives.underPace', { type, remaining });
  }
  if (insight.kind === 'underBudget') {
    if (insight.side === 'income') {
      return t('homeDashboard.positives.incomeAhead', { type, actual, budget });
    }
    return t('homeDashboard.positives.underBudget', { type, remaining, budget });
  }
  if (insight.kind === 'overBudget') {
    return t('homeDashboard.vigilance.overBudget', { type, over, actual, budget });
  }
  if (insight.side === 'income') {
    return t('homeDashboard.vigilance.incomeBehind', {
      type,
      pct: insight.pct,
      elapsed: insight.elapsedPct,
    });
  }
  return t('homeDashboard.vigilance.aheadPace', {
    type,
    pct: insight.pct,
    elapsed: insight.elapsedPct,
  });
}

/** Barre réalisé / budget pour un insight positif ou vigilance. */
function InsightBarRow({
  insight,
  currency,
  tone,
}: {
  insight: MonthlyInsight;
  currency: CurrencySymbol;
  tone: 'positive' | 'vigilance';
}) {
  const { t } = useTranslation();
  const budget = Math.max(insight.budget, 0);
  const actual = Math.max(insight.actual, 0);
  const ratio = budget > 0.005 ? actual / budget : actual > 0 ? 1 : 0;
  const fillPct = Math.min(100, ratio * 100);
  const exceeded = budget > 0.005 && actual > budget;
  const showPace =
    insight.kind === 'underPace' || insight.kind === 'aheadPace';
  const pacePct = Math.min(100, Math.max(0, insight.elapsedPct));

  const trackClass =
    tone === 'positive'
      ? 'bg-emerald-200/80'
      : exceeded
        ? 'bg-red-200'
        : 'bg-amber-200/80';
  const barClass =
    tone === 'positive'
      ? 'bg-emerald-600'
      : exceeded
        ? 'bg-red-500'
        : 'bg-amber-500';
  const labelClass =
    tone === 'positive'
      ? 'text-emerald-950'
      : exceeded
        ? 'text-red-950'
        : 'text-amber-950';
  const metaClass =
    tone === 'positive'
      ? 'text-emerald-800/80'
      : exceeded
        ? 'text-red-800/80'
        : 'text-amber-900/80';

  return (
    <li className="space-y-1">
      <div className="flex items-baseline justify-between gap-2">
        <span className={`min-w-0 truncate text-sm font-medium ${labelClass}`} title={insight.type}>
          {insight.type}
        </span>
        <span className={`shrink-0 text-sm tabular-nums ${metaClass}`}>
          {formatCurrency(actual, currency)}
          {budget > 0.005 ? ` / ${formatCurrency(budget, currency)}` : ''}
          <span className="ml-1 opacity-80">({insight.pct}%)</span>
        </span>
      </div>
      <div
        className={`relative h-2.5 overflow-hidden rounded-full ${trackClass}`}
        title={insightCaption(insight, currency, t)}
      >
        <div
          className={`h-full rounded-full ${barClass}`}
          style={{ width: `${fillPct}%` }}
        />
        {showPace && (
          <span
            className="absolute top-0 bottom-0 w-0.5 bg-slate-700/55"
            style={{ left: `calc(${pacePct}% - 1px)` }}
            title={`${pacePct}%`}
            aria-hidden
          />
        )}
      </div>
    </li>
  );
}

function KpiCard({
  label,
  value,
  tone,
}: {
  label: string;
  value: string;
  tone?: 'neutral' | 'good' | 'bad';
}) {
  const toneClass =
    tone === 'good'
      ? 'border-emerald-200 bg-emerald-50/80'
      : tone === 'bad'
        ? 'border-red-200 bg-red-50/80'
        : 'border-slate-200 bg-white';
  const valueClass =
    tone === 'good'
      ? 'text-emerald-800'
      : tone === 'bad'
        ? 'text-red-800'
        : 'text-slate-900';
  return (
    <div className={`rounded-xl border px-3 py-2.5 shadow-sm ${toneClass}`}>
      <p className="text-xs font-semibold uppercase tracking-wide text-slate-500">{label}</p>
      <p className={`mt-0.5 text-xl font-bold tabular-nums leading-tight ${valueClass}`}>{value}</p>
    </div>
  );
}

function ProgressMini({
  label,
  actual,
  budget,
  kind,
  currency,
}: {
  label: string;
  actual: number;
  budget: number;
  kind: 'expense' | 'income';
  currency: CurrencySymbol;
}) {
  const { t } = useTranslation();
  const ratio = budget > 0.005 ? actual / budget : actual > 0 ? 1 : 0;
  const pct = Math.round(ratio * 100);
  const exceeded = budget > 0.005 && actual > budget;
  const fill = Math.min(100, ratio * 100);
  const track =
    exceeded
      ? kind === 'expense'
        ? 'bg-red-100'
        : 'bg-emerald-100'
      : 'bg-slate-200';
  const bar =
    exceeded
      ? kind === 'expense'
        ? 'bg-red-500'
        : 'bg-emerald-500'
      : kind === 'expense'
        ? 'bg-slate-500'
        : 'bg-sky-600';

  return (
    <div className="space-y-1">
      <div className="flex items-baseline justify-between gap-2">
        <span className="text-sm font-medium text-slate-700">{label}</span>
        <span className="text-sm tabular-nums text-slate-500">
          {formatCurrency(actual, currency)}
          {budget > 0.005 ? ` / ${formatCurrency(budget, currency)}` : ''}
        </span>
      </div>
      <div className={`h-2.5 overflow-hidden rounded-full ${track}`}>
        <div className={`h-full rounded-full ${bar}`} style={{ width: `${fill}%` }} />
      </div>
      <div className="flex items-baseline justify-between gap-2">
        <p className="text-sm text-slate-500">
          {kind === 'expense'
            ? t('homeDashboard.budget.expenseUsed', { pct })
            : t('homeDashboard.budget.incomeReached', { pct })}
        </p>
        {budget > 0.005 && (
          <p className="text-sm font-medium tabular-nums text-slate-700">
            {t('homeDashboard.budget.monthlyBudget')}: {formatCurrency(budget, currency)}
          </p>
        )}
      </div>
    </div>
  );
}

function AnnualBudgetBlock({
  overview,
  currency,
}: {
  overview: AnnualYearOverview;
  currency: CurrencySymbol;
}) {
  const { t } = useTranslation();
  const elapsedPct = Math.round(overview.yearElapsed * 100);

  const projectionComments = useMemo(() => {
    const comments: { key: string; tone: 'good' | 'bad' | 'neutral'; text: string }[] = [];
    const near = 0.005;

    if (overview.expenseProjected != null && overview.expenseBudget > near) {
      const diff = overview.expenseProjected - overview.expenseBudget;
      if (diff > near) {
        comments.push({
          key: 'expense-over',
          tone: 'bad',
          text: t('homeDashboard.annual.expenseOver', {
            amount: formatCurrency(diff, currency),
          }),
        });
      } else if (diff < -near) {
        comments.push({
          key: 'expense-under',
          tone: 'good',
          text: t('homeDashboard.annual.expenseUnder', {
            amount: formatCurrency(Math.abs(diff), currency),
          }),
        });
      } else {
        comments.push({
          key: 'expense-ok',
          tone: 'neutral',
          text: t('homeDashboard.annual.expenseOnTrack'),
        });
      }
    }

    if (overview.incomeProjected != null && overview.incomeBudget > near) {
      const diff = overview.incomeProjected - overview.incomeBudget;
      if (diff > near) {
        comments.push({
          key: 'income-over',
          tone: 'good',
          text: t('homeDashboard.annual.incomeOver', {
            amount: formatCurrency(diff, currency),
          }),
        });
      } else if (diff < -near) {
        comments.push({
          key: 'income-under',
          tone: 'bad',
          text: t('homeDashboard.annual.incomeUnder', {
            amount: formatCurrency(Math.abs(diff), currency),
          }),
        });
      } else {
        comments.push({
          key: 'income-ok',
          tone: 'neutral',
          text: t('homeDashboard.annual.incomeOnTrack'),
        });
      }
    }

    return comments;
  }, [overview, currency, t]);

  const buildProjectionChartData = useCallback(
    (kind: 'expense' | 'income') => {
      const actualColor = kind === 'expense' ? '#0f766e' : '#0369a1';
      return {
        labels: overview.points.map((p) => p.label),
        datasets: [
          {
            label: t('homeDashboard.annual.legendBudget'),
            data: overview.points.map((p) =>
              kind === 'expense' ? p.expenseBudgetPace : p.incomeBudgetPace
            ),
            borderColor: '#94a3b8',
            backgroundColor: 'transparent',
            borderDash: [4, 4],
            borderWidth: 1.5,
            pointRadius: 0,
            tension: 0,
          },
          {
            label: t('homeDashboard.annual.legendActual'),
            data: overview.points.map((p) =>
              kind === 'expense' ? p.expenseActual : p.incomeActual
            ),
            borderColor: actualColor,
            backgroundColor: 'transparent',
            borderWidth: 2,
            pointRadius: 0,
            spanGaps: false,
            fill: false,
            tension: 0.15,
          },
          {
            label: t('homeDashboard.annual.legendProjection'),
            data: overview.points.map((p) =>
              kind === 'expense' ? p.expenseProjection : p.incomeProjection
            ),
            borderColor: '#d97706',
            backgroundColor: 'transparent',
            borderDash: [2, 3],
            borderWidth: 1.5,
            pointRadius: 0,
            spanGaps: false,
            tension: 0,
          },
        ],
      };
    },
    [overview.points, t]
  );

  const expenseChartData = useMemo(
    () => buildProjectionChartData('expense'),
    [buildProjectionChartData]
  );
  const incomeChartData = useMemo(
    () => buildProjectionChartData('income'),
    [buildProjectionChartData]
  );

  const chartOptions: ChartOptions<'line'> = useMemo(
    () => ({
      responsive: true,
      maintainAspectRatio: false,
      plugins: {
        legend: {
          display: true,
          position: 'bottom',
          labels: { boxWidth: 12, font: { size: 11 }, padding: 10 },
        },
        tooltip: {
          callbacks: {
            label: (ctx) => {
              const v = ctx.parsed.y;
              if (v == null || Number.isNaN(v)) return `${ctx.dataset.label}: —`;
              return `${ctx.dataset.label}: ${formatCurrency(v, currency)}`;
            },
          },
        },
      },
      scales: {
        x: {
          ticks: { font: { size: 11 }, maxRotation: 0 },
          grid: { display: false },
        },
        y: {
          ticks: {
            font: { size: 11 },
            callback: (value) => {
              const n = typeof value === 'number' ? value : Number(value);
              if (!Number.isFinite(n)) return '';
              return formatCurrency(n, currency);
            },
          },
          grid: { color: 'rgba(148, 163, 184, 0.25)' },
        },
      },
    }),
    [currency]
  );

  if (!overview.hasBudget) {
    return (
      <section className="flex flex-col rounded-xl border border-indigo-200 bg-indigo-50/30 p-3 shadow-sm">
        <div className="mb-2 flex items-center justify-between gap-2">
          <h2 className="text-base font-bold text-indigo-950">
            {t('homeDashboard.annual.title')}
          </h2>
          <Link
            to="/annual-budget"
            className="text-sm font-semibold text-indigo-800 hover:underline"
          >
            {t('homeDashboard.annual.openBudget')}
          </Link>
        </div>
        <p className="text-sm text-indigo-900/70">
          {t('homeDashboard.annual.noBudget', { year: overview.year })}
        </p>
        <Link
          to="/annual-budget"
          className="mt-2 inline-flex w-fit rounded-md bg-indigo-700 px-2.5 py-1.5 text-sm font-semibold text-white hover:bg-indigo-800"
        >
          {t('homeDashboard.annual.defineCta')}
        </Link>
      </section>
    );
  }

  return (
    <section className="flex flex-col rounded-xl border border-indigo-200 bg-indigo-50/30 p-3 shadow-sm">
      <div className="mb-2 flex items-center justify-between gap-2">
        <h2 className="text-base font-bold text-indigo-950">
          {t('homeDashboard.annual.title')}
        </h2>
        <Link
          to="/annual-budget"
          className="text-sm font-semibold text-indigo-800 hover:underline"
        >
          {t('homeDashboard.annual.openBudget')}
        </Link>
      </div>

      <div className="mb-2 grid grid-cols-2 gap-2">
        <div className="rounded-lg border border-indigo-100 bg-white/80 px-2 py-1.5">
          <p className="text-xs font-semibold uppercase tracking-wide text-indigo-800/70">
            {t('homeDashboard.annual.expenseBudget')}
          </p>
          <p className="text-base font-bold tabular-nums text-indigo-950">
            {formatCurrency(overview.expenseBudget, currency)}
          </p>
          <p className="text-sm tabular-nums text-indigo-900/80">
            {t('homeDashboard.annual.ytd')}: {formatCurrency(overview.expenseYtd, currency)}
          </p>
          {overview.expenseProjected != null && (
            <p className="text-sm tabular-nums text-amber-800">
              {t('homeDashboard.annual.projected')}:{' '}
              {formatCurrency(overview.expenseProjected, currency)}
            </p>
          )}
        </div>
        <div className="rounded-lg border border-indigo-100 bg-white/80 px-2 py-1.5">
          <p className="text-xs font-semibold uppercase tracking-wide text-indigo-800/70">
            {t('homeDashboard.annual.incomeBudget')}
          </p>
          <p className="text-base font-bold tabular-nums text-indigo-950">
            {formatCurrency(overview.incomeBudget, currency)}
          </p>
          <p className="text-sm tabular-nums text-indigo-900/80">
            {t('homeDashboard.annual.ytd')}: {formatCurrency(overview.incomeYtd, currency)}
          </p>
          {overview.incomeProjected != null && (
            <p className="text-sm tabular-nums text-amber-800">
              {t('homeDashboard.annual.projected')}:{' '}
              {formatCurrency(overview.incomeProjected, currency)}
            </p>
          )}
        </div>
      </div>

      {projectionComments.length > 0 && (
        <ul className="mb-2 space-y-1">
          {projectionComments.map((c) => (
            <li
              key={c.key}
              className={`rounded-md px-2.5 py-1.5 text-sm leading-snug ${
                c.tone === 'good'
                  ? 'bg-emerald-50 text-emerald-900 ring-1 ring-emerald-200'
                  : c.tone === 'bad'
                    ? 'bg-amber-50 text-amber-950 ring-1 ring-amber-200'
                    : 'bg-slate-50 text-slate-700 ring-1 ring-slate-200'
              }`}
            >
              {c.text}
            </li>
          ))}
        </ul>
      )}

      <p className="mb-1 text-sm text-indigo-900/70">
        {t('homeDashboard.annual.pace', { pct: elapsedPct })}
      </p>
      <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
        <div>
          <p className="mb-1 text-xs font-semibold uppercase tracking-wide text-indigo-800/70">
            {t('homeDashboard.annual.chartTitleExpenses')}
          </p>
          <div className="h-36 min-h-[9rem]">
            <Line data={expenseChartData} options={chartOptions} />
          </div>
        </div>
        <div>
          <p className="mb-1 text-xs font-semibold uppercase tracking-wide text-indigo-800/70">
            {t('homeDashboard.annual.chartTitleIncome')}
          </p>
          <div className="h-36 min-h-[9rem]">
            <Line data={incomeChartData} options={chartOptions} />
          </div>
        </div>
      </div>
    </section>
  );
}

function AccountsMonthBlock({
  overview,
  currency,
  compareMode,
  onCompareModeChange,
  compareYear,
}: {
  overview: AccountsMonthOverview;
  currency: CurrencySymbol;
  compareMode: AccountsCompareMode;
  onCompareModeChange: (mode: AccountsCompareMode) => void;
  compareYear: number;
}) {
  const { t } = useTranslation();
  const deltaLabel = t(`homeDashboard.accounts.delta.${compareMode}`);

  return (
    <section className="flex flex-col rounded-xl border border-slate-200 bg-white p-3 shadow-sm">
      <div className="mb-2 flex items-start justify-between gap-2">
        <div className="min-w-0">
          <h2 className="text-base font-bold text-slate-900">{t('homeDashboard.accounts.title')}</h2>
          <p className="text-sm text-slate-500">{t('homeDashboard.accounts.subtitle')}</p>
        </div>
        <Link
          to="/account-balance"
          className="shrink-0 text-sm font-semibold text-slate-700 hover:underline"
        >
          {t('homeDashboard.accounts.openBalances')}
        </Link>
      </div>

      <label className="mb-2 flex flex-wrap items-center gap-2">
        <span className="text-xs font-semibold uppercase tracking-wide text-slate-500">
          {t('homeDashboard.accounts.compareLabel')}
        </span>
        <select
          value={compareMode}
          onChange={(e) => onCompareModeChange(e.target.value as AccountsCompareMode)}
          className="rounded-md border border-slate-300 bg-white px-2 py-1 text-sm text-slate-800 outline-none focus:ring-2 focus:ring-slate-300"
          aria-label={t('homeDashboard.accounts.compareLabel')}
        >
          {ACCOUNTS_COMPARE_MODES.map((mode) => (
            <option key={mode} value={mode}>
              {mode === 'jan1'
                ? t('homeDashboard.accounts.compare.jan1', { year: compareYear })
                : t(`homeDashboard.accounts.compare.${mode}`)}
            </option>
          ))}
        </select>
      </label>

      {!overview.hasData ? (
        <p className="text-sm text-slate-500">{t('homeDashboard.accounts.empty')}</p>
      ) : (
        <div className="flex min-h-0 flex-1 flex-col gap-2">
          <div className="flex items-baseline justify-between gap-2">
            <div>
              <p className="text-xs font-semibold uppercase tracking-wide text-slate-500">
                {t('homeDashboard.accounts.total')}
              </p>
              <p className="text-base font-bold tabular-nums text-slate-900">
                {formatCurrency(overview.total, currency)}
              </p>
            </div>
            {overview.totalDelta != null ? (
              <p
                className={`text-sm font-semibold tabular-nums ${
                  overview.totalDelta > 0.005
                    ? 'text-emerald-700'
                    : overview.totalDelta < -0.005
                      ? 'text-red-700'
                      : 'text-slate-500'
                }`}
              >
                {overview.totalDelta > 0 ? '+' : ''}
                {formatCurrency(overview.totalDelta, currency)}
                <span className="ml-1 text-xs font-medium text-slate-500">{deltaLabel}</span>
              </p>
            ) : (
              <p className="text-xs text-slate-500">{t('homeDashboard.accounts.compareMissing')}</p>
            )}
          </div>
          <ul className="min-h-0 flex-1 space-y-1 overflow-auto">
            {overview.accounts.map((row) => (
              <li
                key={row.code}
                className="flex items-baseline justify-between gap-2 text-sm"
              >
                <span className="min-w-0 truncate text-slate-800" title={row.label}>
                  {row.label}
                </span>
                <span className="shrink-0 tabular-nums text-slate-900">
                  {formatCurrency(row.amount, currency)}
                  {row.delta != null && (
                    <span
                      className={`ml-1.5 text-xs ${
                        row.delta > 0.005
                          ? 'text-emerald-700'
                          : row.delta < -0.005
                            ? 'text-red-700'
                            : 'text-slate-400'
                      }`}
                    >
                      {row.delta > 0 ? '+' : ''}
                      {formatCurrency(row.delta, currency)}
                    </span>
                  )}
                </span>
              </li>
            ))}
          </ul>
        </div>
      )}
    </section>
  );
}

const HomeDashboard: React.FC = () => {
  const { t, i18n } = useTranslation();
  const supportModuleEnabled = useSupportModuleEnabled();
  const [displayCurrency, setDisplayCurrency] = useState<CurrencySymbol>(() =>
    readHomeDisplayCurrency()
  );
  const [selectedMonth, setSelectedMonth] = useState<string>(() => readHomeSelectedMonth());
  const [accountsCompareMode, setAccountsCompareMode] = useState<AccountsCompareMode>(() =>
    readAccountsCompareMode()
  );
  const [loading, setLoading] = useState(true);
  const [monthlyTotals, setMonthlyTotals] = useState<MonthlyTotalDto[] | null>(null);
  const [support, setSupport] = useState<SourceDataResult | null>(null);
  const [annualAgg, setAnnualAgg] = useState<TransactionsAnnualBudgetYearDto | null>(null);
  const [balanceRows, setBalanceRows] = useState<BalanceRow[] | null>(null);

  const displayCurrencies = useMemo(() => displayCurrencyOptionsFromWorking(), []);
  const thisMonthKey = currentMonthKey();
  const isCurrentMonth = selectedMonth === thisMonthKey;
  const dateLocale = i18n.language?.startsWith('fr') ? frLocale : enUS;

  const monthTitle = useMemo(
    () => formatMonthOptionLabel(selectedMonth, dateLocale),
    [selectedMonth, dateLocale]
  );

  const selectableMonths = useMemo(() => {
    const set = new Set<string>();
    set.add(thisMonthKey);
    set.add(selectedMonth);
    for (const row of monthlyTotals ?? []) {
      if (row.monthKey) set.add(row.monthKey);
    }
    // Une fenêtre autour du mois courant pour naviguer même sans données.
    for (let d = -18; d <= 1; d += 1) {
      set.add(shiftMonthKey(thisMonthKey, d));
    }
    return [...set].sort((a, b) => b.localeCompare(a));
  }, [monthlyTotals, thisMonthKey, selectedMonth]);

  const setDisplayCurrencyPersist = useCallback((currency: CurrencySymbol) => {
    const next = coerceDisplayCurrency(currency) as CurrencySymbol;
    setDisplayCurrency(next);
    try {
      localStorage.setItem(HOME_DISPLAY_CURRENCY_KEY, next);
    } catch {
      /* ignore */
    }
  }, []);

  const setSelectedMonthPersist = useCallback((monthKey: string) => {
    if (!parseMonthKey(monthKey)) return;
    setSelectedMonth(monthKey);
    try {
      localStorage.setItem(HOME_SELECTED_MONTH_KEY, monthKey);
    } catch {
      /* ignore */
    }
  }, []);

  const goPrevMonth = useCallback(() => {
    setSelectedMonthPersist(shiftMonthKey(selectedMonth, -1));
  }, [selectedMonth, setSelectedMonthPersist]);

  const goNextMonth = useCallback(() => {
    setSelectedMonthPersist(shiftMonthKey(selectedMonth, 1));
  }, [selectedMonth, setSelectedMonthPersist]);

  const goCurrentMonth = useCallback(() => {
    setSelectedMonthPersist(thisMonthKey);
  }, [thisMonthKey, setSelectedMonthPersist]);

  const selectedYear = useMemo(() => {
    const p = parseMonthKey(selectedMonth);
    return p?.year ?? new Date().getFullYear();
  }, [selectedMonth]);

  const selectedMonthNum = useMemo(() => {
    const p = parseMonthKey(selectedMonth);
    return p?.month ?? new Date().getMonth() + 1;
  }, [selectedMonth]);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const [totals, supportData, balances] = await Promise.all([
        SourceDataCSVService.getMonthlyTotals().catch(() => null),
        supportModuleEnabled
          ? SupportDataCSVService.load().catch(() => null)
          : Promise.resolve(null),
        AccountBalanceCSVService.loadMonthlyBalanceRows().catch(() => null),
      ]);
      setMonthlyTotals(totals);
      setSupport(supportData);
      setBalanceRows(balances);
    } finally {
      setLoading(false);
    }
  }, [supportModuleEnabled]);

  useEffect(() => {
    void load();
  }, [load]);

  const reloadAnnualAgg = useCallback(async () => {
    const agg = await SourceDataCSVService.aggregateAnnualBudgetYear(selectedYear).catch(
      () => null
    );
    setAnnualAgg(agg);
  }, [selectedYear]);

  useEffect(() => {
    void reloadAnnualAgg();
  }, [reloadAnnualAgg]);

  useEffect(() => {
    const onFocus = () => {
      void load();
      void reloadAnnualAgg();
    };
    const onBudget = () => {
      void load();
      void reloadAnnualAgg();
    };
    window.addEventListener('focus', onFocus);
    window.addEventListener('annual-budget-snapshot-changed', onBudget);
    return () => {
      window.removeEventListener('focus', onFocus);
      window.removeEventListener('annual-budget-snapshot-changed', onBudget);
    };
  }, [load, reloadAnnualAgg]);

  const summary: MonthlyOverviewSummary = useMemo(() => {
    const mt = (monthlyTotals ?? []).find((row) => row.monthKey === selectedMonth) ?? null;
    return buildMonthlyOverviewSummary({
      monthKey: selectedMonth,
      monthlyTotal: mt,
      displayCurrency,
      support,
    });
  }, [monthlyTotals, selectedMonth, displayCurrency, support]);

  const annualOverview = useMemo(
    () =>
      buildAnnualYearOverview({
        year: selectedYear,
        throughMonth: selectedMonthNum,
        annualAgg,
        displayCurrency,
        lang: i18n.language,
      }),
    [selectedYear, selectedMonthNum, annualAgg, displayCurrency, i18n.language]
  );

  const setAccountsCompareModePersist = useCallback((mode: AccountsCompareMode) => {
    setAccountsCompareMode(mode);
    try {
      localStorage.setItem(HOME_ACCOUNTS_COMPARE_KEY, mode);
    } catch {
      /* ignore */
    }
  }, []);

  const accountsOverview = useMemo(
    () =>
      buildAccountsMonthOverview({
        monthKey: selectedMonth,
        balanceRows,
        displayCurrency,
        compareMode: accountsCompareMode,
      }),
    [selectedMonth, balanceRows, displayCurrency, accountsCompareMode]
  );

  const netTone =
    summary.net > 0.005 ? 'good' : summary.net < -0.005 ? 'bad' : 'neutral';

  return (
    <main className="flex min-h-0 flex-1 flex-col gap-3 overflow-auto p-4">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          <h1 className="text-2xl font-bold text-gray-800">{t('nav.dashboard')}</h1>
          <div className="mt-1.5 flex flex-wrap items-center gap-2">
            <div
              className="inline-flex items-center rounded-lg border border-slate-300 bg-white shadow-sm"
              role="group"
              aria-label={t('homeDashboard.monthPicker.label')}
            >
              <button
                type="button"
                onClick={goPrevMonth}
                className="rounded-l-lg px-2 py-1.5 text-slate-600 hover:bg-slate-100"
                title={t('homeDashboard.monthPicker.prev')}
                aria-label={t('homeDashboard.monthPicker.prev')}
              >
                ‹
              </button>
              <select
                value={selectableMonths.includes(selectedMonth) ? selectedMonth : thisMonthKey}
                onChange={(e) => setSelectedMonthPersist(e.target.value)}
                className="max-w-[11rem] border-x border-slate-200 bg-transparent px-2 py-1.5 text-sm font-medium capitalize text-slate-800 outline-none"
                aria-label={t('homeDashboard.monthPicker.label')}
              >
                {selectableMonths.map((key) => (
                  <option key={key} value={key}>
                    {formatMonthOptionLabel(key, dateLocale)}
                  </option>
                ))}
              </select>
              <button
                type="button"
                onClick={goNextMonth}
                className="rounded-r-lg px-2 py-1.5 text-slate-600 hover:bg-slate-100"
                title={t('homeDashboard.monthPicker.next')}
                aria-label={t('homeDashboard.monthPicker.next')}
              >
                ›
              </button>
            </div>
            {!isCurrentMonth && (
              <button
                type="button"
                onClick={goCurrentMonth}
                className="rounded-lg border border-sky-300 bg-sky-50 px-2.5 py-1.5 text-sm font-semibold text-sky-900 hover:bg-sky-100"
              >
                {t('homeDashboard.monthPicker.current')}
              </button>
            )}
            <span className="sr-only">{t('homeDashboard.monthLabel', { month: monthTitle })}</span>
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <div
            className="inline-flex rounded-lg border border-gray-300 bg-white p-0.5 shadow-sm"
            role="group"
            aria-label={t('dashboard.settings.displayCurrency')}
          >
            {displayCurrencies.map(({ value, label }) => (
              <button
                key={value}
                type="button"
                onClick={() => setDisplayCurrencyPersist(value as CurrencySymbol)}
                aria-pressed={displayCurrency === value}
                className={`rounded-md px-2.5 py-1.5 text-sm font-medium transition-colors ${
                  displayCurrency === value
                    ? 'bg-gray-800 text-white'
                    : 'text-gray-700 hover:bg-gray-100'
                }`}
              >
                {label}
              </button>
            ))}
          </div>
          <Link
            to="/monthly-accounting"
            className="rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-sm font-semibold text-slate-800 hover:bg-slate-50"
          >
            {t('homeDashboard.openMonthly')}
          </Link>
          <Link
            to="/analyses"
            className="rounded-lg bg-slate-800 px-2.5 py-1.5 text-sm font-semibold text-white hover:bg-slate-900"
          >
            {t('homeDashboard.openAnalyses')}
          </Link>
        </div>
      </div>

      <MonthlyDataChecklist displayCurrency={displayCurrency} monthKey={selectedMonth} />

      {loading ? (
        <p className="text-sm text-slate-500">{t('common.loading')}</p>
      ) : (
        <>
          <div
            className={`grid grid-cols-2 gap-2 ${supportModuleEnabled ? 'lg:grid-cols-4' : 'lg:grid-cols-3'}`}
          >
            <KpiCard
              label={t('homeDashboard.kpis.entries')}
              value={formatCurrency(summary.entries, displayCurrency)}
              tone="good"
            />
            <KpiCard
              label={t('homeDashboard.kpis.exits')}
              value={formatCurrency(summary.exits, displayCurrency)}
              tone="bad"
            />
            <KpiCard
              label={t('homeDashboard.kpis.net')}
              value={formatCurrency(summary.net, displayCurrency)}
              tone={netTone}
            />
            {supportModuleEnabled ? (
              <KpiCard
                label={t('homeDashboard.kpis.donations')}
                value={formatCurrency(summary.donationsTotal, displayCurrency)}
                tone={summary.donationsTotal > 0 ? 'good' : 'neutral'}
              />
            ) : null}
          </div>

          <div
            className={`grid min-h-0 grid-cols-1 gap-3 lg:grid-cols-2 ${supportModuleEnabled ? 'xl:grid-cols-4' : 'xl:grid-cols-3'}`}
          >
            <section className="flex flex-col rounded-xl border border-slate-200 bg-white p-3 shadow-sm">
              <h2 className="mb-2 text-base font-bold text-slate-900">
                {t('homeDashboard.budget.title')}
              </h2>
              {!summary.hasBudgetSnapshot ? (
                <div className="flex flex-1 flex-col justify-center gap-2">
                  <p className="text-sm text-slate-600">
                    {t('homeDashboard.budget.noBudget', { year: summary.year })}
                  </p>
                  <Link
                    to="/annual-budget"
                    className="inline-flex w-fit rounded-md bg-sky-700 px-2.5 py-1.5 text-sm font-semibold text-white hover:bg-sky-800"
                  >
                    {t('homeDashboard.budget.defineCta')}
                  </Link>
                </div>
              ) : (
                <div className="flex flex-1 flex-col justify-center gap-3">
                  <ProgressMini
                    label={t('homeDashboard.budget.expenseTotal')}
                    actual={summary.expenseActual}
                    budget={summary.expenseBudget}
                    kind="expense"
                    currency={displayCurrency}
                  />
                  <ProgressMini
                    label={t('homeDashboard.budget.incomeTotal')}
                    actual={summary.incomeActual}
                    budget={summary.incomeBudget}
                    kind="income"
                    currency={displayCurrency}
                  />
                  <p className="text-sm text-slate-500">{t('homeDashboard.budget.vsBudget')}</p>
                </div>
              )}
            </section>

            <section className="flex flex-col rounded-xl border border-emerald-200 bg-emerald-50/40 p-3 shadow-sm">
              <h2 className="mb-2 text-base font-bold text-emerald-950">
                {t('homeDashboard.positives.title')}
              </h2>
              {summary.positives.length === 0 ? (
                <p className="text-sm text-emerald-900/70">{t('homeDashboard.positives.empty')}</p>
              ) : (
                <ul className="space-y-2.5 overflow-auto">
                  {summary.positives.map((insight) => (
                    <InsightBarRow
                      key={`pos-${insight.side}-${insight.type}-${insight.kind}`}
                      insight={insight}
                      currency={displayCurrency}
                      tone="positive"
                    />
                  ))}
                </ul>
              )}
            </section>

            <section className="flex flex-col rounded-xl border border-amber-200 bg-amber-50/50 p-3 shadow-sm">
              <h2 className="mb-2 text-base font-bold text-amber-950">
                {t('homeDashboard.vigilance.title')}
              </h2>
              {summary.vigilance.length === 0 ? (
                <p className="text-sm text-amber-900/70">{t('homeDashboard.vigilance.empty')}</p>
              ) : (
                <ul className="space-y-2.5 overflow-auto">
                  {summary.vigilance.map((insight) => (
                    <InsightBarRow
                      key={`vig-${insight.side}-${insight.type}-${insight.kind}`}
                      insight={insight}
                      currency={displayCurrency}
                      tone="vigilance"
                    />
                  ))}
                </ul>
              )}
            </section>

            {supportModuleEnabled ? (
              <section className="flex flex-col rounded-xl border border-sky-200 bg-sky-50/40 p-3 shadow-sm">
                <div className="mb-2 flex items-center justify-between gap-2">
                  <h2 className="text-base font-bold text-sky-950">
                    {t('homeDashboard.donations.title')}
                  </h2>
                  <Link
                    to="/soutien"
                    className="text-sm font-semibold text-sky-800 hover:underline"
                  >
                    {t('homeDashboard.donations.addCta')}
                  </Link>
                </div>
                {summary.donationCount === 0 ? (
                  <p className="text-sm text-sky-900/70">{t('homeDashboard.donations.empty')}</p>
                ) : (
                  <div className="flex flex-1 flex-col gap-2">
                    <div>
                      <p className="text-xs font-semibold uppercase tracking-wide text-sky-800/80">
                        {t('homeDashboard.donations.total')}
                      </p>
                      <p className="text-base font-bold tabular-nums text-sky-950">
                        {formatCurrency(summary.donationsTotal, displayCurrency)}
                      </p>
                    </div>
                    {summary.donationsByTitle.length > 0 && (
                      <div className="min-h-0 flex-1 overflow-auto">
                        <p className="mb-1 text-xs font-semibold uppercase tracking-wide text-sky-800/80">
                          {t('homeDashboard.donations.byTitle')}
                        </p>
                        <ul className="space-y-1">
                          {summary.donationsByTitle.map((row) => (
                            <li
                              key={row.title}
                              className="flex items-baseline justify-between gap-2 text-sm"
                            >
                              <span className="truncate text-sky-950" title={row.title}>
                                {row.title}
                              </span>
                              <span className="shrink-0 tabular-nums font-medium text-sky-900">
                                {formatCurrency(row.amount, displayCurrency)}
                              </span>
                            </li>
                          ))}
                        </ul>
                      </div>
                    )}
                  </div>
                )}
              </section>
            ) : null}
          </div>

          <div className="grid grid-cols-1 gap-3 lg:grid-cols-3">
            <div className="lg:col-span-2">
              <AnnualBudgetBlock overview={annualOverview} currency={displayCurrency} />
            </div>
            <AccountsMonthBlock
              overview={accountsOverview}
              currency={displayCurrency}
              compareMode={accountsCompareMode}
              onCompareModeChange={setAccountsCompareModePersist}
              compareYear={selectedYear}
            />
          </div>
        </>
      )}
    </main>
  );
};

export default HomeDashboard;
