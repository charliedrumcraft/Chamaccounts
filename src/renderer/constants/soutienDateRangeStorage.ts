/** Plage de dates (indices mois) et mode années complètes — page Soutien. */
export const SOUTIEN_DATE_RANGE_STORAGE_KEY = 'chamaccounts-soutien-date-range';
export const SOUTIEN_DATE_RANGE_FULL_YEARS_KEY = 'chamaccounts-soutien-full-years';

export function readSoutienFullYearsFromStorage(): boolean {
  try {
    return localStorage.getItem(SOUTIEN_DATE_RANGE_FULL_YEARS_KEY) === 'true';
  } catch {
    return false;
  }
}

export function writeSoutienFullYearsToStorage(enabled: boolean): void {
  try {
    localStorage.setItem(SOUTIEN_DATE_RANGE_FULL_YEARS_KEY, String(enabled));
  } catch {}
}

export function readSoutienDateRangeFromStorage(n: number): [number, number] | null {
  if (n <= 0) return null;
  try {
    const raw = localStorage.getItem(SOUTIEN_DATE_RANGE_STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as unknown;
    if (!Array.isArray(parsed) || parsed.length !== 2) return null;
    const a = Number(parsed[0]);
    const b = Number(parsed[1]);
    if (!Number.isFinite(a) || !Number.isFinite(b)) return null;
    return clampSoutienDateRange([Math.trunc(a), Math.trunc(b)], n);
  } catch {
    return null;
  }
}

export function writeSoutienDateRangeToStorage(range: [number, number]): void {
  try {
    localStorage.setItem(SOUTIEN_DATE_RANGE_STORAGE_KEY, JSON.stringify(range));
  } catch {}
}

export function clampSoutienDateRange(range: [number, number], n: number): [number, number] {
  if (n <= 0) return [0, 0];
  let lo = Math.min(range[0], range[1]);
  let hi = Math.max(range[0], range[1]);
  lo = Math.max(0, Math.min(lo, n - 1));
  hi = Math.max(0, Math.min(hi, n - 1));
  if (lo > hi) hi = lo;
  return [lo, hi];
}
