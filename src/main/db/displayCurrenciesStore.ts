/**
 * Lecture / écriture de AppState/display_currencies.json.
 * Migration depuis local_storage_snapshot.csv si le fichier est absent.
 */

import * as fs from 'fs';
import * as path from 'path';
import {
  DISPLAY_CURRENCIES_JSON_PATH,
  LOCAL_STORAGE_SNAPSHOT_CSV_PATH,
} from '../../shared/dataPaths';
import {
  collectDisplayCurrenciesFromEntries,
  parseDisplayCurrenciesFile,
  parseDisplayCurrenciesFilePayload,
  serializeDisplayCurrenciesFile,
  type DisplayCurrenciesFile,
} from '../../shared/displayCurrencies';

function fileFullPath(dataRoot: string): string {
  return path.join(dataRoot, DISPLAY_CURRENCIES_JSON_PATH);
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

export function readDisplayCurrencies(dataRoot: string): DisplayCurrenciesFile | null {
  const p = fileFullPath(dataRoot);
  if (!fs.existsSync(p)) return null;
  try {
    return parseDisplayCurrenciesFilePayload(fs.readFileSync(p, 'utf-8'));
  } catch {
    return null;
  }
}

export function writeDisplayCurrencies(dataRoot: string, file: DisplayCurrenciesFile): void {
  const p = fileFullPath(dataRoot);
  fs.mkdirSync(path.dirname(p), { recursive: true });
  fs.writeFileSync(p, serializeDisplayCurrenciesFile(file), 'utf-8');
}

export function ensureDisplayCurrencies(dataRoot: string): DisplayCurrenciesFile {
  const existing = readDisplayCurrencies(dataRoot);
  if (existing) return existing;

  const fromSnap = collectDisplayCurrenciesFromEntries(
    readSnapshotEntries(snapshotFullPath(dataRoot))
  );
  writeDisplayCurrencies(dataRoot, fromSnap);
  return fromSnap;
}

export function saveDisplayCurrencies(
  dataRoot: string,
  file: DisplayCurrenciesFile
): DisplayCurrenciesFile {
  const cleaned = parseDisplayCurrenciesFile(file);
  writeDisplayCurrencies(dataRoot, cleaned);
  return cleaned;
}
