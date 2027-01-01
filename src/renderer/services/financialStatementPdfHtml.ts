/**
 * HTML A4 pour l’export PDF du bilan (bilan budget vs réel + état des comptes).
 */

import { formatCurrency } from '../utils/format';
import { convertMovementsToDisplayCurrency, type CurrencySymbol } from './EffectiveExchangeRates';
import type { FinancialStatementReport } from './financialStatementReport';

export type FinancialStatementPdfLabels = {
  title: string;
  subtitle: string;
  generatedAt: string;
  bilanTitle: string;
  line: string;
  forecast: string;
  actual: string;
  delta: string;
  totalAssets: string;
  totalLiabilities: string;
  totalFundCF: string;
  accountsTitle: string;
  accountsSubtitle: string;
  account: string;
  /** En-têtes de colonnes déjà datés (ex. « 1 janv. 2025 »). */
  startColumn: string;
  endColumn: string;
  total: string;
  noBilan: string;
  noAccounts: string;
  dateMissing: string;
};

function escapeHtml(s: string): string {
  return s
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function money(
  gbp: number | null | undefined,
  displayCurrency: CurrencySymbol,
  empty = '—'
): string {
  if (gbp == null || !Number.isFinite(gbp)) return empty;
  return formatCurrency(convertMovementsToDisplayCurrency(gbp, displayCurrency), displayCurrency);
}

function formatDateLabel(d: Date | null, locale: string, fallback: string): string {
  if (!d || !Number.isFinite(d.getTime())) return fallback;
  try {
    return new Intl.DateTimeFormat(locale, {
      day: '2-digit',
      month: 'short',
      year: 'numeric',
    }).format(d);
  } catch {
    return d.toISOString().slice(0, 10);
  }
}

export function buildFinancialStatementPdfHtml(params: {
  report: FinancialStatementReport;
  displayCurrency: CurrencySymbol;
  labels: FinancialStatementPdfLabels;
  locale?: string;
}): string {
  const { report, displayCurrency, labels, locale = 'fr-FR' } = params;
  const { bilan, accounts, year, generatedAt } = report;

  const generatedLabel = formatDateLabel(generatedAt, locale, generatedAt.toISOString());
  const startLabel = formatDateLabel(
    accounts.startDate ?? accounts.startTarget,
    locale,
    labels.dateMissing
  );
  const endLabel = formatDateLabel(
    accounts.endDate ?? accounts.endTarget,
    locale,
    labels.dateMissing
  );

  const bilanRows: string[] = [];
  if (bilan.hasBudgetSheet && bilan.categories.length > 0) {
    let lastSide: string | null = null;
    for (const cat of bilan.categories) {
      if (cat.side !== lastSide) {
        lastSide = cat.side;
        const sideTitle =
          cat.side === 'assets' ? labels.totalAssets.replace(/^TOTAL\s+/i, '') : labels.totalLiabilities.replace(/^TOTAL\s+/i, '');
        bilanRows.push(
          `<tr class="section"><td colspan="4">${escapeHtml(sideTitle)}</td></tr>`
        );
      }
      bilanRows.push(
        `<tr class="cat"><td>${escapeHtml(cat.label)}</td><td class="num">${escapeHtml(
          money(cat.forecastGbp, displayCurrency)
        )}</td><td class="num">${escapeHtml(
          money(cat.actualGbp, displayCurrency)
        )}</td><td class="num">${escapeHtml(
          money(cat.actualGbp - cat.forecastGbp, displayCurrency)
        )}</td></tr>`
      );
      for (const line of cat.lines) {
        bilanRows.push(
          `<tr class="line"><td>${escapeHtml(line.label)}</td><td class="num">${escapeHtml(
            money(line.forecastGbp, displayCurrency)
          )}</td><td class="num">${escapeHtml(
            money(line.actualGbp, displayCurrency)
          )}</td><td class="num">${escapeHtml(
            money(line.actualGbp - line.forecastGbp, displayCurrency)
          )}</td></tr>`
        );
      }
    }
    bilanRows.push(
      `<tr class="total"><td>${escapeHtml(labels.totalAssets)}</td><td class="num">${escapeHtml(
        money(bilan.totalAssetsForecastGbp, displayCurrency)
      )}</td><td class="num">${escapeHtml(
        money(bilan.totalAssetsActualGbp, displayCurrency)
      )}</td><td class="num">${escapeHtml(
        money(bilan.totalAssetsActualGbp - bilan.totalAssetsForecastGbp, displayCurrency)
      )}</td></tr>`
    );
    bilanRows.push(
      `<tr class="total"><td>${escapeHtml(labels.totalLiabilities)}</td><td class="num">${escapeHtml(
        money(bilan.totalLiabilitiesForecastGbp, displayCurrency)
      )}</td><td class="num">${escapeHtml(
        money(bilan.totalLiabilitiesActualGbp, displayCurrency)
      )}</td><td class="num">${escapeHtml(
        money(
          bilan.totalLiabilitiesActualGbp - bilan.totalLiabilitiesForecastGbp,
          displayCurrency
        )
      )}</td></tr>`
    );
    bilanRows.push(
      `<tr class="fund"><td>${escapeHtml(labels.totalFundCF)}</td><td class="num">${escapeHtml(
        money(bilan.totalFundCfForecastGbp, displayCurrency)
      )}</td><td class="num">${escapeHtml(
        money(bilan.totalFundCfActualGbp, displayCurrency)
      )}</td><td class="num">${escapeHtml(
        money(bilan.totalFundCfActualGbp - bilan.totalFundCfForecastGbp, displayCurrency)
      )}</td></tr>`
    );
  }

  const accountRows =
    accounts.rows.length === 0
      ? `<tr><td colspan="4" class="empty">${escapeHtml(labels.noAccounts)}</td></tr>`
      : [
          ...accounts.rows.map(
            (r) =>
              `<tr><td>${escapeHtml(r.label)}</td><td class="num">${escapeHtml(
                money(r.startGbp, displayCurrency)
              )}</td><td class="num">${escapeHtml(
                money(r.endGbp, displayCurrency)
              )}</td><td class="num">${escapeHtml(
                money(r.deltaGbp, displayCurrency)
              )}</td></tr>`
          ),
          `<tr class="total"><td>${escapeHtml(labels.total)}</td><td class="num">${escapeHtml(
            money(accounts.totalStartGbp, displayCurrency)
          )}</td><td class="num">${escapeHtml(
            money(accounts.totalEndGbp, displayCurrency)
          )}</td><td class="num">${escapeHtml(
            money(accounts.totalDeltaGbp, displayCurrency)
          )}</td></tr>`,
        ].join('');

  return `<!DOCTYPE html>
<html lang="${escapeHtml(locale.slice(0, 2))}">
<head>
<meta charset="utf-8" />
<title>${escapeHtml(labels.title)} ${year}</title>
<style>
  @page { size: A4; margin: 14mm 12mm; }
  * { box-sizing: border-box; }
  body {
    margin: 0;
    font-family: "Helvetica Neue", Helvetica, Arial, sans-serif;
    font-size: 10pt;
    color: #111827;
    line-height: 1.35;
  }
  h1 { font-size: 16pt; margin: 0 0 4px; }
  h2 { font-size: 12pt; margin: 18px 0 8px; border-bottom: 1px solid #d1d5db; padding-bottom: 4px; }
  h2.accounts-break { page-break-before: always; break-before: page; margin-top: 0; }
  .meta { color: #6b7280; font-size: 9pt; margin-bottom: 12px; }
  .meta strong { color: #374151; font-weight: 600; }
  table { width: 100%; border-collapse: collapse; margin-bottom: 4px; }
  th, td { padding: 4px 6px; border-bottom: 1px solid #e5e7eb; vertical-align: top; }
  th { text-align: left; font-size: 8pt; text-transform: uppercase; letter-spacing: 0.03em; color: #6b7280; background: #f9fafb; }
  td.num, th.num { text-align: right; font-variant-numeric: tabular-nums; white-space: nowrap; }
  tr.section td { background: #f3f4f6; font-weight: 700; font-size: 9pt; padding-top: 8px; border-bottom-color: #d1d5db; }
  tr.cat td { font-weight: 600; }
  tr.line td:first-child { padding-left: 16px; color: #374151; }
  tr.total td { font-weight: 700; border-top: 1px solid #9ca3af; background: #f9fafb; }
  tr.fund td { font-weight: 700; border-top: 2px solid #111827; background: #eef2ff; }
  td.empty { text-align: center; color: #6b7280; padding: 12px; }
  .hint { color: #6b7280; font-size: 8.5pt; margin: -2px 0 8px; }
</style>
</head>
<body>
  <h1>${escapeHtml(labels.title)}</h1>
  <div class="meta">
    <div>${escapeHtml(labels.subtitle.replace('{{year}}', String(year)))}</div>
    <div>${escapeHtml(labels.generatedAt)} <strong>${escapeHtml(generatedLabel)}</strong>
      · ${escapeHtml(displayCurrency)}</div>
  </div>

  <h2>${escapeHtml(labels.bilanTitle)}</h2>
  ${
    bilanRows.length === 0
      ? `<p class="hint">${escapeHtml(labels.noBilan)}</p>`
      : `<table>
    <thead>
      <tr>
        <th>${escapeHtml(labels.line)}</th>
        <th class="num">${escapeHtml(labels.forecast)}</th>
        <th class="num">${escapeHtml(labels.actual)}</th>
        <th class="num">${escapeHtml(labels.delta)}</th>
      </tr>
    </thead>
    <tbody>${bilanRows.join('')}</tbody>
  </table>`
  }

  <h2 class="accounts-break">${escapeHtml(labels.accountsTitle)}</h2>
  <p class="hint">${escapeHtml(
    labels.accountsSubtitle
      .replace('{{start}}', startLabel)
      .replace('{{end}}', endLabel)
  )}</p>
  <table>
    <thead>
      <tr>
        <th>${escapeHtml(labels.account)}</th>
        <th class="num">${escapeHtml(labels.startColumn)}</th>
        <th class="num">${escapeHtml(labels.endColumn)}</th>
        <th class="num">${escapeHtml(labels.delta)}</th>
      </tr>
    </thead>
    <tbody>${accountRows}</tbody>
  </table>
</body>
</html>`;
}
