/**
 * Accès renderer aux taux de change du profil (AppState/exchange_rates.json via IPC).
 */

import {
  collectExchangeRatesFromEntries,
  exchangeRatePairId,
  exchangeRateStorageKeys,
  exchangeRatesToLocalStorageEntries,
  parseExchangeRatesFile,
  upsertExchangeRatePair,
  type ExchangeRatePairState,
  type ExchangeRatesFile,
} from '@/shared/exchangeRates';
import i18n from '../i18n';

export const EXCHANGE_RATES_CHANGED_EVENT = 'chamaccounts-exchange-rates-changed';

let cachedFile: ExchangeRatesFile | null = null;

function notifyChanged(): void {
  try {
    window.dispatchEvent(new Event(EXCHANGE_RATES_CHANGED_EVENT));
  } catch {
    /* ignore */
  }
}

function applyFileToLocalStorage(file: ExchangeRatesFile): void {
  for (const [k, v] of exchangeRatesToLocalStorageEntries(file)) {
    try {
      localStorage.setItem(k, v);
    } catch {
      /* ignore */
    }
  }
  cachedFile = parseExchangeRatesFile(file);
  notifyChanged();
}

function collectFromLocalStorage(): ExchangeRatesFile {
  const entries: Array<[string, string]> = [];
  try {
    for (let i = 0; i < localStorage.length; i++) {
      const k = localStorage.key(i);
      if (!k) continue;
      if (
        k.startsWith('settings-rate-') ||
        k.startsWith('settings-eurgbp-') ||
        k.startsWith('settings-chfgbp-')
      ) {
        const v = localStorage.getItem(k);
        if (v != null) entries.push([k, v]);
      }
    }
  } catch {
    /* ignore */
  }
  return collectExchangeRatesFromEntries(entries);
}

export function getCachedExchangeRatesFile(): ExchangeRatesFile {
  return cachedFile ?? collectFromLocalStorage();
}

export async function loadExchangeRatesFromProfile(): Promise<ExchangeRatesFile> {
  const api = window.electronAPI;
  if (!api?.exchangeRatesGet) {
    const local = collectFromLocalStorage();
    cachedFile = local;
    return local;
  }
  const r = await api.exchangeRatesGet();
  if (!r.success || !r.data?.file) {
    const local = collectFromLocalStorage();
    cachedFile = local;
    return local;
  }
  // Si le fichier profil est vide mais le LS a des taux, pousser le LS vers le profil.
  const local = collectFromLocalStorage();
  if (
    Object.keys(r.data.file.pairs).length === 0 &&
    Object.keys(local.pairs).length > 0 &&
    api.exchangeRatesSave
  ) {
    const saved = await api.exchangeRatesSave({ file: local });
    if (saved.success && saved.data?.file) {
      applyFileToLocalStorage(saved.data.file);
      return saved.data.file;
    }
  }
  applyFileToLocalStorage(r.data.file);
  return r.data.file;
}

export async function saveExchangeRatesToProfile(
  file: ExchangeRatesFile
): Promise<{ ok: true; file: ExchangeRatesFile } | { ok: false; error: string }> {
  const cleaned = parseExchangeRatesFile(file);
  applyFileToLocalStorage(cleaned);
  const api = window.electronAPI;
  if (!api?.exchangeRatesSave) {
    return { ok: true, file: cleaned };
  }
  const r = await api.exchangeRatesSave({ file: cleaned });
  if (!r.success || !r.data?.file) {
    return { ok: false, error: r.error ?? i18n.t('system.saveFailed') };
  }
  applyFileToLocalStorage(r.data.file);
  return { ok: true, file: r.data.file };
}

/** Met à jour une paire (LS + fichier profil). */
export function persistExchangeRatePair(
  from: string,
  to: string,
  patch: Partial<ExchangeRatePairState>
): void {
  const next = upsertExchangeRatePair(getCachedExchangeRatesFile(), from, to, patch);
  // Écriture LS immédiate pour la paire
  const id = exchangeRatePairId(from, to);
  const state = next.pairs[id];
  if (state) {
    const keys = exchangeRateStorageKeys(from, to);
    try {
      localStorage.setItem(keys.manual, state.manual);
      localStorage.setItem(keys.useLive, String(state.useLive));
      if (state.liveRate != null) localStorage.setItem(keys.liveRate, state.liveRate);
    } catch {
      /* ignore */
    }
  }
  cachedFile = next;
  void saveExchangeRatesToProfile(next);
}

export async function hydrateExchangeRatesFromProfileFile(): Promise<boolean> {
  const before = JSON.stringify(collectFromLocalStorage());
  const fromProfile = await loadExchangeRatesFromProfile();
  const after = JSON.stringify(fromProfile);
  return before !== after;
}
