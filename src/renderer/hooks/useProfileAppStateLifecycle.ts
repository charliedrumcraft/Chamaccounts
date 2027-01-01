import { useEffect, useState } from 'react';
import {
  PERSIST_PENDING_APP_STATE_EVENT,
  syncAppStateOnProfileEnter,
  syncAppStateOnProfileLeave,
} from '../services/profileAppStateSync';
import { hydrateProjectsFromProfileFile } from '../constants/projectsStorage';
import { hydrateSoutienProjectSubtotalsFromProfileFile } from '../constants/soutienProjectSubtotalGroupsStorage';
import { hydrateSoutienTitleCombineFromProfileFile } from '../constants/soutienTitleCombineGroupsStorage';
import { hydrateExchangeRatesFromProfileFile } from '../services/exchangeRatesProfileService';
import { hydrateDisplayCurrenciesFromProfileFile } from '../services/displayCurrenciesProfileService';
import { hydrateAnnualBudgetFromProfileFile } from '../services/annualBudgetStorage';
import { hydrateRecognisedDataFromProfileFile } from '../services/recognisedDataProfileService';

function dispatchPersistPendingAppState(): void {
  try {
    window.dispatchEvent(new Event(PERSIST_PENDING_APP_STATE_EVENT));
  } catch {
    /* ignore */
  }
}

/**
 * Au démarrage (profil configuré) : charge AppState depuis le dataRoot si la partition est vide.
 * À la fermeture de fenêtre / quitter : flush des brouillons puis export CSV du profil actif.
 * @returns true quand l’import initial est terminé (ou inutile) — ne pas monter l’UI métier avant.
 */
export function useProfileAppStateLifecycle(enabled: boolean): boolean {
  const [ready, setReady] = useState(!enabled);

  useEffect(() => {
    if (!enabled) {
      setReady(true);
      return;
    }

    let cancelled = false;
    setReady(false);
    const api = window.electronAPI;

    void (async () => {
      if (api?.getDataRoot) {
        const root = await api.getDataRoot();
        if (root.success) {
          const r = await syncAppStateOnProfileEnter();
          if (!r.ok) {
            console.warn('[AppState] import au démarrage:', r.error);
          } else if (r.restoredKeys && r.restoredKeys.length > 0) {
            console.info('[AppState] listes reconnues restaurées depuis CSV:', r.restoredKeys.join(', '));
          }
          const projectsHydrated = await hydrateProjectsFromProfileFile();
          if (projectsHydrated) {
            console.info('[AppState] projets fusionnés depuis AppState/projects.json');
          }
          const subtotalsHydrated = await hydrateSoutienProjectSubtotalsFromProfileFile();
          if (subtotalsHydrated) {
            console.info(
              '[AppState] sous-totaux projets fusionnés depuis AppState/soutien_project_subtotals.json'
            );
          }
          const titleCombineHydrated = await hydrateSoutienTitleCombineFromProfileFile();
          if (titleCombineHydrated) {
            console.info(
              '[AppState] regroupements titres fusionnés depuis AppState/soutien_title_combine.json'
            );
          }
          const ratesHydrated = await hydrateExchangeRatesFromProfileFile();
          if (ratesHydrated) {
            console.info('[AppState] taux de change fusionnés depuis AppState/exchange_rates.json');
          }
          const displayCurrenciesHydrated = await hydrateDisplayCurrenciesFromProfileFile();
          if (displayCurrenciesHydrated) {
            console.info(
              '[AppState] devises d’affichage fusionnées depuis AppState/display_currencies.json'
            );
          }
          const budgetHydrated = await hydrateAnnualBudgetFromProfileFile();
          if (budgetHydrated) {
            console.info('[AppState] budget annuel fusionné depuis AppState/annual_budget.json');
          }
          const recognisedHydrated = await hydrateRecognisedDataFromProfileFile();
          if (recognisedHydrated) {
            console.info('[AppState] listes reconnues fusionnées depuis AppState/recognised_data.json');
          }
        }
      }
      if (!cancelled) setReady(true);
    })();

    const unsubFlush = api?.onFlushAppStateBeforeQuit?.(() => {
      dispatchPersistPendingAppState();
      void syncAppStateOnProfileLeave().finally(() => {
        void api.notifyAppStateFlushComplete?.();
      });
    });

    return () => {
      cancelled = true;
      unsubFlush?.();
    };
  }, [enabled]);

  return ready;
}
