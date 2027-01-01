/**
 * Accès renderer aux sous-totaux « sommes par projet » (AppState/soutien_project_subtotals.json via IPC).
 */

import {
  DEFAULT_SOUTIEN_PROJECT_SUBTOTAL,
  SOUTIEN_PROJECT_SUBTOTAL_STORAGE_KEY,
  parseSoutienProjectSubtotalPersisted,
  type SoutienProjectSubtotalPersisted,
} from '@/shared/soutienProjectSubtotals';
import i18n from '../i18n';

export const SOUTIEN_PROJECT_SUBTOTALS_CHANGED_EVENT =
  'chamaccounts-soutien-project-subtotals-changed';

function notifyChanged(): void {
  try {
    window.dispatchEvent(new Event(SOUTIEN_PROJECT_SUBTOTALS_CHANGED_EVENT));
  } catch {
    /* ignore */
  }
}

function syncLocalStorageCache(state: SoutienProjectSubtotalPersisted): void {
  try {
    localStorage.setItem(SOUTIEN_PROJECT_SUBTOTAL_STORAGE_KEY, JSON.stringify(state));
  } catch {
    /* ignore */
  }
  notifyChanged();
}

function readLocalCache(): SoutienProjectSubtotalPersisted {
  try {
    const raw = localStorage.getItem(SOUTIEN_PROJECT_SUBTOTAL_STORAGE_KEY);
    if (!raw) return { ...DEFAULT_SOUTIEN_PROJECT_SUBTOTAL, groups: [] };
    return parseSoutienProjectSubtotalPersisted(JSON.parse(raw) as unknown);
  } catch {
    return { ...DEFAULT_SOUTIEN_PROJECT_SUBTOTAL, groups: [] };
  }
}

export async function loadSoutienProjectSubtotalsFromProfile(): Promise<SoutienProjectSubtotalPersisted> {
  const api = window.electronAPI;
  if (!api?.soutienProjectSubtotalsGet) {
    return readLocalCache();
  }
  const r = await api.soutienProjectSubtotalsGet();
  if (!r.success || !r.data?.state) {
    return readLocalCache();
  }
  syncLocalStorageCache(r.data.state);
  return r.data.state;
}

export async function saveSoutienProjectSubtotalsToProfile(
  state: SoutienProjectSubtotalPersisted
): Promise<
  | { ok: true; state: SoutienProjectSubtotalPersisted }
  | { ok: false; error: string }
> {
  const cleaned = parseSoutienProjectSubtotalPersisted(state);
  syncLocalStorageCache(cleaned);
  const api = window.electronAPI;
  if (!api?.soutienProjectSubtotalsSave) {
    return { ok: true, state: cleaned };
  }
  const r = await api.soutienProjectSubtotalsSave({ state: cleaned });
  if (!r.success || !r.data?.state) {
    return { ok: false, error: r.error ?? i18n.t('system.saveFailed') };
  }
  syncLocalStorageCache(r.data.state);
  return { ok: true, state: r.data.state };
}
