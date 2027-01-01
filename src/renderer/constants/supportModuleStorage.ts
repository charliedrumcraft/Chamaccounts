/**
 * Mode « module Soutien / dons » : afficher ou masquer toute l’UI liée.
 * N’écrit pas / ne supprime pas Support_data.csv.
 */

export const SUPPORT_MODULE_STORAGE_KEY = 'chamaccounts-support-module-enabled';
export const SUPPORT_MODULE_CHANGED_EVENT = 'chamaccounts-support-module-changed';

/** Par défaut activé = comportement historique. */
export const SUPPORT_MODULE_DEFAULT_ENABLED = true;

export function readSupportModuleEnabledFromStorage(): boolean {
  try {
    const v = localStorage.getItem(SUPPORT_MODULE_STORAGE_KEY);
    if (v === 'false') return false;
    if (v === 'true') return true;
  } catch {
    /* ignore */
  }
  return SUPPORT_MODULE_DEFAULT_ENABLED;
}

export function writeSupportModuleEnabledToStorage(enabled: boolean): void {
  try {
    localStorage.setItem(SUPPORT_MODULE_STORAGE_KEY, enabled ? 'true' : 'false');
  } catch {
    /* ignore */
  }
  try {
    window.dispatchEvent(new Event(SUPPORT_MODULE_CHANGED_EVENT));
  } catch {
    /* ignore */
  }
}
