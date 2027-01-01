/**
 * Lecture / écriture de AppState/soutien_title_combine.json.
 * Migration depuis local_storage_snapshot.csv si le fichier est absent.
 */

import * as fs from 'fs';
import * as path from 'path';
import {
  LOCAL_STORAGE_SNAPSHOT_CSV_PATH,
  SOUTIEN_TITLE_COMBINE_JSON_PATH,
} from '../../shared/dataPaths';
import {
  DEFAULT_SOUTIEN_TITLE_COMBINE,
  SOUTIEN_TITLE_COMBINE_STORAGE_KEY,
  parseSoutienTitleCombineFilePayload,
  parseSoutienTitleCombinePersisted,
  serializeSoutienTitleCombineFile,
  type SoutienTitleCombinePersisted,
} from '../../shared/soutienTitleCombine';

function fileFullPath(dataRoot: string): string {
  return path.join(dataRoot, SOUTIEN_TITLE_COMBINE_JSON_PATH);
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

function readFromSnapshotCsv(csvPath: string): SoutienTitleCombinePersisted {
  const raw = readKeyFromSnapshotCsv(csvPath, SOUTIEN_TITLE_COMBINE_STORAGE_KEY);
  if (!raw) return { ...DEFAULT_SOUTIEN_TITLE_COMBINE, groups: [] };
  try {
    return parseSoutienTitleCombinePersisted(JSON.parse(raw) as unknown);
  } catch {
    return { ...DEFAULT_SOUTIEN_TITLE_COMBINE, groups: [] };
  }
}

export function readSoutienTitleCombine(
  dataRoot: string
): SoutienTitleCombinePersisted | null {
  const p = fileFullPath(dataRoot);
  if (!fs.existsSync(p)) return null;
  try {
    return parseSoutienTitleCombineFilePayload(fs.readFileSync(p, 'utf-8'));
  } catch {
    return null;
  }
}

export function writeSoutienTitleCombine(
  dataRoot: string,
  state: SoutienTitleCombinePersisted
): void {
  const p = fileFullPath(dataRoot);
  fs.mkdirSync(path.dirname(p), { recursive: true });
  fs.writeFileSync(p, serializeSoutienTitleCombineFile(state), 'utf-8');
}

/**
 * Garantit le JSON profil : lit le fichier, sinon migre depuis le snapshot AppState,
 * sinon état par défaut (écrit le fichier).
 */
export function ensureSoutienTitleCombine(dataRoot: string): SoutienTitleCombinePersisted {
  const existing = readSoutienTitleCombine(dataRoot);
  if (existing) return existing;

  const fromSnap = readFromSnapshotCsv(snapshotFullPath(dataRoot));
  writeSoutienTitleCombine(dataRoot, fromSnap);
  return fromSnap;
}

export function saveSoutienTitleCombine(
  dataRoot: string,
  state: SoutienTitleCombinePersisted
): SoutienTitleCombinePersisted {
  const cleaned = parseSoutienTitleCombinePersisted(state);
  writeSoutienTitleCombine(dataRoot, cleaned);
  return cleaned;
}
