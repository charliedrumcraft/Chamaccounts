/**
 * Sous-totaux par projet pour le tableau « sommes par projet » (page Soutien).
 * Source de vérité profil : AppState/soutien_project_subtotals.json
 */

export type SoutienProjectSubtotalGroup = {
  id: string;
  /** Nom affiché pour la ligne de sous-total dans le tableau. */
  label: string;
  /** Clés projet exactes (`id` ou `__sans_projet__`) à additionner. */
  projectKeys: string[];
};

export type SoutienProjectSubtotalPersisted = {
  /** Si false, le tableau n’affiche pas les lignes de sous-total. */
  applySubtotals: boolean;
  groups: SoutienProjectSubtotalGroup[];
  /** Panneau d’édition des sous-totaux : développé (true) ou replié. */
  panelExpanded: boolean;
};

export type SoutienProjectSubtotalsFilePayload = {
  version: 1;
  applySubtotals: boolean;
  groups: SoutienProjectSubtotalGroup[];
  panelExpanded: boolean;
};

/** Clé localStorage (cache miroir) — aussi présente dans local_storage_snapshot.csv. */
export const SOUTIEN_PROJECT_SUBTOTAL_STORAGE_KEY = 'chamaccounts-soutien-project-subtotals';

export const DEFAULT_SOUTIEN_PROJECT_SUBTOTAL: SoutienProjectSubtotalPersisted = {
  applySubtotals: true,
  groups: [],
  panelExpanded: true,
};

function isNonEmptyString(x: unknown): x is string {
  return typeof x === 'string' && x.trim().length > 0;
}

function isProjectSubtotalGroup(x: unknown): x is SoutienProjectSubtotalGroup {
  if (typeof x !== 'object' || x === null) return false;
  const o = x as Record<string, unknown>;
  if (!isNonEmptyString(o.id)) return false;
  if (typeof o.label !== 'string') return false;
  if (!Array.isArray(o.projectKeys)) return false;
  if (!o.projectKeys.every((t) => typeof t === 'string')) return false;
  return true;
}

export function parseSoutienProjectSubtotalPersisted(
  raw: unknown
): SoutienProjectSubtotalPersisted {
  if (typeof raw !== 'object' || raw === null) {
    return { ...DEFAULT_SOUTIEN_PROJECT_SUBTOTAL, groups: [] };
  }
  const obj = raw as Record<string, unknown>;
  const applySubtotals = typeof obj.applySubtotals === 'boolean' ? obj.applySubtotals : true;
  const panelExpanded = typeof obj.panelExpanded === 'boolean' ? obj.panelExpanded : true;
  const groups: SoutienProjectSubtotalGroup[] = [];
  if (Array.isArray(obj.groups)) {
    for (const g of obj.groups) {
      if (isProjectSubtotalGroup(g)) {
        groups.push({
          id: g.id.trim(),
          label: g.label,
          projectKeys: [...new Set(g.projectKeys.map((t) => t.trim()).filter((t) => t.length > 0))],
        });
      }
    }
  }
  return { applySubtotals, groups, panelExpanded };
}

export function parseSoutienProjectSubtotalsFilePayload(
  raw: string
): SoutienProjectSubtotalPersisted {
  try {
    const parsed = JSON.parse(raw) as unknown;
    return parseSoutienProjectSubtotalPersisted(parsed);
  } catch {
    return { ...DEFAULT_SOUTIEN_PROJECT_SUBTOTAL, groups: [] };
  }
}

export function serializeSoutienProjectSubtotalsFile(
  state: SoutienProjectSubtotalPersisted
): string {
  const cleaned = parseSoutienProjectSubtotalPersisted(state);
  const payload: SoutienProjectSubtotalsFilePayload = {
    version: 1,
    applySubtotals: cleaned.applySubtotals,
    groups: cleaned.groups,
    panelExpanded: cleaned.panelExpanded,
  };
  return `${JSON.stringify(payload, null, 2)}\n`;
}

/** Met à jour les projets d’un sous-total sans toucher aux autres (un projet peut figurer dans plusieurs sous-totaux). */
export function updateProjectSubtotalGroupKeys(
  groups: SoutienProjectSubtotalGroup[],
  changedGroupId: string,
  nextKeysForChanged: string[]
): SoutienProjectSubtotalGroup[] {
  const nextKeys = [
    ...new Set(nextKeysForChanged.map((t) => t.trim()).filter((t) => t.length > 0)),
  ];
  return groups.map((g) => (g.id === changedGroupId ? { ...g, projectKeys: nextKeys } : g));
}

/** Clé agrégats / sous-totaux pour une cellule PROJET vide. */
export const PROJECT_FILTER_NO_PROJECT_KEY = '__sans_projet__';

/** Préfixe des entrées synthétiques « sous-total » dans le filtre colonne PROJET. */
export const PROJECT_SUBTOTAL_FILTER_PREFIX = '__soutien_project_subtotal__:';

export function projectSubtotalFilterKey(groupId: string): string {
  return `${PROJECT_SUBTOTAL_FILTER_PREFIX}${groupId}`;
}

export function parseProjectSubtotalFilterKey(raw: string): string | null {
  if (!raw.startsWith(PROJECT_SUBTOTAL_FILTER_PREFIX)) return null;
  return raw.slice(PROJECT_SUBTOTAL_FILTER_PREFIX.length);
}

/** Clé sous-total (`__sans_projet__` ou id) → valeur brute de cellule PROJET. */
export function projectKeyToCellFilterValue(projectKey: string): string {
  const k = projectKey.trim();
  return k === PROJECT_FILTER_NO_PROJECT_KEY ? '' : k;
}

/** Valeur brute cellule PROJET → clé sous-total. */
export function cellFilterValueToProjectKey(raw: string): string {
  const t = (raw ?? '').trim();
  return t || PROJECT_FILTER_NO_PROJECT_KEY;
}

/**
 * Liste du filtre PROJET : d’abord les sous-totaux qui matchent au moins un projet présent,
 * puis toutes les valeurs PROJET brutes (un projet peut figurer dans plusieurs sous-totaux).
 */
export function buildProjectColumnFilterValues(
  rawUniqueProjects: readonly string[],
  groups: readonly SoutienProjectSubtotalGroup[]
): string[] {
  if (!groups.length) return [...rawUniqueProjects];
  const rawKeySet = new Set(rawUniqueProjects.map(cellFilterValueToProjectKey));
  const subtotalKeys: string[] = [];

  for (const g of groups) {
    const matched = g.projectKeys
      .map((k) => k.trim())
      .filter((k) => k.length > 0 && rawKeySet.has(k));
    if (!matched.length) continue;
    subtotalKeys.push(projectSubtotalFilterKey(g.id));
  }

  return [...subtotalKeys, ...rawUniqueProjects];
}

/** Remplace les clés sous-total par les valeurs cellule PROJET membres. */
export function expandProjectColumnFilterSelection(
  selected: ReadonlySet<string>,
  groups: readonly SoutienProjectSubtotalGroup[]
): Set<string> {
  const byId = new Map(groups.map((g) => [g.id, g]));
  const out = new Set<string>();
  for (const v of selected) {
    const id = parseProjectSubtotalFilterKey(v);
    if (id != null) {
      const g = byId.get(id);
      if (!g) continue;
      for (const k of g.projectKeys) {
        const trimmed = k.trim();
        if (!trimmed) continue;
        out.add(projectKeyToCellFilterValue(trimmed));
      }
    } else {
      out.add(v);
    }
  }
  return out;
}

export function projectSubtotalGroupDisplayLabel(
  group: SoutienProjectSubtotalGroup,
  labelFor: (projectKey: string) => string = (x) => x
): string {
  const label = (group.label ?? '').trim();
  if (label) return label;
  const parts = group.projectKeys
    .map((k) => k.trim())
    .filter(Boolean)
    .map(labelFor);
  return parts.length > 0 ? parts.join(' + ') : group.id;
}
