import { useState, useEffect, useMemo, useCallback, useRef, type SetStateAction } from 'react';
import { useTranslation } from 'react-i18next';
import {
  loadAccountBalanceImportWizardModel,
  buildAbImportWizardModelFromClipboardText,
  mergeAbImportWizardModels,
  buildImportRecordFromRawRow,
  balanceRowFromImportRecord,
  formatBalanceRowForWizardDisplay,
  balanceRowFromMappedDisplayRecord,
  orderedAccountEntries,
  rawRowQuickWarnings,
  inferAccountBalanceColumnTarget,
  type AbImportWizardParseOptions,
  type AbImportWizardModel,
  type AbImportWizardRawRow,
} from '../services/accountBalanceImportWizardService';
import { accountBalanceImportFile } from '@/shared/dataPaths';
import { removeImportedRowsFromImportFolder } from '../services/importWizardRemoveFromDiskService';
import { detectAccountBalanceAnomalies, type AccountBalanceActiveAccount } from '../services/AnomalyDetectionService';
import { formatAnomalyReasons } from '../i18n/formatAnomalyReason';
import type { AnomalyReason } from '@/shared/anomalyReasons';
import { loadRecognisedAccountsFromStorage } from '../constants/recognisedAccountsStorage';
import { AccountBalanceCSVService } from '../services/AccountBalanceCSVService';
import {
  AB_MAPPING_PREFER_ACTIVE_KEY,
  readMappingPreferActive,
  writeMappingPreferActive,
} from '../constants/mappingWizardPreferActiveStorage';
import { format, startOfDay } from 'date-fns';

function dateKeyForExistingRow(d: Date): string {
  return format(startOfDay(d), 'yyyy-MM-dd');
}

export function useAccountBalanceImportPrepWizard(options: {
  recognisedAccountsReloadKey?: string;
  /** Dates déjà présentes dans src_account_balance.csv (clé yyyy-MM-dd). */
  existingBalanceDateKeys: Set<string>;
  onAfterSuccessfulAppend?: (info?: { count: number }) => void;
  folderReloadToken?: number;
  /** Premier usage / focus import : activer le mapping dès qu’il passe à true. */
  preferMappingActive?: boolean;
}) {
  const { t, i18n } = useTranslation();
  const {
    recognisedAccountsReloadKey = '',
    existingBalanceDateKeys,
    onAfterSuccessfulAppend,
    folderReloadToken = 0,
    preferMappingActive = false,
  } = options;

  const [model, setModel] = useState<AbImportWizardModel | null>(null);
  const [loading, setLoading] = useState(false);
  const [reloadKey, setReloadKey] = useState(0);
  const [mappingWizardActive, setMappingWizardActive] = useState(
    () => preferMappingActive || readMappingPreferActive(AB_MAPPING_PREFER_ACTIVE_KEY)
  );
  const mappingPreferAppliedRef = useRef(preferMappingActive);

  useEffect(() => {
    if (preferMappingActive && !mappingPreferAppliedRef.current) {
      mappingPreferAppliedRef.current = true;
      setMappingWizardActive(true);
    }
  }, [preferMappingActive]);
  const [rawCellOverrides, setRawCellOverrides] = useState<Record<string, Record<string, string>>>({});
  const [mappedCellOverrides, setMappedCellOverrides] = useState<Record<string, Record<string, string>>>({});
  const [importRowSkip, setImportRowSkip] = useState<Set<string>>(() => new Set());
  const [importLinesLoading, setImportLinesLoading] = useState(false);
  const [importWizardMessage, setImportWizardMessage] = useState<string | null>(null);
  const [diskImportFirstLineAsData, setDiskImportFirstLineAsData] = useState(false);
  /** Après import réussi : retirer les lignes importées des CSV du dossier Import (soldes). */
  const [removeImportedFromImportFolder, setRemoveImportedFromImportFolder] = useState(false);
  /** Cible d’en-tête par colonne : absent = auto (inférence libellé + alias), '' = ignorer, sinon DATE ou nom de compte. */
  const [abColumnTargetUser, setAbColumnTargetUser] = useState<Record<string, string>>({});

  const recognised = useMemo(() => loadRecognisedAccountsFromStorage(), [recognisedAccountsReloadKey]);

  const loadWizard = useCallback(async () => {
    const api = (
      window as unknown as {
        electronAPI?: {
          readDirectory: (p: string) => Promise<{ success: boolean; data?: string[]; error?: string }>;
          readFile: (p: string) => Promise<{ success: boolean; data?: string; error?: string }>;
        };
      }
    ).electronAPI;
    if (!api?.readDirectory || !api?.readFile) {
      setModel(null);
      setAbColumnTargetUser({});
      return;
    }
    setLoading(true);
    try {
      const parseOpts: AbImportWizardParseOptions | undefined = diskImportFirstLineAsData
        ? { firstLineAsData: true }
        : undefined;
      const accounts = loadRecognisedAccountsFromStorage();
      const m = await loadAccountBalanceImportWizardModel(api, parseOpts, accounts);
      setModel(m);
      if (m) {
        setRawCellOverrides({});
        setMappedCellOverrides({});
        setImportRowSkip(new Set());
        setAbColumnTargetUser({});
        if (readMappingPreferActive(AB_MAPPING_PREFER_ACTIVE_KEY) || preferMappingActive) {
          setMappingWizardActive(true);
        }
      } else {
        setAbColumnTargetUser({});
      }
    } finally {
      setLoading(false);
    }
  }, [diskImportFirstLineAsData, preferMappingActive]);

  useEffect(() => {
    void loadWizard();
  }, [loadWizard, reloadKey, folderReloadToken, recognisedAccountsReloadKey]);

  const activeAccounts: AccountBalanceActiveAccount[] = useMemo(
    () =>
      recognised
        .map((a) => ({ name: a.name.trim(), currency: a.currency }))
        .filter((a) => a.name),
    [recognised]
  );

  const outputHeaderKeys = useMemo(() => {
    const ordered = orderedAccountEntries(recognised);
    return ['DATE', ...ordered.map((e) => e.name)] as string[];
  }, [recognised]);

  /** Cible Auto inférée (libellé + alias données reconnues) par colonne source. */
  const abColumnTargetInferred = useMemo(() => {
    const map: Record<string, string> = {};
    if (!model?.columns.length) return map;
    for (const col of model.columns) {
      map[col.key] = inferAccountBalanceColumnTarget(col.label, recognised);
    }
    return map;
  }, [model, recognised]);

  const mappedPreviewByRowId = useMemo(() => {
    const map = new Map<
      string,
      { display: Record<string, string>; balanceRow: ReturnType<typeof balanceRowFromImportRecord> }
    >();
    if (!model?.rows.length) return map;
    for (const row of model.rows) {
      const rec = buildImportRecordFromRawRow(
        row,
        model.columns,
        rawCellOverrides,
        abColumnTargetUser,
        recognised
      );
      const br = balanceRowFromImportRecord(rec, recognised);
      const base = br ? formatBalanceRowForWizardDisplay(br, recognised) : {};
      const ov = mappedCellOverrides[row.id] ?? {};
      const display: Record<string, string> = {};
      for (const k of outputHeaderKeys) {
        const baseVal = base[k] ?? '';
        display[k] = ov[k] !== undefined ? ov[k]! : baseVal;
      }
      map.set(row.id, { display, balanceRow: br });
    }
    return map;
  }, [model, rawCellOverrides, mappedCellOverrides, recognised, outputHeaderKeys, abColumnTargetUser]);

  const anomalyResultMapped = useMemo(() => {
    if (!mappingWizardActive || !model?.rows.length) {
      return {
        fileLevelReasons: [] as AnomalyReason[],
        rowReasonsByRowId: new Map<string, AnomalyReason[]>(),
      };
    }
    const stringRows: Record<string, string>[] = [];
    const rowIdAtIndex: string[] = [];
    for (const row of model.rows) {
      const prev = mappedPreviewByRowId.get(row.id);
      const display = prev?.display ?? {};
      const rec: Record<string, string> = {};
      for (const k of outputHeaderKeys) {
        rec[k] = display[k] ?? '';
      }
      stringRows.push(rec);
      rowIdAtIndex.push(row.id);
    }
    const { fileLevelReasons, rowAnomalies } = detectAccountBalanceAnomalies(
      outputHeaderKeys,
      stringRows,
      activeAccounts
    );
    const rowReasonsByRowId = new Map<string, AnomalyReason[]>();
    for (const a of rowAnomalies) {
      const id = rowIdAtIndex[a.rowIndex - 1];
      if (id) rowReasonsByRowId.set(id, [...a.reasons]);
    }
    return { fileLevelReasons, rowReasonsByRowId };
  }, [mappingWizardActive, model, mappedPreviewByRowId, outputHeaderKeys, activeAccounts]);

  const rowStatusByRowId = useMemo(() => {
    const map = new Map<string, { messages: string[]; showDanger: boolean; isDuplicate: boolean }>();
    if (!model?.rows.length) return map;

    if (!mappingWizardActive) {
      for (const row of model.rows) {
        const rec = buildImportRecordFromRawRow(
          row,
          model.columns,
          rawCellOverrides,
          abColumnTargetUser,
          recognised
        );
        const msgs = rawRowQuickWarnings(rec, recognised).map((m) => {
          if (m === 'Date manquante ou colonne date non détectée.') return t('accountBalance.importPrep.warnMissingDate');
          if (m === 'Date invalide ou illisible.') return t('accountBalance.importPrep.warnInvalidDate');
          if (m === 'Aucun solde de compte reconnu sur cette ligne.') return t('accountBalance.importPrep.warnNoBalance');
          return m;
        });
        map.set(row.id, { messages: msgs, showDanger: msgs.length > 0, isDuplicate: false });
      }
      return map;
    }

    const { rowReasonsByRowId } = anomalyResultMapped;
    const dupMsg = t('accountBalance.importPrep.dupDate');
    for (const row of model.rows) {
      const structured = rowReasonsByRowId.get(row.id) ?? [];
      const aside: string[] = structured.length ? [formatAnomalyReasons(structured, t)] : [];
      const prev = mappedPreviewByRowId.get(row.id);
      const br = prev ? balanceRowFromMappedDisplayRecord(prev.display, recognised) : null;
      let isDuplicate = false;
      if (br) {
        const k = dateKeyForExistingRow(br.date);
        if (existingBalanceDateKeys.has(k)) {
          aside.push(dupMsg);
          isDuplicate = true;
        }
      } else {
        aside.push(t('accountBalance.importPrep.incompleteRow'));
      }
      map.set(row.id, { messages: aside, showDanger: aside.length > 0, isDuplicate });
    }
    return map;
  }, [
    model,
    mappingWizardActive,
    rawCellOverrides,
    anomalyResultMapped,
    mappedPreviewByRowId,
    mappedCellOverrides,
    recognised,
    existingBalanceDateKeys,
    abColumnTargetUser,
    t,
    i18n.language,
  ]);

  /** Alertes hors simple doublon de date. */
  const anomalousRowIds = useMemo(() => {
    if (!mappingWizardActive || !model?.rows.length) return [] as string[];
    const ids: string[] = [];
    for (const row of model.rows) {
      const st = rowStatusByRowId.get(row.id);
      if (!st?.showDanger) continue;
      if (st.isDuplicate && st.messages.length === 1) continue;
      ids.push(row.id);
    }
    return ids;
  }, [mappingWizardActive, model?.rows, rowStatusByRowId]);

  const duplicateRowIds = useMemo(() => {
    if (!mappingWizardActive || !model?.rows.length) return [] as string[];
    const ids: string[] = [];
    for (const row of model.rows) {
      if (rowStatusByRowId.get(row.id)?.isDuplicate) ids.push(row.id);
    }
    return ids;
  }, [mappingWizardActive, model?.rows, rowStatusByRowId]);

  const importPreviewImportableRows = useMemo(() => {
    if (!mappingWizardActive || !model?.rows.length) return [] as AbImportWizardRawRow[];
    const list: AbImportWizardRawRow[] = [];
    for (const row of model.rows) {
      if (importRowSkip.has(row.id)) continue;
      const prev = mappedPreviewByRowId.get(row.id);
      const br = prev ? balanceRowFromMappedDisplayRecord(prev.display, recognised) : null;
      if (!br) continue;
      if (existingBalanceDateKeys.has(dateKeyForExistingRow(br.date))) continue;
      list.push(row);
    }
    return list;
  }, [
    mappingWizardActive,
    model,
    importRowSkip,
    mappedPreviewByRowId,
    recognised,
    existingBalanceDateKeys,
  ]);

  const updateRawCell = useCallback(
    (rowId: string, colKey: string, value: string) => {
      const row = model?.rows.find((r) => r.id === rowId);
      const col = model?.columns.find((c) => c.key === colKey);
      if (!row || !col || col.fileName !== row.sourceFile) return;
      const original = row.values[col.colIndex] ?? '';
      setRawCellOverrides((prev) => {
        const nextRow = { ...(prev[rowId] ?? {}) };
        if (value === original) delete nextRow[colKey];
        else nextRow[colKey] = value;
        const next = { ...prev };
        if (Object.keys(nextRow).length === 0) delete next[rowId];
        else next[rowId] = nextRow;
        return next;
      });
    },
    [model]
  );

  const updateMappedCell = useCallback((rowId: string, headerKey: string, value: string) => {
    setMappedCellOverrides((prev) => ({
      ...prev,
      [rowId]: { ...(prev[rowId] ?? {}), [headerKey]: value },
    }));
  }, []);

  const toggleImportPrepSkipAll = useCallback(() => {
    setImportRowSkip((prev) => {
      const ids = model?.rows.map((r) => r.id) ?? [];
      if (ids.length === 0) return prev;
      const all = ids.every((id) => prev.has(id));
      const next = new Set(prev);
      if (all) for (const id of ids) next.delete(id);
      else for (const id of ids) next.add(id);
      return next;
    });
  }, [model?.rows]);

  const toggleSkipAllAnomalous = useCallback(() => {
    setImportRowSkip((prev) => {
      if (anomalousRowIds.length === 0) return prev;
      const all = anomalousRowIds.every((id) => prev.has(id));
      const next = new Set(prev);
      if (all) {
        for (const id of anomalousRowIds) next.delete(id);
      } else {
        for (const id of anomalousRowIds) next.add(id);
      }
      return next;
    });
  }, [anomalousRowIds]);

  const toggleSkipAllDuplicates = useCallback(() => {
    setImportRowSkip((prev) => {
      if (duplicateRowIds.length === 0) return prev;
      const all = duplicateRowIds.every((id) => prev.has(id));
      const next = new Set(prev);
      if (all) {
        for (const id of duplicateRowIds) next.delete(id);
      } else {
        for (const id of duplicateRowIds) next.add(id);
      }
      return next;
    });
  }, [duplicateRowIds]);

  const importPrepIgnSkipHeader = useMemo(() => {
    const ids = model?.rows.map((r) => r.id) ?? [];
    const total = ids.length;
    if (total === 0) {
      return { allSkipped: false, someSkipped: false, total: 0, skipped: 0, active: 0 };
    }
    let skipped = 0;
    for (const id of ids) {
      if (importRowSkip.has(id)) skipped += 1;
    }
    return {
      allSkipped: skipped === total,
      someSkipped: skipped > 0,
      total,
      skipped,
      active: total - skipped,
    };
  }, [model?.rows, importRowSkip]);

  const importPrepAnomalySkipHeader = useMemo(() => {
    const count = anomalousRowIds.length;
    if (count === 0) return { allSkipped: false, someSkipped: false, count: 0 };
    let skipped = 0;
    for (const id of anomalousRowIds) {
      if (importRowSkip.has(id)) skipped += 1;
    }
    return {
      allSkipped: skipped === count,
      someSkipped: skipped > 0,
      count,
    };
  }, [anomalousRowIds, importRowSkip]);

  const importPrepDuplicateSkipHeader = useMemo(() => {
    const count = duplicateRowIds.length;
    if (count === 0) return { allSkipped: false, someSkipped: false, count: 0 };
    let skipped = 0;
    for (const id of duplicateRowIds) {
      if (importRowSkip.has(id)) skipped += 1;
    }
    return {
      allSkipped: skipped === count,
      someSkipped: skipped > 0,
      count,
    };
  }, [duplicateRowIds, importRowSkip]);

  const handleImportLinesToSource = useCallback(async () => {
    if (!mappingWizardActive) {
      setImportWizardMessage(t('accountBalance.importPrep.enableMappingFirst'));
      return;
    }
    if (importPreviewImportableRows.length === 0) {
      setImportWizardMessage(t('accountBalance.importPrep.noImportable'));
      return;
    }
    const existing = await AccountBalanceCSVService.loadAllBalanceRows();
    if (!existing) {
      setImportWizardMessage(t('accountBalance.importPrep.cannotReadSource'));
      return;
    }
    const byTime = new Map<number, (typeof existing)[0]>();
    for (const r of existing) {
      byTime.set(r.date.getTime(), r);
    }
    let added = 0;
    const importedDiskRows: { id: string; sourceFile: string }[] = [];
    for (const row of importPreviewImportableRows) {
      const prev = mappedPreviewByRowId.get(row.id);
      const br = prev ? balanceRowFromMappedDisplayRecord(prev.display, recognised) : null;
      if (!br) continue;
      const time = br.date.getTime();
      if (byTime.has(time)) continue;
      byTime.set(time, br);
      added++;
      importedDiskRows.push({ id: row.id, sourceFile: row.sourceFile });
    }
    if (added === 0) {
      setImportWizardMessage(t('accountBalance.importPrep.noNewRows'));
      return;
    }
    const merged = [...byTime.values()].sort((a, b) => a.date.getTime() - b.date.getTime());
    setImportLinesLoading(true);
    setImportWizardMessage(null);
    try {
      const result = await AccountBalanceCSVService.saveBalanceRowsToProcessed(merged, recognised);
      if (result.success) {
        let diskMsg = '';
        if (removeImportedFromImportFolder && importedDiskRows.length > 0) {
          const fileApi = (window as unknown as {
            electronAPI?: {
              readFile: (p: string) => Promise<{ success: boolean; data?: string; error?: string }>;
              writeFile: (p: string, c: string) => Promise<{ success: boolean; error?: string }>;
              deleteFile: (p: string) => Promise<{ success: boolean; error?: string }>;
            };
          }).electronAPI;
          if (fileApi?.readFile && fileApi?.writeFile && fileApi?.deleteFile) {
            const diskResult = await removeImportedRowsFromImportFolder({
              rows: importedDiskRows,
              importFilePath: accountBalanceImportFile,
              api: fileApi,
            });
            if (!diskResult.success) {
              setImportWizardMessage(
                t('accountBalance.importPrep.appendedWithDiskFail', {
                  count: added,
                  error: diskResult.error ?? t('accountBalance.importPrep.unknownError'),
                })
              );
              onAfterSuccessfulAppend?.({ count: added });
              setReloadKey((k) => k + 1);
              return;
            }
            if (diskResult.removedLineCount > 0) {
              const parts: string[] = [];
              if (diskResult.updatedFiles.length) {
                parts.push(t('accountBalance.importPrep.filesUpdated', { count: diskResult.updatedFiles.length }));
              }
              if (diskResult.deletedFiles.length) {
                parts.push(t('accountBalance.importPrep.filesDeleted', { count: diskResult.deletedFiles.length }));
              }
              diskMsg = t('accountBalance.importPrep.diskRemoved', {
                count: diskResult.removedLineCount,
                detail: parts.length ? ` (${parts.join(', ')})` : '',
              });
            }
          }
        }
        onAfterSuccessfulAppend?.({ count: added });
        setReloadKey((k) => k + 1);
        setImportWizardMessage(
          t('accountBalance.importPrep.appended', { count: added, disk: diskMsg })
        );
      } else {
        setImportWizardMessage(result.error ?? t('accountBalance.importPrep.saveFailed'));
      }
    } finally {
      setImportLinesLoading(false);
    }
  }, [
    mappingWizardActive,
    importPreviewImportableRows,
    mappedPreviewByRowId,
    recognised,
    onAfterSuccessfulAppend,
    removeImportedFromImportFolder,
    t,
  ]);

  const setMappingWizardActiveWrapped = useCallback((v: SetStateAction<boolean>) => {
    setMappingWizardActive((prev) => {
      const next = typeof v === 'function' ? (v as (b: boolean) => boolean)(prev) : v;
      if (next !== prev) {
        setMappedCellOverrides({});
        writeMappingPreferActive(AB_MAPPING_PREFER_ACTIVE_KEY, next);
      }
      return next;
    });
  }, []);

  const updateAbColumnTargetUser = useCallback((colKey: string, value: string) => {
    setAbColumnTargetUser((prev) => {
      const next = { ...prev };
      if (value === '__AUTO__') {
        delete next[colKey];
      } else {
        next[colKey] = value;
      }
      return Object.keys(next).length === 0 ? {} : next;
    });
  }, []);

  const applyAccountBalanceWizardClipboardPaste = useCallback(
    (raw: string, parseOptions?: AbImportWizardParseOptions) => {
      const accounts = loadRecognisedAccountsFromStorage();
      const pasted = buildAbImportWizardModelFromClipboardText(raw, parseOptions, accounts);
      if (!pasted?.rows.length) {
        setImportWizardMessage(t('accountBalance.importPrep.pasteEmpty'));
        return;
      }
      setModel((prev) => (prev ? mergeAbImportWizardModels(prev, pasted) : pasted));
      if (readMappingPreferActive(AB_MAPPING_PREFER_ACTIVE_KEY)) {
        setMappingWizardActive(true);
      }
      const src = pasted.rows[0]?.sourceFile ?? t('accountBalance.importPrep.clipboardSource');
      setImportWizardMessage(
        t('accountBalance.importPrep.pasteAdded', { count: pasted.rows.length, source: src })
      );
    },
    [t]
  );

  return {
    abImportWizardModel: model,
    abImportWizardLoading: loading,
    applyAccountBalanceWizardClipboardPaste,
    diskImportFirstLineAsData,
    setDiskImportFirstLineAsData,
    abColumnTargetUser,
    abColumnTargetInferred,
    updateAbColumnTargetUser,
    mappingWizardActive,
    setMappingWizardActive: setMappingWizardActiveWrapped,
    removeImportedFromImportFolder,
    setRemoveImportedFromImportFolder,
    rawCellOverrides,
    mappedCellOverrides,
    importRowSkip,
    setImportRowSkip,
    importLinesLoading,
    importWizardMessage,
    setImportWizardMessage,
    outputHeaderKeys,
    mappedPreviewByRowId,
    rowStatusByRowId,
    fileLevelAnomalyReasons: anomalyResultMapped.fileLevelReasons,
    updateRawCell,
    updateMappedCell,
    importPreviewImportableRows,
    importPrepIgnSkipHeader,
    importPrepAnomalySkipHeader,
    importPrepDuplicateSkipHeader,
    toggleImportPrepSkipAll,
    toggleSkipAllAnomalous,
    toggleSkipAllDuplicates,
    handleImportLinesToSource,
    recognised,
  };
}
