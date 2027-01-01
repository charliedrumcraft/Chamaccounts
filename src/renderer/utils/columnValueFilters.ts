/** Filtre multi-valeurs par colonne (style Excel). */

export type ColumnValueFilters = Record<string, ReadonlySet<string>>;

/** Valeur brute vide → clé stable pour « (vides) ». */
export const COLUMN_VALUE_BLANK = '';

export function cellFilterValue(raw: string | undefined | null): string {
  return (raw ?? '').toString();
}

export function isColumnValueFilterActive(
  filters: ColumnValueFilters,
  column: string
): boolean {
  return Object.prototype.hasOwnProperty.call(filters, column);
}

export function hasAnyColumnValueFilter(filters: ColumnValueFilters): boolean {
  return Object.keys(filters).length > 0;
}

/**
 * Une ligne passe si, pour chaque colonne filtrée, sa valeur est dans le set sélectionné.
 */
export function rowPassesColumnValueFilters(
  row: Record<string, string>,
  filters: ColumnValueFilters
): boolean {
  for (const [column, selected] of Object.entries(filters)) {
    const v = cellFilterValue(row[column]);
    if (!selected.has(v)) return false;
  }
  return true;
}

export function filterRowsByColumnValues<T extends Record<string, string>>(
  rows: T[],
  filters: ColumnValueFilters
): T[] {
  if (!hasAnyColumnValueFilter(filters)) return rows;
  return rows.filter((row) => rowPassesColumnValueFilters(row, filters));
}

/**
 * Valeurs uniques pour une colonne, après application des filtres des *autres* colonnes
 * (comportement Excel : la liste dépend des filtres actifs ailleurs).
 */
export function uniqueValuesForColumn(
  rows: Record<string, string>[],
  column: string,
  filters: ColumnValueFilters
): string[] {
  const other: ColumnValueFilters = {};
  for (const [k, v] of Object.entries(filters)) {
    if (k !== column) other[k] = v;
  }
  const base = filterRowsByColumnValues(rows, other);
  const seen = new Set<string>();
  for (const row of base) {
    seen.add(cellFilterValue(row[column]));
  }
  return Array.from(seen).sort((a, b) => {
    if (a === COLUMN_VALUE_BLANK && b !== COLUMN_VALUE_BLANK) return -1;
    if (b === COLUMN_VALUE_BLANK && a !== COLUMN_VALUE_BLANK) return 1;
    return a.localeCompare(b, undefined, { sensitivity: 'base', numeric: true });
  });
}

/**
 * Applique une sélection : si toutes les valeurs uniques sont cochées → retire le filtre ;
 * sinon enregistre le set sélectionné.
 */
export function applyColumnValueSelection(
  prev: ColumnValueFilters,
  column: string,
  selected: ReadonlySet<string>,
  allUniqueValues: readonly string[]
): ColumnValueFilters {
  const allSelected =
    allUniqueValues.length > 0 &&
    allUniqueValues.every((v) => selected.has(v)) &&
    selected.size === allUniqueValues.length;

  if (allSelected || allUniqueValues.length === 0) {
    if (!isColumnValueFilterActive(prev, column)) return prev;
    const next = { ...prev };
    delete next[column];
    return next;
  }

  return { ...prev, [column]: new Set(selected) };
}

export function clearColumnValueFilter(
  prev: ColumnValueFilters,
  column: string
): ColumnValueFilters {
  if (!isColumnValueFilterActive(prev, column)) return prev;
  const next = { ...prev };
  delete next[column];
  return next;
}
