/**
 * Regroupements de libellés TITLE pour le tableau « totaux par titre » (page Soutien).
 * Source de vérité profil : AppState/soutien_title_combine.json
 */

export type SoutienTitleCombineGroup = {
  id: string;
  /** Nom affiché pour la ligne combinée dans le tableau. */
  label: string;
  /** Libellés TITLE exacts (comme dans les données) à additionner. */
  titles: string[];
};

export type SoutienTitleCombinePersisted = {
  /** Si false, le tableau affiche chaque titre séparément (agrégation brute). */
  applyCombine: boolean;
  groups: SoutienTitleCombineGroup[];
  /** Panneau d’édition des regroupements : développé (true) ou replié pour gagner de la place. */
  regroupementPanelExpanded: boolean;
};

export type SoutienTitleCombineFilePayload = {
  version: 1;
  applyCombine: boolean;
  groups: SoutienTitleCombineGroup[];
  regroupementPanelExpanded: boolean;
};

/** Clé localStorage (cache miroir) — aussi présente dans local_storage_snapshot.csv. */
export const SOUTIEN_TITLE_COMBINE_STORAGE_KEY = 'chamaccounts-soutien-title-combine';

export const DEFAULT_SOUTIEN_TITLE_COMBINE: SoutienTitleCombinePersisted = {
  applyCombine: true,
  groups: [],
  regroupementPanelExpanded: true,
};

function isNonEmptyString(x: unknown): x is string {
  return typeof x === 'string' && x.trim().length > 0;
}

function isTitleCombineGroup(x: unknown): x is SoutienTitleCombineGroup {
  if (typeof x !== 'object' || x === null) return false;
  const o = x as Record<string, unknown>;
  if (!isNonEmptyString(o.id)) return false;
  if (typeof o.label !== 'string') return false;
  if (!Array.isArray(o.titles)) return false;
  if (!o.titles.every((t) => typeof t === 'string')) return false;
  return true;
}

export function parseSoutienTitleCombinePersisted(raw: unknown): SoutienTitleCombinePersisted {
  if (typeof raw !== 'object' || raw === null) {
    return { ...DEFAULT_SOUTIEN_TITLE_COMBINE, groups: [] };
  }
  const obj = raw as Record<string, unknown>;
  const applyCombine = typeof obj.applyCombine === 'boolean' ? obj.applyCombine : true;
  const regroupementPanelExpanded =
    typeof obj.regroupementPanelExpanded === 'boolean' ? obj.regroupementPanelExpanded : true;
  const groups: SoutienTitleCombineGroup[] = [];
  if (Array.isArray(obj.groups)) {
    for (const g of obj.groups) {
      if (isTitleCombineGroup(g)) {
        groups.push({
          id: g.id.trim(),
          label: g.label,
          titles: [...new Set(g.titles.map((t) => t.trim()).filter((t) => t.length > 0))],
        });
      }
    }
  }
  return { applyCombine, groups, regroupementPanelExpanded };
}

export function parseSoutienTitleCombineFilePayload(raw: string): SoutienTitleCombinePersisted {
  try {
    const parsed = JSON.parse(raw) as unknown;
    return parseSoutienTitleCombinePersisted(parsed);
  } catch {
    return { ...DEFAULT_SOUTIEN_TITLE_COMBINE, groups: [] };
  }
}

export function serializeSoutienTitleCombineFile(state: SoutienTitleCombinePersisted): string {
  const cleaned = parseSoutienTitleCombinePersisted(state);
  const payload: SoutienTitleCombineFilePayload = {
    version: 1,
    applyCombine: cleaned.applyCombine,
    groups: cleaned.groups,
    regroupementPanelExpanded: cleaned.regroupementPanelExpanded,
  };
  return `${JSON.stringify(payload, null, 2)}\n`;
}

/** Retire les titres choisis dans un groupe des autres groupes (un titre → un seul groupe). */
export function rebalanceTitleCombineGroups(
  groups: SoutienTitleCombineGroup[],
  changedGroupId: string,
  nextTitlesForChanged: string[]
): SoutienTitleCombineGroup[] {
  const reserved = new Set(nextTitlesForChanged.map((t) => t.trim()).filter(Boolean));
  return groups.map((g) => {
    if (g.id === changedGroupId) {
      return { ...g, titles: [...reserved] };
    }
    return { ...g, titles: g.titles.filter((t) => !reserved.has(t.trim())) };
  });
}

/** Préfixe des entrées synthétiques « regroupement » dans le filtre colonne TITLE. */
export const TITLE_COMBINE_FILTER_PREFIX = '__soutien_combine__:';

export function titleCombineFilterKey(groupId: string): string {
  return `${TITLE_COMBINE_FILTER_PREFIX}${groupId}`;
}

export function parseTitleCombineFilterKey(raw: string): string | null {
  if (!raw.startsWith(TITLE_COMBINE_FILTER_PREFIX)) return null;
  return raw.slice(TITLE_COMBINE_FILTER_PREFIX.length);
}

/**
 * Liste du filtre TITLE : d’abord les regroupements qui matchent au moins un titre présent,
 * puis les titres non couverts par ces regroupements (les membres sont représentés par le groupe).
 */
export function buildTitleColumnFilterValues(
  rawUniqueTitles: readonly string[],
  groups: readonly SoutienTitleCombineGroup[]
): string[] {
  if (!groups.length) return [...rawUniqueTitles];
  const rawSet = new Set(rawUniqueTitles);
  const consumed = new Set<string>();
  const combineKeys: string[] = [];

  for (const g of groups) {
    const matched = g.titles.map((t) => t.trim()).filter((t) => rawSet.has(t));
    if (!matched.length) continue;
    for (const t of matched) consumed.add(t);
    combineKeys.push(titleCombineFilterKey(g.id));
  }

  const rest = rawUniqueTitles.filter((t) => !consumed.has(t));
  return [...combineKeys, ...rest];
}

/** Remplace les clés regroupement par les libellés TITLE membres (pour filtrer les lignes). */
export function expandTitleColumnFilterSelection(
  selected: ReadonlySet<string>,
  groups: readonly SoutienTitleCombineGroup[]
): Set<string> {
  const byId = new Map(groups.map((g) => [g.id, g]));
  const out = new Set<string>();
  for (const v of selected) {
    const id = parseTitleCombineFilterKey(v);
    if (id != null) {
      const g = byId.get(id);
      if (!g) continue;
      for (const t of g.titles) out.add(t.trim());
    } else {
      out.add(v);
    }
  }
  return out;
}

export function titleCombineGroupDisplayLabel(
  group: SoutienTitleCombineGroup,
  labelFor: (title: string) => string = (x) => x
): string {
  const label = (group.label ?? '').trim();
  if (label) return label;
  const parts = group.titles.map((t) => t.trim()).filter(Boolean).map(labelFor);
  return parts.length > 0 ? parts.join(' + ') : group.id;
}
