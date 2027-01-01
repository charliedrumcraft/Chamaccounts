/**
 * Accès renderer aux devises d’affichage du profil (AppState/display_currencies.json via IPC).
 */

import {
  DISPLAY_CURRENCY_PREF_KEYS,
  collectDisplayCurrenciesFromEntries,
  displayCurrenciesToLocalStorageEntries,
  isDisplayCurrencyPrefKey,
  parseDisplayCurrenciesFile,
  upsertDisplayCurrencyPref,
  type DisplayCurrenciesFile,
  type DisplayCurrencyPrefKey,
} from '@/shared/displayCurrencies';
import i18n from '../i18n';

export const DISPLAY_CURRENCIES_CHANGED_EVENT = 'chamaccounts-display-currencies-changed';

let cachedFile: DisplayCurrenciesFile | null = null;

function notifyChanged(): void {
  try {
    window.dispatchEvent(new Event(DISPLAY_CURRENCIES_CHANGED_EVENT));
  } catch {
    /* ignore */
  }
}

function applyFileToLocalStorage(file: DisplayCurrenciesFile): void {
  for (const [k, v] of displayCurrenciesToLocalStorageEntries(file)) {
    try {
      localStorage.setItem(k, v);
    } catch {
      /* ignore */
    }
  }
  cachedFile = parseDisplayCurrenciesFile(file);
  notifyChanged();
}

function collectFromLocalStorage(): DisplayCurrenciesFile {
  const entries: Array<[string, string]> = [];
  try {
    for (const key of DISPLAY_CURRENCY_PREF_KEYS) {
      const v = localStorage.getItem(key);
      if (v != null) entries.push([key, v]);
    }
  } catch {
    /* ignore */
  }
  return collectDisplayCurrenciesFromEntries(entries);
}

export function getCachedDisplayCurrenciesFile(): DisplayCurrenciesFile {
  return cachedFile ?? collectFromLocalStorage();
}

export async function loadDisplayCurrenciesFromProfile(): Promise<DisplayCurrenciesFile> {
  const api = window.electronAPI;
  if (!api?.displayCurrenciesGet) {
    const local = collectFromLocalStorage();
    cachedFile = local;
    return local;
  }
  const r = await api.displayCurrenciesGet();
  if (!r.success || !r.data?.file) {
    const local = collectFromLocalStorage();
    cachedFile = local;
    return local;
  }
  const local = collectFromLocalStorage();
  if (
    Object.keys(r.data.file.prefs).length === 0 &&
    Object.keys(local.prefs).length > 0 &&
    api.displayCurrenciesSave
  ) {
    const saved = await api.displayCurrenciesSave({ file: local });
    if (saved.success && saved.data?.file) {
      applyFileToLocalStorage(saved.data.file);
      return saved.data.file;
    }
  }
  applyFileToLocalStorage(r.data.file);
  return r.data.file;
}

export async function saveDisplayCurrenciesToProfile(
  file: DisplayCurrenciesFile
): Promise<{ ok: true; file: DisplayCurrenciesFile } | { ok: false; error: string }> {
  const cleaned = parseDisplayCurrenciesFile(file);
  applyFileToLocalStorage(cleaned);
  const api = window.electronAPI;
  if (!api?.displayCurrenciesSave) {
    return { ok: true, file: cleaned };
  }
  const r = await api.displayCurrenciesSave({ file: cleaned });
  if (!r.success || !r.data?.file) {
    return { ok: false, error: r.error ?? i18n.t('system.saveFailed') };
  }
  applyFileToLocalStorage(r.data.file);
  return { ok: true, file: r.data.file };
}

/** Persiste une préférence de devise d’affichage (LS + profil). */
export function persistDisplayCurrencyPref(key: string, value: string): void {
  if (!isDisplayCurrencyPrefKey(key)) {
    try {
      localStorage.setItem(key, value);
    } catch {
      /* ignore */
    }
    return;
  }
  const next = upsertDisplayCurrencyPref(getCachedDisplayCurrenciesFile(), key, value);
  try {
    localStorage.setItem(key, value);
  } catch {
    /* ignore */
  }
  cachedFile = next;
  void saveDisplayCurrenciesToProfile(next);
}

export function readDisplayCurrencyPref(key: DisplayCurrencyPrefKey): string | null {
  try {
    return localStorage.getItem(key);
  } catch {
    return null;
  }
}

export async function hydrateDisplayCurrenciesFromProfileFile(): Promise<boolean> {
  const before = JSON.stringify(collectFromLocalStorage());
  const fromProfile = await loadDisplayCurrenciesFromProfile();
  const after = JSON.stringify(fromProfile);
  return before !== after;
}
