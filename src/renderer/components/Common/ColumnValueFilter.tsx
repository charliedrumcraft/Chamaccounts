import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { useTranslation } from 'react-i18next';
import {
  applyColumnValueSelection,
  clearColumnValueFilter,
  COLUMN_VALUE_BLANK,
  type ColumnValueFilters,
  isColumnValueFilterActive,
} from '../../utils/columnValueFilters';

export type ColumnValueFilterProps = {
  column: string;
  /** Valeurs uniques (brutes) pour cette colonne, déjà cascadees. */
  uniqueValues: readonly string[];
  filters: ColumnValueFilters;
  onChange: (next: ColumnValueFilters) => void;
  /** Libellé affiché pour une valeur brute (projet, compte, etc.). */
  getLabel?: (raw: string) => string;
  onSortAsc?: () => void;
  onSortDesc?: () => void;
  disabled?: boolean;
  /** Classe du bouton déclencheur. */
  className?: string;
};

function defaultLabel(raw: string, blankLabel: string): string {
  if (raw === COLUMN_VALUE_BLANK) return blankLabel;
  return raw;
}

export const ColumnValueFilter: React.FC<ColumnValueFilterProps> = ({
  column,
  uniqueValues,
  filters,
  onChange,
  getLabel,
  onSortAsc,
  onSortDesc,
  disabled = false,
  className = '',
}) => {
  const { t } = useTranslation();
  const blankLabel = t('columnValueFilter.blank');
  const active = isColumnValueFilterActive(filters, column);
  const [open, setOpen] = useState(false);
  const [search, setSearch] = useState('');
  const [draft, setDraft] = useState<Set<string>>(() => new Set());
  const [autoApply, setAutoApply] = useState(true);
  const buttonRef = useRef<HTMLButtonElement>(null);
  const panelRef = useRef<HTMLDivElement>(null);
  const [pos, setPos] = useState<{ top: number; left: number } | null>(null);

  const labelFor = useCallback(
    (raw: string) => {
      if (raw === COLUMN_VALUE_BLANK) return blankLabel;
      if (getLabel) return getLabel(raw);
      return defaultLabel(raw, blankLabel);
    },
    [getLabel, blankLabel]
  );

  const syncDraftFromFilters = useCallback(() => {
    if (active) {
      setDraft(new Set(filters[column]));
    } else {
      setDraft(new Set(uniqueValues));
    }
  }, [active, filters, column, uniqueValues]);

  const updatePosition = useCallback(() => {
    const el = buttonRef.current;
    if (!el) return;
    const r = el.getBoundingClientRect();
    const panelW = 280;
    const margin = 8;
    let left = r.left;
    if (left + panelW > window.innerWidth - margin) {
      left = Math.max(margin, window.innerWidth - panelW - margin);
    }
    let top = r.bottom + 4;
    const approxH = 420;
    if (top + approxH > window.innerHeight - margin && r.top > approxH) {
      top = Math.max(margin, r.top - approxH - 4);
    }
    setPos({ top, left });
  }, []);

  /** À l’ouverture uniquement : synchroniser la sélection et la position. */
  useEffect(() => {
    if (!open) return;
    syncDraftFromFilters();
    setSearch('');
    updatePosition();
    const onScrollOrResize = () => updatePosition();
    window.addEventListener('scroll', onScrollOrResize, true);
    window.addEventListener('resize', onScrollOrResize);
    return () => {
      window.removeEventListener('scroll', onScrollOrResize, true);
      window.removeEventListener('resize', onScrollOrResize);
    };
    // Intentionnellement : ne pas re-sync à chaque changement de filtres (sinon la recherche se vide).
    // eslint-disable-next-line react-hooks/exhaustive-deps -- open only
  }, [open]);

  /** Si le filtre est effacé depuis l’extérieur (barre d’outils), réaligner les cases. */
  useEffect(() => {
    if (!open) return;
    if (!active) setDraft(new Set(uniqueValues));
  }, [open, active, uniqueValues]);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOpen(false);
    };
    const onPointer = (e: MouseEvent) => {
      const t = e.target as Node;
      if (buttonRef.current?.contains(t)) return;
      if (panelRef.current?.contains(t)) return;
      setOpen(false);
    };
    document.addEventListener('keydown', onKey);
    document.addEventListener('mousedown', onPointer);
    return () => {
      document.removeEventListener('keydown', onKey);
      document.removeEventListener('mousedown', onPointer);
    };
  }, [open]);

  const filteredValues = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return uniqueValues;
    return uniqueValues.filter((v) => labelFor(v).toLowerCase().includes(q));
  }, [uniqueValues, search, labelFor]);

  const allVisibleSelected =
    filteredValues.length > 0 && filteredValues.every((v) => draft.has(v));
  const someVisibleSelected = filteredValues.some((v) => draft.has(v));

  const commit = useCallback(
    (nextDraft: Set<string>) => {
      onChange(applyColumnValueSelection(filters, column, nextDraft, uniqueValues));
    },
    [onChange, filters, column, uniqueValues]
  );

  const toggleValue = useCallback(
    (value: string) => {
      const next = new Set(draft);
      if (next.has(value)) next.delete(value);
      else next.add(value);
      setDraft(next);
      if (autoApply) commit(next);
    },
    [draft, autoApply, commit]
  );

  const toggleSelectAllVisible = useCallback(() => {
    const next = new Set(draft);
    if (allVisibleSelected) {
      for (const v of filteredValues) next.delete(v);
    } else {
      for (const v of filteredValues) next.add(v);
    }
    setDraft(next);
    if (autoApply) commit(next);
  }, [draft, allVisibleSelected, filteredValues, autoApply, commit]);

  const handleApply = useCallback(() => {
    commit(draft);
    setOpen(false);
  }, [commit, draft]);

  const handleClear = useCallback(() => {
    onChange(clearColumnValueFilter(filters, column));
    setDraft(new Set(uniqueValues));
    if (autoApply) setOpen(false);
  }, [onChange, filters, column, uniqueValues, autoApply]);

  const openMenu = useCallback(
    (e: React.MouseEvent) => {
      e.stopPropagation();
      e.preventDefault();
      if (disabled) return;
      setOpen((o) => !o);
    },
    [disabled]
  );

  return (
    <>
      <button
        ref={buttonRef}
        type="button"
        onClick={openMenu}
        disabled={disabled}
        title={t('columnValueFilter.openTitle')}
        aria-label={t('columnValueFilter.openAria', { column })}
        aria-expanded={open}
        aria-haspopup="dialog"
        className={`inline-flex items-center justify-center rounded p-0.5 transition-colors disabled:opacity-40 ${
          active
            ? 'text-blue-600 bg-blue-50 hover:bg-blue-100'
            : 'text-gray-400 hover:text-gray-700 hover:bg-gray-200/80'
        } ${className}`}
      >
        <svg
          xmlns="http://www.w3.org/2000/svg"
          viewBox="0 0 20 20"
          fill="currentColor"
          className="w-3.5 h-3.5"
          aria-hidden
        >
          <path
            fillRule="evenodd"
            d="M2.628 1.601C5.028 1.206 7.49 1 10 1s4.973.206 7.372.601a.75.75 0 0 1 .628.74v2.288a2.25 2.25 0 0 1-.659 1.59l-4.682 4.683a2.25 2.25 0 0 0-.659 1.59v3.037c0 .818-.393 1.585-1.061 2.067l-1.358.98A.75.75 0 0 1 8.25 17.5v-5.313a2.25 2.25 0 0 0-.659-1.591L2.909 6.22A2.25 2.25 0 0 1 2.25 4.629V2.34a.75.75 0 0 1 .628-.74Z"
            clipRule="evenodd"
          />
        </svg>
      </button>
      {open &&
        pos &&
        createPortal(
          <div
            ref={panelRef}
            role="dialog"
            aria-label={t('columnValueFilter.dialogAria', { column })}
            className="fixed z-[12000] w-[280px] rounded-lg border border-gray-200 bg-white shadow-xl text-sm text-gray-800"
            style={{ top: pos.top, left: pos.left }}
            onClick={(e) => e.stopPropagation()}
            onMouseDown={(e) => e.stopPropagation()}
          >
            {(onSortAsc || onSortDesc) && (
              <div className="border-b border-gray-100 px-2 py-1.5 flex flex-col gap-0.5">
                {onSortAsc ? (
                  <button
                    type="button"
                    className="text-left px-2 py-1.5 rounded hover:bg-gray-100 text-gray-700"
                    onClick={() => {
                      onSortAsc();
                      setOpen(false);
                    }}
                  >
                    {t('columnValueFilter.sortAsc')}
                  </button>
                ) : null}
                {onSortDesc ? (
                  <button
                    type="button"
                    className="text-left px-2 py-1.5 rounded hover:bg-gray-100 text-gray-700"
                    onClick={() => {
                      onSortDesc();
                      setOpen(false);
                    }}
                  >
                    {t('columnValueFilter.sortDesc')}
                  </button>
                ) : null}
              </div>
            )}

            <div className="px-2 pt-2 pb-1">
              <input
                type="search"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder={t('columnValueFilter.searchPlaceholder')}
                className="w-full rounded border border-gray-300 bg-white px-2 py-1.5 text-sm focus:ring-2 focus:ring-blue-500 focus:border-blue-500"
                aria-label={t('columnValueFilter.searchAria')}
              />
            </div>

            <div className="mx-2 mb-1 max-h-[220px] overflow-auto rounded border border-gray-200 bg-white">
              <label className="flex items-center gap-2 px-2 py-1.5 border-b border-gray-100 sticky top-0 bg-gray-50 cursor-pointer hover:bg-gray-100">
                <input
                  type="checkbox"
                  checked={allVisibleSelected}
                  ref={(el) => {
                    if (el) el.indeterminate = someVisibleSelected && !allVisibleSelected;
                  }}
                  onChange={toggleSelectAllVisible}
                  className="rounded border-gray-300 text-blue-600 focus:ring-blue-500"
                />
                <span className="font-medium text-gray-800">{t('columnValueFilter.selectAll')}</span>
              </label>
              {filteredValues.length === 0 ? (
                <p className="px-2 py-3 text-gray-500 text-center text-xs">
                  {t('columnValueFilter.noValues')}
                </p>
              ) : (
                <ul className="py-0.5">
                  {filteredValues.map((v) => {
                    const id = `cvf-${column}-${v === COLUMN_VALUE_BLANK ? '__blank__' : v}`;
                    return (
                      <li key={id}>
                        <label className="flex items-center gap-2 px-2 py-1 cursor-pointer hover:bg-blue-50">
                          <input
                            type="checkbox"
                            checked={draft.has(v)}
                            onChange={() => toggleValue(v)}
                            className="rounded border-gray-300 text-blue-600 focus:ring-blue-500 shrink-0"
                          />
                          <span className="truncate text-gray-800" title={labelFor(v)}>
                            {labelFor(v)}
                          </span>
                        </label>
                      </li>
                    );
                  })}
                </ul>
              )}
            </div>

            <div className="flex items-center justify-between gap-2 px-2 py-2 border-t border-gray-100 bg-gray-50 rounded-b-lg">
              <label className="flex items-center gap-1.5 text-xs text-gray-600 cursor-pointer select-none">
                <input
                  type="checkbox"
                  checked={autoApply}
                  onChange={(e) => setAutoApply(e.target.checked)}
                  className="rounded border-gray-300 text-blue-600 focus:ring-blue-500"
                />
                {t('columnValueFilter.autoApply')}
              </label>
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={handleClear}
                  className="rounded border border-gray-300 bg-white px-2 py-1 text-xs font-medium text-gray-700 hover:bg-gray-100"
                >
                  {t('columnValueFilter.clear')}
                </button>
                {!autoApply ? (
                  <button
                    type="button"
                    onClick={handleApply}
                    className="rounded border border-blue-600 bg-blue-600 px-2 py-1 text-xs font-medium text-white hover:bg-blue-700"
                  >
                    {t('columnValueFilter.apply')}
                  </button>
                ) : null}
              </div>
            </div>
          </div>,
          document.body
        )}
    </>
  );
};

export default ColumnValueFilter;
