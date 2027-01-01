/**
 * Devises d’affichage du profil (AppState/display_currencies.json).
 * Miroir aussi en localStorage (clés historiques).
 */

/** Clés localStorage des devises d’affichage liées au profil. */
export const DISPLAY_CURRENCY_PREF_KEYS = [
  'support-display-currency',
  'annual-budget-display-currency',
  'financial-statement-display-currency',
  'monthly-accounting-display-currency',
  /** @deprecated migré vers monthly-accounting-display-currency */
  'monthly-accounting-cumulative-chart-y-axis-currency',
  'dashboard-display-currency',
  /** @deprecated migré vers dashboard-display-currency */
  'dashboard-chart-y-axis-currency',
  'dashboard-movements-y-axis-currency',
  'dashboard-movements-compare-y-axis-currency',
  'dashboard-vue-globale-y-axis-currency',
  'dashboard-tables-y-axis-currency',
  'dashboard-y-axis-currency',
] as const;

export type DisplayCurrencyPrefKey = (typeof DISPLAY_CURRENCY_PREF_KEYS)[number];

export type DisplayCurrenciesFile = {
  version: 1;
  /** Clé = clé localStorage historique, valeur = symbole/code d’affichage. */
  prefs: Partial<Record<DisplayCurrencyPrefKey, string>>;
};

export const DEFAULT_DISPLAY_CURRENCIES: DisplayCurrenciesFile = {
  version: 1,
  prefs: {},
};

const KEY_SET = new Set<string>(DISPLAY_CURRENCY_PREF_KEYS);

export function isDisplayCurrencyPrefKey(key: string): key is DisplayCurrencyPrefKey {
  return KEY_SET.has(key);
}

export function parseDisplayCurrenciesFile(raw: unknown): DisplayCurrenciesFile {
  if (typeof raw !== 'object' || raw === null) {
    return { version: 1, prefs: {} };
  }
  const obj = raw as Record<string, unknown>;
  const prefsRaw = obj.prefs;
  const prefs: Partial<Record<DisplayCurrencyPrefKey, string>> = {};
  if (prefsRaw && typeof prefsRaw === 'object') {
    for (const [k, v] of Object.entries(prefsRaw as Record<string, unknown>)) {
      if (!isDisplayCurrencyPrefKey(k)) continue;
      if (typeof v !== 'string') continue;
      const t = v.trim();
      if (!t) continue;
      prefs[k] = t;
    }
  }
  return { version: 1, prefs };
}

export function parseDisplayCurrenciesFilePayload(raw: string): DisplayCurrenciesFile {
  try {
    return parseDisplayCurrenciesFile(JSON.parse(raw) as unknown);
  } catch {
    return { version: 1, prefs: {} };
  }
}

export function serializeDisplayCurrenciesFile(file: DisplayCurrenciesFile): string {
  const cleaned = parseDisplayCurrenciesFile(file);
  return `${JSON.stringify(cleaned, null, 2)}\n`;
}

export function collectDisplayCurrenciesFromEntries(
  entries: Iterable<[string, string]>
): DisplayCurrenciesFile {
  const prefs: Partial<Record<DisplayCurrencyPrefKey, string>> = {};
  for (const [k, v] of entries) {
    if (!isDisplayCurrencyPrefKey(k)) continue;
    const t = (v ?? '').trim();
    if (!t) continue;
    prefs[k] = t;
  }
  return { version: 1, prefs };
}

export function displayCurrenciesToLocalStorageEntries(
  file: DisplayCurrenciesFile
): Array<[string, string]> {
  const cleaned = parseDisplayCurrenciesFile(file);
  const out: Array<[string, string]> = [];
  for (const key of DISPLAY_CURRENCY_PREF_KEYS) {
    const v = cleaned.prefs[key];
    if (v != null && v.trim() !== '') out.push([key, v]);
  }
  return out;
}

export function upsertDisplayCurrencyPref(
  file: DisplayCurrenciesFile,
  key: DisplayCurrencyPrefKey,
  value: string
): DisplayCurrenciesFile {
  const cleaned = parseDisplayCurrenciesFile(file);
  const t = value.trim();
  const prefs = { ...cleaned.prefs };
  if (!t) delete prefs[key];
  else prefs[key] = t;
  return { version: 1, prefs };
}
