/**
 * Aperçu lecture seule des transactions bancaires typées Support
 * (celles qui transitent vers l’affichage dons via le pont). N’écrit pas dans les CSV.
 */

import { SourceDataCSVService, normalizeOrderAndIndex } from './SourceDataCSVService';
import { TRANSACTION_SOURCE_COLUMN } from '@/shared/transactionRowSource';
import { SOUTIEN_IGNORE_COLUMN, isRowIgnoredForSoutienTotals } from '@/shared/soutienIgnoreColumn';

/** Colonne synthétique pour filtrer rapidement les lignes ignorées. */
export const SUPPORT_BRIDGE_IGNORED_STATUS_COLUMN = '__soutien_ignored_status__';

export type SupportBridgePreviewResult = {
  headers: string[];
  /** En-têtes affichables / filtrables (sans TYPE, INDEX, exclure_anomalie). */
  displayHeaders: string[];
  rows: Record<string, string>[];
};

/**
 * Ne charge que `src_transaction_data` : lignes TYPE = Support.
 * Ce sont les lignes du pont transactions → affichage dons (pas les lignes natives Support_data).
 */
export async function loadSupportBridgePreviewData(labels: {
  ignoredYes: string;
  ignoredNo: string;
}): Promise<SupportBridgePreviewResult | null> {
  const main = await SourceDataCSVService.load();
  if (!main?.rows?.length) return null;

  let headers = [...(main.headers ?? [])];
  if (!headers.some((h) => /^source$/i.test(h))) {
    const typeIdx = headers.findIndex((h) => /^type$/i.test(h));
    const insertAt = typeIdx >= 0 ? typeIdx + 1 : headers.length;
    headers = [...headers.slice(0, insertAt), TRANSACTION_SOURCE_COLUMN, ...headers.slice(insertAt)];
  }
  if (!headers.some((h) => /^soutien_ignorer$/i.test(h))) {
    headers = [...headers, SOUTIEN_IGNORE_COLUMN];
  }

  const typeHeader = headers.find((h) => /^type$/i.test(h)) ?? null;
  const ignoreHeader = headers.find((h) => /^soutien_ignorer$/i.test(h)) ?? null;
  if (!typeHeader) return null;

  const supportOnly = main.rows.filter(
    (row) => (row[typeHeader] ?? '').trim().toLowerCase() === 'support'
  );
  if (supportOnly.length === 0) {
    return {
      headers: [...headers, SUPPORT_BRIDGE_IGNORED_STATUS_COLUMN],
      displayHeaders: [
        ...headers.filter(
          (h) =>
            !/^index$/i.test(h) &&
            !/^type$/i.test(h) &&
            !/^exclure_anomalie$/i.test(h) &&
            !/^soutien_ignorer$/i.test(h)
        ),
        SUPPORT_BRIDGE_IGNORED_STATUS_COLUMN,
      ],
      rows: [],
    };
  }

  const normalized = normalizeOrderAndIndex({ headers, rows: supportOnly });
  const outRows = normalized.rows.map((row) => {
    const ignored = isRowIgnoredForSoutienTotals(row, ignoreHeader);
    return {
      ...row,
      [SUPPORT_BRIDGE_IGNORED_STATUS_COLUMN]: ignored ? labels.ignoredYes : labels.ignoredNo,
    };
  });

  const baseDisplay = normalized.headers.filter(
    (h) =>
      !/^index$/i.test(h) &&
      !/^type$/i.test(h) &&
      !/^exclure_anomalie$/i.test(h) &&
      !/^soutien_ignorer$/i.test(h)
  );

  return {
    headers: [...normalized.headers, SUPPORT_BRIDGE_IGNORED_STATUS_COLUMN],
    displayHeaders: [...baseDisplay, SUPPORT_BRIDGE_IGNORED_STATUS_COLUMN],
    rows: outRows,
  };
}
