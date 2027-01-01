/**
 * Accès renderer aux regroupements « totaux par titre » (AppState/soutien_title_combine.json via IPC).
 */

import {
  DEFAULT_SOUTIEN_TITLE_COMBINE,
  SOUTIEN_TITLE_COMBINE_STORAGE_KEY,
  parseSoutienTitleCombinePersisted,
  type SoutienTitleCombinePersisted,
} from '@/shared/soutienTitleCombine';
import i18n from '../i18n';

export const SOUTIEN_TITLE_COMBINE_CHANGED_EVENT = 'chamaccounts-soutien-title-combine-changed';

function notifyChanged(): void {
  try {
    window.dispatchEvent(new Event(SOUTIEN_TITLE_COMBINE_CHANGED_EVENT));
  } catch {
    /* ignore */
  }
}

function syncLocalStorageCache(state: SoutienTitleCombinePersisted): void {
  try {
    localStorage.setItem(SOUTIEN_TITLE_COMBINE_STORAGE_KEY, JSON.stringify(state));
  } catch {
    /* ignore */
  }
  notifyChanged();
}

function readLocalCache(): SoutienTitleCombinePersisted {
  try {
    const raw = localStorage.getItem(SOUTIEN_TITLE_COMBINE_STORAGE_KEY);
    if (!raw) return { ...DEFAULT_SOUTIEN_TITLE_COMBINE, groups: [] };
    return parseSoutienTitleCombinePersisted(JSON.parse(raw) as unknown);
  } catch {
    return { ...DEFAULT_SOUTIEN_TITLE_COMBINE, groups: [] };
  }
}

export async function loadSoutienTitleCombineFromProfile(): Promise<SoutienTitleCombinePersisted> {
  const api = window.electronAPI;
  if (!api?.soutienTitleCombineGet) {
    return readLocalCache();
  }
  const r = await api.soutienTitleCombineGet();
  if (!r.success || !r.data?.state) {
    return readLocalCache();
  }
  syncLocalStorageCache(r.data.state);
  return r.data.state;
}

export async function saveSoutienTitleCombineToProfile(
  state: SoutienTitleCombinePersisted
): Promise<
  | { ok: true; state: SoutienTitleCombinePersisted }
  | { ok: false; error: string }
> {
  const cleaned = parseSoutienTitleCombinePersisted(state);
  syncLocalStorageCache(cleaned);
  const api = window.electronAPI;
  if (!api?.soutienTitleCombineSave) {
    return { ok: true, state: cleaned };
  }
  const r = await api.soutienTitleCombineSave({ state: cleaned });
  if (!r.success || !r.data?.state) {
    return { ok: false, error: r.error ?? i18n.t('system.saveFailed') };
  }
  syncLocalStorageCache(r.data.state);
  return { ok: true, state: r.data.state };
}
