/**
 * Lecture / écriture de AppState/soutien_project_subtotals.json.
 * Migration depuis local_storage_snapshot.csv si le fichier est absent.
 */

import * as fs from 'fs';
import * as path from 'path';
import {
  LOCAL_STORAGE_SNAPSHOT_CSV_PATH,
  SOUTIEN_PROJECT_SUBTOTALS_JSON_PATH,
} from '../../shared/dataPaths';
import {
  DEFAULT_SOUTIEN_PROJECT_SUBTOTAL,
  SOUTIEN_PROJECT_SUBTOTAL_STORAGE_KEY,
  parseSoutienProjectSubtotalPersisted,
  parseSoutienProjectSubtotalsFilePayload,
  serializeSoutienProjectSubtotalsFile,
  type SoutienProjectSubtotalPersisted,
} from '../../shared/soutienProjectSubtotals';

function fileFullPath(dataRoot: string): string {
  return path.join(dataRoot, SOUTIEN_PROJECT_SUBTOTALS_JSON_PATH);
}

function snapshotFullPath(dataRoot: string): string {
  return path.join(dataRoot, LOCAL_STORAGE_SNAPSHOT_CSV_PATH);
}

function readKeyFromSnapshotCsv(csvPath: string, key: string): string | null {
  if (!fs.existsSync(csvPath)) return null;
  let text: string;
  try {
    text = fs.readFileSync(csvPath, 'utf-8');
  } catch {
    return null;
  }
  const escaped = key.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const re = new RegExp(`^"?${escaped}"?\\s*;\\s*(.*)$`, 'i');
  for (const line of text.split(/\r?\n/)) {
    if (!line.includes(key)) continue;
    const m = line.match(re);
    if (!m) continue;
    let value = m[1] ?? '';
    if (value.startsWith('"') && value.endsWith('"')) {
      value = value.slice(1, -1).replace(/""/g, '"');
    }
    return value;
  }
  return null;
}

function readFromSnapshotCsv(csvPath: string): SoutienProjectSubtotalPersisted {
  const raw = readKeyFromSnapshotCsv(csvPath, SOUTIEN_PROJECT_SUBTOTAL_STORAGE_KEY);
  if (!raw) return { ...DEFAULT_SOUTIEN_PROJECT_SUBTOTAL, groups: [] };
  try {
    return parseSoutienProjectSubtotalPersisted(JSON.parse(raw) as unknown);
  } catch {
    return { ...DEFAULT_SOUTIEN_PROJECT_SUBTOTAL, groups: [] };
  }
}

export function readSoutienProjectSubtotals(
  dataRoot: string
): SoutienProjectSubtotalPersisted | null {
  const p = fileFullPath(dataRoot);
  if (!fs.existsSync(p)) return null;
  try {
    return parseSoutienProjectSubtotalsFilePayload(fs.readFileSync(p, 'utf-8'));
  } catch {
    return null;
  }
}

export function writeSoutienProjectSubtotals(
  dataRoot: string,
  state: SoutienProjectSubtotalPersisted
): void {
  const p = fileFullPath(dataRoot);
  fs.mkdirSync(path.dirname(p), { recursive: true });
  fs.writeFileSync(p, serializeSoutienProjectSubtotalsFile(state), 'utf-8');
}

/**
 * Garantit le JSON profil : lit le fichier, sinon migre depuis le snapshot AppState,
 * sinon état par défaut (écrit le fichier).
 */
export function ensureSoutienProjectSubtotals(
  dataRoot: string
): SoutienProjectSubtotalPersisted {
  const existing = readSoutienProjectSubtotals(dataRoot);
  if (existing) return existing;

  const fromSnap = readFromSnapshotCsv(snapshotFullPath(dataRoot));
  writeSoutienProjectSubtotals(dataRoot, fromSnap);
  return fromSnap;
}

export function saveSoutienProjectSubtotals(
  dataRoot: string,
  state: SoutienProjectSubtotalPersisted
): SoutienProjectSubtotalPersisted {
  const cleaned = parseSoutienProjectSubtotalPersisted(state);
  writeSoutienProjectSubtotals(dataRoot, cleaned);
  return cleaned;
}
