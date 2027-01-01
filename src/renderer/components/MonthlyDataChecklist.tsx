import React, { useMemo } from 'react';
import { Link } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import {
  useMonthlyDataChecklist,
  type MonthlyDataStepId,
} from '../hooks/useMonthlyDataChecklist';
import type { CurrencySymbol } from '../services/EffectiveExchangeRates';

const STEP_LABEL_KEYS: Record<MonthlyDataStepId, string> = {
  budget: 'homeDashboard.checklist.steps.budget',
  openingBalance: 'homeDashboard.checklist.steps.openingBalance',
  transactions: 'homeDashboard.checklist.steps.transactions',
  donations: 'homeDashboard.checklist.steps.donations',
};

const STEP_HINT_KEYS: Record<MonthlyDataStepId, string> = {
  budget: 'homeDashboard.checklist.hints.budget',
  openingBalance: 'homeDashboard.checklist.hints.openingBalance',
  transactions: 'homeDashboard.checklist.hints.transactions',
  donations: 'homeDashboard.checklist.hints.donations',
};

type Props = {
  displayCurrency?: CurrencySymbol;
  /** Mois visualisé (`YYYY-MM`). */
  monthKey?: string;
};

/**
 * Checklist compacte des données à fournir pour le mois visualisé.
 * Ordre suggéré chronologique ; chaque étape peut être validée indépendamment.
 */
const MonthlyDataChecklist: React.FC<Props> = ({
  displayCurrency = '£',
  monthKey,
}) => {
  const { t } = useTranslation();
  const progress = useMonthlyDataChecklist(displayCurrency, monthKey);

  const nextStep = useMemo(
    () => progress.steps.find((s) => !s.done) ?? null,
    [progress.steps]
  );

  if (progress.loading) {
    return (
      <section
        role="region"
        aria-label={t('homeDashboard.checklist.title')}
        className="rounded-xl border border-slate-200 bg-slate-50/80 px-4 py-3"
      >
        <p className="text-sm text-slate-500">{t('common.loading')}</p>
      </section>
    );
  }

  return (
    <section
      role="region"
      aria-label={t('homeDashboard.checklist.title')}
      className="rounded-xl border border-slate-200 bg-gradient-to-br from-slate-50 to-white px-4 py-3 shadow-sm"
    >
      <div className="mb-2 flex flex-wrap items-baseline justify-between gap-2">
        <h2 className="text-base font-bold text-slate-900">{t('homeDashboard.checklist.title')}</h2>
        <p className="text-sm text-slate-600">
          {t('homeDashboard.checklist.subtitle', {
            done: progress.doneCount,
            total: progress.totalCount,
          })}
        </p>
      </div>

      <ol className="grid grid-cols-1 gap-2 sm:grid-cols-2 xl:grid-cols-4">
        {progress.steps.map((step, index) => {
          const isNext = nextStep?.id === step.id;
          return (
            <li
              key={step.id}
              className={`flex items-start gap-2.5 rounded-lg px-2.5 py-2 ${
                isNext ? 'bg-sky-100/80 ring-1 ring-sky-200' : step.done ? 'bg-emerald-50/60' : 'bg-white/70'
              }`}
            >
              <span
                className={`mt-0.5 flex h-6 w-6 shrink-0 items-center justify-center rounded-full text-xs font-bold ${
                  step.done
                    ? 'bg-emerald-600 text-white'
                    : isNext
                      ? 'bg-sky-700 text-white'
                      : 'bg-slate-200 text-slate-700'
                }`}
                aria-hidden
              >
                {step.done ? '✓' : index + 1}
              </span>
              <div className="min-w-0 flex-1">
                <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5">
                  <span
                    className={`text-sm font-medium leading-snug ${
                      step.done
                        ? 'text-emerald-800 line-through decoration-emerald-600/40'
                        : 'text-slate-900'
                    }`}
                  >
                    {t(STEP_LABEL_KEYS[step.id])}
                  </span>
                  {!step.done && (
                    <Link
                      to={step.to}
                      className={`text-xs font-semibold rounded px-2 py-0.5 ${
                        isNext
                          ? 'bg-sky-700 text-white hover:bg-sky-800'
                          : 'border border-slate-300 bg-white text-slate-800 hover:bg-slate-50'
                      }`}
                    >
                      {t('homeDashboard.checklist.go')}
                    </Link>
                  )}
                </div>
                {isNext && (
                  <p className="mt-0.5 text-xs leading-snug text-sky-900/80">
                    {t(STEP_HINT_KEYS[step.id])}
                  </p>
                )}
              </div>
            </li>
          );
        })}
      </ol>
    </section>
  );
};

export default MonthlyDataChecklist;
