/**
 * Cache localStorage + persistance profil (AppState/soutien_project_subtotals.json).
 */

import {
  DEFAULT_SOUTIEN_PROJECT_SUBTOTAL,
  SOUTIEN_PROJECT_SUBTOTAL_STORAGE_KEY,
  parseSoutienProjectSubtotalPersisted,
  updateProjectSubtotalGroupKeys,
  type SoutienProjectSubtotalGroup,
  type SoutienProjectSubtotalPersisted,
} from '@/shared/soutienProjectSubtotals';
import {
  loadSoutienProjectSubtotalsFromProfile,
  saveSoutienProjectSubtotalsToProfile,
} from '../services/soutienProjectSubtotalsService';

export {
  SOUTIEN_PROJECT_SUBTOTAL_STORAGE_KEY,
  updateProjectSubtotalGroupKeys,
  type SoutienProjectSubtotalGroup,
  type SoutienProjectSubtotalPersisted,
};

export function readSoutienProjectSubtotalFromStorage(): SoutienProjectSubtotalPersisted | null {
  try {
    const raw = localStorage.getItem(SOUTIEN_PROJECT_SUBTOTAL_STORAGE_KEY);
    if (!raw) return null;
    return parseSoutienProjectSubtotalPersisted(JSON.parse(raw) as unknown);
  } catch {
    return null;
  }
}

/**
 * Persiste les sous-totaux : cache localStorage immédiat + AppState/soutien_project_subtotals.json (IPC).
 */
export function writeSoutienProjectSubtotalToStorage(
  state: SoutienProjectSubtotalPersisted
): void {
  const cleaned = parseSoutienProjectSubtotalPersisted(state);
  try {
    localStorage.setItem(SOUTIEN_PROJECT_SUBTOTAL_STORAGE_KEY, JSON.stringify(cleaned));
  } catch {
    /* ignore */
  }
  void saveSoutienProjectSubtotalsToProfile(cleaned);
}

/**
 * Charge AppState/soutien_project_subtotals.json (migration auto côté main si besoin) → cache LS.
 * @returns true si le cache local a changé.
 */
export async function hydrateSoutienProjectSubtotalsFromProfileFile(): Promise<boolean> {
  const before = JSON.stringify(
    readSoutienProjectSubtotalFromStorage() ?? {
      ...DEFAULT_SOUTIEN_PROJECT_SUBTOTAL,
      groups: [],
    }
  );
  const fromProfile = await loadSoutienProjectSubtotalsFromProfile();
  const after = JSON.stringify(fromProfile);
  if (before === after) return false;
  try {
    localStorage.setItem(SOUTIEN_PROJECT_SUBTOTAL_STORAGE_KEY, after);
  } catch {
    return false;
  }
  try {
    window.dispatchEvent(new Event('chamaccounts-soutien-project-subtotals-changed'));
  } catch {
    /* ignore */
  }
  return true;
}
