/**
 * Mapping libellés Paramètres / en-têtes CSV → codes internes (partagé main + renderer).
 */

export type AccountFiatCurrency = string;

export const SETTINGS_ACCOUNT_NAME_TO_CODE: Record<string, string> = {
  CM: 'CM',
  'REV EUR': 'REV_EUR',
  'REV GBP': 'REV_GBP',
  'REV GBP S': 'REV GBP S',
  'REV CHF': 'REV_CHF',
  N26FR: 'N26FR',
  N26DE: 'N26DE',
  'HSBC A/C': 'HSBC_AC',
  'HSBC OBS': 'HSBC_SAVINGS',
  Advanzia: 'ADVZ',
  Cash: 'CASH',
};

export const COLUMN_TO_ACCOUNT_CODE: Record<string, string> = {
  ...SETTINGS_ACCOUNT_NAME_TO_CODE,
  'HSBC SAVINGS': 'HSBC_SAVINGS',
  LM: 'CM',
  'LB CM': 'CM',
  'Revolut GBP': 'REV_GBP',
  'Revolut GBP Savings': 'REV GBP S',
  'REV GBP Savings': 'REV GBP S',
  'Revolut EUR': 'REV_EUR',
  'Revolut CHF': 'REV_CHF',
  'Cash EUR': 'CASH',
  Advanz: 'ADVZ',
};

export const ACCOUNT_CODE_TO_CURRENCY: Record<string, string> = {
  REV_GBP: '£',
  'REV GBP S': '£',
  REV_CHF: 'CHF',
  HSBC_SAVINGS: '£',
  HSBC_AC: '£',
  CM: '€',
  N26FR: '€',
  N26DE: '€',
  REV_EUR: '€',
  ADVZ: '€',
  CASH: '€',
};

export type AccountHeaderAliasEntry = {
  name: string;
  aliases?: readonly string[];
};

export function getBalanceCodeForSettingsAccountName(name: string): string | null {
  const t = name.trim();
  if (!t) return null;
  if (t === 'LM') return 'CM';
  const mapped = SETTINGS_ACCOUNT_NAME_TO_CODE[t];
  if (mapped !== undefined) return mapped;
  return t;
}

function normalizeAccountHeaderLabel(header: string): string {
  return header.replace(/^\uFEFF/, '').trim().replace(/\s+/g, ' ');
}

function isDateAccountBalanceHeader(normalizedHeader: string): boolean {
  if (!normalizedHeader) return false;
  if (/^date$/i.test(normalizedHeader)) return true;
  if (/^date[\s_/(-]/i.test(normalizedHeader)) return true;
  return false;
}

/** Nom principal Paramètres pour un libellé (nom ou alias), insensible à la casse. */
export function resolveRecognisedAccountLabelToName(
  header: string,
  accountEntries: readonly AccountHeaderAliasEntry[] | undefined
): string | undefined {
  if (!accountEntries?.length) return undefined;
  const normalized = normalizeAccountHeaderLabel(header);
  if (!normalized) return undefined;
  const lo = normalized.toLowerCase();
  for (const e of accountEntries) {
    const name = (e.name ?? '').trim();
    if (!name) continue;
    if (name.toLowerCase() === lo) return name;
    for (const a of e.aliases ?? []) {
      if (a.trim().toLowerCase() === lo) return name;
    }
  }
  return undefined;
}

/** Résolution via TABLEAU intégré uniquement (sans repli sur le libellé brut). */
function resolveBuiltinAccountHeaderToCode(normalizedHeader: string): string | undefined {
  let code =
    COLUMN_TO_ACCOUNT_CODE[normalizedHeader] ??
    COLUMN_TO_ACCOUNT_CODE[normalizedHeader.trim()];
  if (!code) {
    const lo = normalizedHeader.toLowerCase();
    for (const [csvHeader, accountCode] of Object.entries(COLUMN_TO_ACCOUNT_CODE)) {
      if (csvHeader.toLowerCase() === lo) {
        code = accountCode;
        break;
      }
    }
  }
  if (!code) {
    const headerLo = normalizedHeader.toLowerCase();
    let bestLen = -1;
    for (const [csvHeader, accountCode] of Object.entries(COLUMN_TO_ACCOUNT_CODE)) {
      const csvLo = csvHeader.toLowerCase();
      if (headerLo.includes(csvLo) || csvLo.includes(headerLo)) {
        // Préférer le libellé le plus long : « REV GBP S » ne doit pas retomber sur « REV GBP ».
        if (csvHeader.length > bestLen) {
          bestLen = csvHeader.length;
          code = accountCode;
        }
      }
    }
  }
  return code;
}

function primarySettingsNameForBalanceCode(
  code: string,
  accountEntries: readonly AccountHeaderAliasEntry[] | undefined
): string | undefined {
  if (accountEntries?.length) {
    for (const e of accountEntries) {
      const name = (e.name ?? '').trim();
      if (!name) continue;
      if (getBalanceCodeForSettingsAccountName(name) === code) return name;
    }
  }
  for (const [settingsName, mapped] of Object.entries(SETTINGS_ACCOUNT_NAME_TO_CODE)) {
    if (mapped === code) return settingsName;
  }
  return undefined;
}

/**
 * Infère la cible d’en-tête wizard (DATE ou nom de compte Paramètres) à partir du libellé source.
 * Prend en compte les alias des données reconnues (ex. « N26 Charlie » → N26FR).
 */
export function inferAccountBalanceColumnTarget(
  label: string,
  accountEntries: readonly AccountHeaderAliasEntry[] = []
): string {
  const normalizedHeader = normalizeAccountHeaderLabel(label);
  if (!normalizedHeader) return label;
  if (isDateAccountBalanceHeader(normalizedHeader)) return 'DATE';

  const fromRecognised = resolveRecognisedAccountLabelToName(normalizedHeader, accountEntries);
  if (fromRecognised) return fromRecognised;

  const builtinCode = resolveBuiltinAccountHeaderToCode(normalizedHeader);
  if (builtinCode) {
    return primarySettingsNameForBalanceCode(builtinCode, accountEntries) ?? builtinCode;
  }

  return normalizedHeader;
}

export function resolveAccountHeaderToCode(
  header: string | undefined,
  accountEntries?: readonly AccountHeaderAliasEntry[]
): string | undefined {
  if (!header) return undefined;
  const normalizedHeader = normalizeAccountHeaderLabel(header);
  if (!normalizedHeader || /^date$/i.test(normalizedHeader)) return undefined;

  const fromRecognised = resolveRecognisedAccountLabelToName(normalizedHeader, accountEntries);
  if (fromRecognised) {
    return getBalanceCodeForSettingsAccountName(fromRecognised) ?? fromRecognised;
  }

  const code = resolveBuiltinAccountHeaderToCode(normalizedHeader);
  if (code) return code;
  return normalizedHeader;
}

export function defaultFiatForSettingsAccountName(name: string): AccountFiatCurrency {
  const code = getBalanceCodeForSettingsAccountName(name);
  if (!code) return 'EUR';
  const sym = ACCOUNT_CODE_TO_CURRENCY[code] ?? '€';
  if (sym === '£') return 'GBP';
  if (sym === 'CHF') return 'CHF';
  return 'EUR';
}

export function formatAmountForFiat(amount: number, fiat: AccountFiatCurrency): string {
  if (Math.abs(amount) < 1e-9) return '';
  const neg = amount < 0;
  const v = Math.abs(amount);
  const [intPart, dec] = v.toFixed(2).replace('.', ',').split(',');
  const intDotted = intPart.replace(/\B(?=(\d{3})+(?!\d))/g, '.');
  if (fiat === 'GBP') {
    return `${neg ? '-' : ''}£${intDotted},${dec}`;
  }
  if (fiat === 'CHF') {
    return `${neg ? '-' : ''}${intDotted},${dec} CHF`;
  }
  return `${neg ? '-' : ''}${intDotted},${dec} €`;
}

/** DTO IPC (Date non sérialisable). */
export interface BalanceRowDto {
  dateMs: number;
  balances: Record<string, number>;
}

export interface BalanceAccountColumn {
  name: string;
  currency: AccountFiatCurrency;
}
