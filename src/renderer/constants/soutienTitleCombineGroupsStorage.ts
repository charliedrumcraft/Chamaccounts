/**
 * Cache localStorage + persistance profil (AppState/soutien_title_combine.json).
 */

import {
  DEFAULT_SOUTIEN_TITLE_COMBINE,
  SOUTIEN_TITLE_COMBINE_STORAGE_KEY,
  parseSoutienTitleCombinePersisted,
  rebalanceTitleCombineGroups,
  type SoutienTitleCombineGroup,
  type SoutienTitleCombinePersisted,
} from '@/shared/soutienTitleCombine';
import {
  loadSoutienTitleCombineFromProfile,
  saveSoutienTitleCombineToProfile,
} from '../services/soutienTitleCombineService';

export {
  SOUTIEN_TITLE_COMBINE_STORAGE_KEY,
  rebalanceTitleCombineGroups,
  type SoutienTitleCombineGroup,
  type SoutienTitleCombinePersisted,
};

export function readSoutienTitleCombineFromStorage(): SoutienTitleCombinePersisted | null {
  try {
    const raw = localStorage.getItem(SOUTIEN_TITLE_COMBINE_STORAGE_KEY);
    if (!raw) return null;
    return parseSoutienTitleCombinePersisted(JSON.parse(raw) as unknown);
  } catch {
    return null;
  }
}

/**
 * Persiste les regroupements : cache localStorage immédiat + AppState/soutien_title_combine.json (IPC).
 */
export function writeSoutienTitleCombineToStorage(state: SoutienTitleCombinePersisted): void {
  const cleaned = parseSoutienTitleCombinePersisted(state);
  try {
    localStorage.setItem(SOUTIEN_TITLE_COMBINE_STORAGE_KEY, JSON.stringify(cleaned));
  } catch {
    /* ignore */
  }
  void saveSoutienTitleCombineToProfile(cleaned);
}

/**
 * Charge AppState/soutien_title_combine.json (migration auto côté main si besoin) → cache LS.
 * @returns true si le cache local a changé.
 */
export async function hydrateSoutienTitleCombineFromProfileFile(): Promise<boolean> {
  const before = JSON.stringify(
    readSoutienTitleCombineFromStorage() ?? {
      ...DEFAULT_SOUTIEN_TITLE_COMBINE,
      groups: [],
    }
  );
  const fromProfile = await loadSoutienTitleCombineFromProfile();
  const after = JSON.stringify(fromProfile);
  if (before === after) return false;
  try {
    localStorage.setItem(SOUTIEN_TITLE_COMBINE_STORAGE_KEY, after);
  } catch {
    return false;
  }
  try {
    window.dispatchEvent(new Event('chamaccounts-soutien-title-combine-changed'));
  } catch {
    /* ignore */
  }
  return true;
}
