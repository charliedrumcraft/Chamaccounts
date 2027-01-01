/**
 * Lecture / écriture de AppState/exchange_rates.json.
 * Migration depuis local_storage_snapshot.csv si le fichier est absent.
 */

import * as fs from 'fs';
import * as path from 'path';
import { EXCHANGE_RATES_JSON_PATH, LOCAL_STORAGE_SNAPSHOT_CSV_PATH } from '../../shared/dataPaths';
import {
  collectExchangeRatesFromEntries,
  parseExchangeRatesFile,
  parseExchangeRatesFilePayload,
  serializeExchangeRatesFile,
  type ExchangeRatesFile,
} from '../../shared/exchangeRates';

function fileFullPath(dataRoot: string): string {
  return path.join(dataRoot, EXCHANGE_RATES_JSON_PATH);
}

function snapshotFullPath(dataRoot: string): string {
  return path.join(dataRoot, LOCAL_STORAGE_SNAPSHOT_CSV_PATH);
}

function readSnapshotEntries(csvPath: string): Array<[string, string]> {
  if (!fs.existsSync(csvPath)) return [];
  let text: string;
  try {
    text = fs.readFileSync(csvPath, 'utf-8');
  } catch {
    return [];
  }
  const out: Array<[string, string]> = [];
  for (const line of text.split(/\r?\n/)) {
    if (!line || line.startsWith('"key"') || line.startsWith('key;')) continue;
    const m = line.match(/^"?([^"]+)"?\s*;\s*(.*)$/);
    if (!m) continue;
    const key = (m[1] ?? '').trim();
    let value = m[2] ?? '';
    if (value.startsWith('"') && value.endsWith('"')) {
      value = value.slice(1, -1).replace(/""/g, '"');
    }
    if (!key || key === 'key') continue;
    out.push([key, value]);
  }
  return out;
}

export function readExchangeRates(dataRoot: string): ExchangeRatesFile | null {
  const p = fileFullPath(dataRoot);
  if (!fs.existsSync(p)) return null;
  try {
    return parseExchangeRatesFilePayload(fs.readFileSync(p, 'utf-8'));
  } catch {
    return null;
  }
}

export function writeExchangeRates(dataRoot: string, file: ExchangeRatesFile): void {
  const p = fileFullPath(dataRoot);
  fs.mkdirSync(path.dirname(p), { recursive: true });
  fs.writeFileSync(p, serializeExchangeRatesFile(file), 'utf-8');
}

export function ensureExchangeRates(dataRoot: string): ExchangeRatesFile {
  const existing = readExchangeRates(dataRoot);
  if (existing) return existing;

  const fromSnap = collectExchangeRatesFromEntries(readSnapshotEntries(snapshotFullPath(dataRoot)));
  writeExchangeRates(dataRoot, fromSnap);
  return fromSnap;
}

export function saveExchangeRates(
  dataRoot: string,
  file: ExchangeRatesFile
): ExchangeRatesFile {
  const cleaned = parseExchangeRatesFile(file);
  writeExchangeRates(dataRoot, cleaned);
  return cleaned;
}
