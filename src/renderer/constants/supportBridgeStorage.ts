/**
 * Préférence d’affichage : inclure les transactions bancaires typées Support
 * dans le tableau des dons (page Soutien). N’écrit pas dans Support_data.csv.
 */

export const SUPPORT_BRIDGE_STORAGE_KEY = 'chamaccounts-support-bridge-enabled';
export const SUPPORT_BRIDGE_CHANGED_EVENT = 'chamaccounts-support-bridge-changed';

/** Par défaut activé = comportement historique. */
export const SUPPORT_BRIDGE_DEFAULT_ENABLED = true;

export function readSupportBridgeEnabledFromStorage(): boolean {
  try {
    const v = localStorage.getItem(SUPPORT_BRIDGE_STORAGE_KEY);
    if (v === 'false') return false;
    if (v === 'true') return true;
  } catch {
    /* ignore */
  }
  return SUPPORT_BRIDGE_DEFAULT_ENABLED;
}

export function writeSupportBridgeEnabledToStorage(enabled: boolean): void {
  try {
    localStorage.setItem(SUPPORT_BRIDGE_STORAGE_KEY, enabled ? 'true' : 'false');
  } catch {
    /* ignore */
  }
  try {
    window.dispatchEvent(new Event(SUPPORT_BRIDGE_CHANGED_EVENT));
  } catch {
    /* ignore */
  }
}
