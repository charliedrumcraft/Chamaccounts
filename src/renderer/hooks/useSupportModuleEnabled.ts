import { useEffect, useState } from 'react';
import {
  readSupportModuleEnabledFromStorage,
  SUPPORT_MODULE_CHANGED_EVENT,
} from '../constants/supportModuleStorage';

/** Préférence Profil : module Soutien / dons visible dans l’UI. */
export function useSupportModuleEnabled(): boolean {
  const [enabled, setEnabled] = useState(() => readSupportModuleEnabledFromStorage());

  useEffect(() => {
    const sync = () => setEnabled(readSupportModuleEnabledFromStorage());
    window.addEventListener(SUPPORT_MODULE_CHANGED_EVENT, sync);
    return () => window.removeEventListener(SUPPORT_MODULE_CHANGED_EVENT, sync);
  }, []);

  return enabled;
}
