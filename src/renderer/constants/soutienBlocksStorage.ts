/** État ouvert/fermé des blocs de la page Soutien (survit à la navigation et au redémarrage). */
export const SOUTIEN_BLOCKS_STORAGE_KEY = 'chamaccounts-soutien-blocks';

export type SoutienBlocksPersisted = {
  titleTotalsExpanded: boolean;
  /** Bloc « sommes par projet » (développé par défaut si absent du stockage). */
  projectTotalsExpanded?: boolean;
};

export function readSoutienBlocksFromStorage(): SoutienBlocksPersisted | null {
  try {
    const raw = localStorage.getItem(SOUTIEN_BLOCKS_STORAGE_KEY);
    if (!raw) return null;
    const p = JSON.parse(raw) as unknown;
    if (typeof p !== 'object' || p === null) return null;
    const obj = p as Record<string, unknown>;
    const titleTotalsExpanded =
      typeof obj.titleTotalsExpanded === 'boolean' ? obj.titleTotalsExpanded : true;
    const projectTotalsExpanded =
      typeof obj.projectTotalsExpanded === 'boolean' ? obj.projectTotalsExpanded : true;
    return { titleTotalsExpanded, projectTotalsExpanded };
  } catch {
    return null;
  }
}

export function writeSoutienBlocksToStorage(state: SoutienBlocksPersisted): void {
  try {
    localStorage.setItem(SOUTIEN_BLOCKS_STORAGE_KEY, JSON.stringify(state));
  } catch {}
}
