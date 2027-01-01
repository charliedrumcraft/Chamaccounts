/**
 * Taux de change du profil (AppState/exchange_rates.json).
 * Paires secondaires → primaire ; miroir aussi en localStorage.
 */

export type ExchangeRatePairState = {
  /** Taux manuel (texte, pour coller à l’UI). */
  manual: string;
  useLive: boolean;
  /** Dernier taux live connu (texte). */
  liveRate?: string;
};

export type ExchangeRatesFile = {
  version: 1;
  /** Clé = FROM+TO en majuscules, ex. EURGBP. */
  pairs: Record<string, ExchangeRatePairState>;
};

export const DEFAULT_EXCHANGE_RATES: ExchangeRatesFile = {
  version: 1,
  pairs: {},
};

/** Clés localStorage historiques (primary = GBP). */
export const LEGACY_EXCHANGE_RATE_LS_KEYS = {
  EURGBP: {
    manual: 'settings-eurgbp-manual',
    useLive: 'settings-eurgbp-use-live',
    liveRate: 'settings-eurgbp-live-rate',
  },
  CHFGBP: {
    manual: 'settings-chfgbp-manual',
    useLive: 'settings-chfgbp-use-live',
    liveRate: 'settings-chfgbp-live-rate',
  },
} as const;

export function exchangeRatePairId(from: string, to: string): string {
  return `${(from || '').trim().toUpperCase()}${(to || '').trim().toUpperCase()}`;
}

export function exchangeRateStorageKeys(from: string, to: string) {
  const pair = `${(from || '').trim().toUpperCase()}${(to || '').trim().toUpperCase()}`.toLowerCase();
  return {
    manual: `settings-rate-${pair}-manual`,
    useLive: `settings-rate-${pair}-use-live`,
    liveRate: `settings-rate-${pair}-live-rate`,
  };
}

function isPairState(x: unknown): x is ExchangeRatePairState {
  if (typeof x !== 'object' || x === null) return false;
  const o = x as Record<string, unknown>;
  if (typeof o.manual !== 'string') return false;
  if (typeof o.useLive !== 'boolean') return false;
  if (o.liveRate !== undefined && typeof o.liveRate !== 'string') return false;
  return true;
}

export function parseExchangeRatesFile(raw: unknown): ExchangeRatesFile {
  if (typeof raw !== 'object' || raw === null) {
    return { version: 1, pairs: {} };
  }
  const obj = raw as Record<string, unknown>;
  const pairsRaw = obj.pairs;
  const pairs: Record<string, ExchangeRatePairState> = {};
  if (pairsRaw && typeof pairsRaw === 'object') {
    for (const [k, v] of Object.entries(pairsRaw as Record<string, unknown>)) {
      const id = k.trim().toUpperCase();
      if (!id || !isPairState(v)) continue;
      pairs[id] = {
        manual: v.manual,
        useLive: v.useLive,
        ...(v.liveRate !== undefined && v.liveRate.trim() !== ''
          ? { liveRate: v.liveRate }
          : {}),
      };
    }
  }
  return { version: 1, pairs };
}

export function parseExchangeRatesFilePayload(raw: string): ExchangeRatesFile {
  try {
    return parseExchangeRatesFile(JSON.parse(raw) as unknown);
  } catch {
    return { version: 1, pairs: {} };
  }
}

export function serializeExchangeRatesFile(file: ExchangeRatesFile): string {
  const cleaned = parseExchangeRatesFile(file);
  return `${JSON.stringify(cleaned, null, 2)}\n`;
}

/** Construit le fichier à partir d’entrées clé/valeur (localStorage ou snapshot). */
export function collectExchangeRatesFromEntries(
  entries: Iterable<[string, string]>
): ExchangeRatesFile {
  const map = new Map<string, string>();
  for (const [k, v] of entries) map.set(k, v);

  const pairs: Record<string, ExchangeRatePairState> = {};
  const ensure = (id: string): ExchangeRatePairState => {
    if (!pairs[id]) pairs[id] = { manual: '1', useLive: false };
    return pairs[id]!;
  };

  for (const [key, value] of map) {
    const m = /^settings-rate-([a-z0-9]+)-(manual|use-live|live-rate)$/i.exec(key);
    if (!m) continue;
    const id = (m[1] ?? '').toUpperCase();
    const field = (m[2] ?? '').toLowerCase();
    if (!id) continue;
    const p = ensure(id);
    if (field === 'manual') p.manual = value;
    else if (field === 'use-live') p.useLive = value === 'true';
    else if (field === 'live-rate' && value.trim()) p.liveRate = value;
  }

  for (const [id, keys] of Object.entries(LEGACY_EXCHANGE_RATE_LS_KEYS)) {
    const from = id.slice(0, 3);
    const to = id.slice(3);
    const modern = exchangeRateStorageKeys(from, to);
    const hasModern =
      map.has(modern.manual) || map.has(modern.useLive) || map.has(modern.liveRate);
    if (hasModern) continue;

    const manual = map.get(keys.manual);
    const useLive = map.get(keys.useLive);
    const liveRate = map.get(keys.liveRate);
    if (manual == null && useLive == null && liveRate == null) continue;
    pairs[id] = {
      manual: manual ?? '1',
      useLive: useLive === 'true',
      ...(liveRate && liveRate.trim() ? { liveRate } : {}),
    };
  }

  return parseExchangeRatesFile({ version: 1, pairs });
}

/** Liste clé/valeur localStorage à écrire pour un fichier taux. */
export function exchangeRatesToLocalStorageEntries(
  file: ExchangeRatesFile
): Array<[string, string]> {
  const cleaned = parseExchangeRatesFile(file);
  const out: Array<[string, string]> = [];
  for (const [id, state] of Object.entries(cleaned.pairs)) {
    if (id.length < 6) continue;
    const from = id.slice(0, 3);
    const to = id.slice(3);
    const keys = exchangeRateStorageKeys(from, to);
    out.push([keys.manual, state.manual]);
    out.push([keys.useLive, String(state.useLive)]);
    if (state.liveRate != null && state.liveRate.trim() !== '') {
      out.push([keys.liveRate, state.liveRate]);
    }
    const legacy = LEGACY_EXCHANGE_RATE_LS_KEYS[id as keyof typeof LEGACY_EXCHANGE_RATE_LS_KEYS];
    if (legacy) {
      out.push([legacy.manual, state.manual]);
      out.push([legacy.useLive, String(state.useLive)]);
      if (state.liveRate != null && state.liveRate.trim() !== '') {
        out.push([legacy.liveRate, state.liveRate]);
      }
    }
  }
  return out;
}

export function upsertExchangeRatePair(
  file: ExchangeRatesFile,
  from: string,
  to: string,
  patch: Partial<ExchangeRatePairState>
): ExchangeRatesFile {
  const id = exchangeRatePairId(from, to);
  const cleaned = parseExchangeRatesFile(file);
  const prev = cleaned.pairs[id] ?? { manual: '1', useLive: false };
  const next: ExchangeRatePairState = {
    manual: typeof patch.manual === 'string' ? patch.manual : prev.manual,
    useLive: typeof patch.useLive === 'boolean' ? patch.useLive : prev.useLive,
  };
  const live =
    patch.liveRate !== undefined
      ? patch.liveRate
      : prev.liveRate;
  if (live != null && String(live).trim() !== '') next.liveRate = String(live);
  return {
    version: 1,
    pairs: { ...cleaned.pairs, [id]: next },
  };
}
