import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import ColumnValueFilter from '../Common/ColumnValueFilter';
import {
  filterRowsByColumnValues,
  hasAnyColumnValueFilter,
  uniqueValuesForColumn,
  type ColumnValueFilters,
} from '../../utils/columnValueFilters';
import { formatDateDDMMYYYY } from '../../utils/format';
import { projetLabelForId } from '../../constants/projectsStorage';
import { useProjectsFromStorage } from '../../hooks/useProjectsFromStorage';
import {
  loadSupportBridgePreviewData,
  SUPPORT_BRIDGE_IGNORED_STATUS_COLUMN,
  type SupportBridgePreviewResult,
} from '../../services/supportBridgePreviewData';

type SupportBridgePreviewModalProps = {
  open: boolean;
  onClose: () => void;
};

function headerLabel(
  header: string,
  t: (key: string) => string
): string {
  if (header === SUPPORT_BRIDGE_IGNORED_STATUS_COLUMN) {
    return t('profileSettings.supportModule.preview.colIgnored');
  }
  return header;
}

const SupportBridgePreviewModal: React.FC<SupportBridgePreviewModalProps> = ({
  open,
  onClose,
}) => {
  const { t } = useTranslation();
  const projects = useProjectsFromStorage();
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [data, setData] = useState<SupportBridgePreviewResult | null>(null);
  const [columnValueFilters, setColumnValueFilters] = useState<ColumnValueFilters>({});
  const [sortColumn, setSortColumn] = useState<string | null>(null);
  const [sortDirection, setSortDirection] = useState<'asc' | 'desc'>('asc');

  useEffect(() => {
    if (!open) return;
    let cancelled = false;
    setLoading(true);
    setError(null);
    setColumnValueFilters({});
    setSortColumn(null);
    void loadSupportBridgePreviewData({
      ignoredYes: t('profileSettings.supportModule.preview.ignoredYes'),
      ignoredNo: t('profileSettings.supportModule.preview.ignoredNo'),
    })
      .then((result) => {
        if (cancelled) return;
        setData(result);
        if (!result) {
          setError(t('profileSettings.supportModule.preview.empty'));
        }
      })
      .catch((err: unknown) => {
        if (cancelled) return;
        setError(err instanceof Error ? err.message : t('profileSettings.supportModule.preview.loadFailed'));
        setData(null);
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [open, t]);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, onClose]);

  const filteredRows = useMemo(() => {
    if (!data) return [];
    return filterRowsByColumnValues(data.rows, columnValueFilters);
  }, [data, columnValueFilters]);

  const sortedRows = useMemo(() => {
    if (!sortColumn || !data?.displayHeaders.includes(sortColumn)) return filteredRows;
    return [...filteredRows].sort((a, b) => {
      const va = (a[sortColumn] ?? '').toString();
      const vb = (b[sortColumn] ?? '').toString();
      const cmp = va.localeCompare(vb, undefined, { sensitivity: 'base', numeric: true });
      return sortDirection === 'asc' ? cmp : -cmp;
    });
  }, [filteredRows, sortColumn, sortDirection, data?.displayHeaders]);

  const uniqueValuesByColumn = useMemo(() => {
    if (!data) return {} as Record<string, string[]>;
    const map: Record<string, string[]> = {};
    for (const h of data.displayHeaders) {
      map[h] = uniqueValuesForColumn(data.rows, h, columnValueFilters);
    }
    return map;
  }, [data, columnValueFilters]);

  const valueFiltersActive = hasAnyColumnValueFilter(columnValueFilters);

  const cellDisplay = useCallback(
    (header: string, raw: string) => {
      if (/^date$/i.test(header) || /date/i.test(header)) {
        return formatDateDDMMYYYY(raw) || raw;
      }
      if (/^projet$/i.test(header)) {
        return projetLabelForId(projects, raw) || raw || t('columnValueFilter.blank');
      }
      return raw;
    },
    [projects, t]
  );

  const filterLabel = useCallback(
    (column: string, raw: string) => {
      if (/^projet$/i.test(column)) {
        return projetLabelForId(projects, raw) || raw || t('columnValueFilter.blank');
      }
      return raw;
    },
    [projects, t]
  );

  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-[100] flex items-center justify-center bg-black/40 p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="support-bridge-preview-title"
      onClick={onClose}
    >
      <div
        className="bg-white rounded-lg shadow-xl w-full max-w-6xl max-h-[90vh] flex flex-col"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="shrink-0 flex items-start justify-between gap-3 border-b border-gray-200 px-5 py-4">
          <div className="min-w-0">
            <h2
              id="support-bridge-preview-title"
              className="text-lg font-semibold text-gray-900"
            >
              {t('profileSettings.supportModule.preview.title')}
            </h2>
            <p className="text-sm text-gray-600 mt-1">
              {t('profileSettings.supportModule.preview.description')}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="shrink-0 rounded border border-gray-300 bg-white px-3 py-1.5 text-sm font-medium text-gray-700 hover:bg-gray-50"
          >
            {t('common.close')}
          </button>
        </div>

        <div className="shrink-0 flex flex-wrap items-center gap-2 px-5 py-2 border-b border-gray-100 bg-gray-50 text-xs text-gray-600">
          {loading ? (
            <span>{t('common.loading')}</span>
          ) : (
            <span>
              {t('profileSettings.supportModule.preview.rowCount', {
                shown: sortedRows.length,
                total: data?.rows.length ?? 0,
              })}
            </span>
          )}
          {valueFiltersActive ? (
            <button
              type="button"
              onClick={() => setColumnValueFilters({})}
              className="rounded border border-gray-400 bg-white px-2 py-0.5 text-xs font-medium text-gray-800 hover:bg-gray-100"
            >
              {t('profileSettings.supportModule.preview.clearFilters')}
            </button>
          ) : null}
        </div>

        <div className="flex-1 min-h-0 overflow-auto px-2 pb-2">
          {error ? (
            <p className="px-3 py-6 text-sm text-red-700">{error}</p>
          ) : loading ? (
            <p className="px-3 py-6 text-sm text-gray-500">{t('common.loading')}</p>
          ) : !data || data.rows.length === 0 ? (
            <p className="px-3 py-6 text-sm text-gray-500">
              {t('profileSettings.supportModule.preview.empty')}
            </p>
          ) : (
            <div className="overflow-x-auto">
              <table className="min-w-full text-sm border-collapse">
                <thead>
                  <tr className="bg-gray-100">
                    {data.displayHeaders.map((header) => (
                      <th
                        key={header}
                        className="text-left font-semibold text-gray-700 px-3 py-2 whitespace-nowrap border-b border-gray-200"
                      >
                        <div className="flex items-center gap-1">
                          <span>{headerLabel(header, t)}</span>
                          <ColumnValueFilter
                            column={header}
                            uniqueValues={uniqueValuesByColumn[header] ?? []}
                            filters={columnValueFilters}
                            onChange={setColumnValueFilters}
                            getLabel={(raw) => filterLabel(header, raw)}
                            onSortAsc={() => {
                              setSortColumn(header);
                              setSortDirection('asc');
                            }}
                            onSortDesc={() => {
                              setSortColumn(header);
                              setSortDirection('desc');
                            }}
                          />
                        </div>
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {sortedRows.length === 0 ? (
                    <tr>
                      <td
                        colSpan={data.displayHeaders.length}
                        className="px-3 py-8 text-center text-sm text-gray-500"
                      >
                        {t('profileSettings.supportModule.preview.noMatch')}
                      </td>
                    </tr>
                  ) : (
                    sortedRows.map((row, i) => {
                      const ignored =
                        (row[SUPPORT_BRIDGE_IGNORED_STATUS_COLUMN] ?? '') ===
                        t('profileSettings.supportModule.preview.ignoredYes');
                      return (
                        <tr
                          key={`bridge-preview-${i}`}
                          className={`border-b border-gray-100 ${ignored ? 'bg-amber-50/70 opacity-80' : 'hover:bg-gray-50'}`}
                        >
                          {data.displayHeaders.map((header) => (
                            <td
                              key={header}
                              className="px-3 py-2 text-gray-800 whitespace-nowrap"
                            >
                              {cellDisplay(header, row[header] ?? '')}
                            </td>
                          ))}
                        </tr>
                      );
                    })
                  )}
                </tbody>
              </table>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};

export default SupportBridgePreviewModal;
