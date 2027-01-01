import React, { useCallback, useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { writeSupportModuleEnabledToStorage } from '../../constants/supportModuleStorage';
import {
  readSupportBridgeEnabledFromStorage,
  writeSupportBridgeEnabledToStorage,
  SUPPORT_BRIDGE_CHANGED_EVENT,
} from '../../constants/supportBridgeStorage';
import { useSupportModuleEnabled } from '../../hooks/useSupportModuleEnabled';
import SupportBridgePreviewModal from './SupportBridgePreviewModal';

const SupportModuleSettingsSection: React.FC = () => {
  const { t } = useTranslation();
  const moduleEnabled = useSupportModuleEnabled();
  const [bridgeEnabled, setBridgeEnabled] = useState(() => readSupportBridgeEnabledFromStorage());
  const [previewOpen, setPreviewOpen] = useState(false);

  useEffect(() => {
    const sync = () => setBridgeEnabled(readSupportBridgeEnabledFromStorage());
    window.addEventListener(SUPPORT_BRIDGE_CHANGED_EVENT, sync);
    return () => window.removeEventListener(SUPPORT_BRIDGE_CHANGED_EVENT, sync);
  }, []);

  const handleModuleToggle = useCallback((next: boolean) => {
    writeSupportModuleEnabledToStorage(next);
  }, []);

  const handleBridgeToggle = useCallback((next: boolean) => {
    setBridgeEnabled(next);
    writeSupportBridgeEnabledToStorage(next);
  }, []);

  return (
    <div
      className="w-full bg-white rounded-lg shadow border border-gray-200 p-5"
      data-tour="settings-support-module"
    >
      <h2 className="text-lg font-semibold text-gray-800 mb-1">
        {t('profileSettings.supportModule.title')}
      </h2>
      <p className="text-sm text-gray-600 mb-4 max-w-3xl">
        {t('profileSettings.supportModule.description')}
      </p>

      <label className="flex items-start gap-3 cursor-pointer select-none max-w-3xl">
        <input
          type="checkbox"
          className="mt-1 h-4 w-4 rounded border-gray-300 text-sky-700 focus:ring-sky-600"
          checked={moduleEnabled}
          onChange={(e) => handleModuleToggle(e.target.checked)}
        />
        <span className="min-w-0">
          <span className="block text-sm font-medium text-gray-900">
            {t('profileSettings.supportModule.toggleLabel')}
          </span>
          <span className="block text-xs text-gray-500 mt-0.5">
            {t('profileSettings.supportModule.toggleHint')}
          </span>
        </span>
      </label>

      <p className="mt-2 text-xs text-gray-500">
        {moduleEnabled
          ? t('profileSettings.supportModule.statusOn')
          : t('profileSettings.supportModule.statusOff')}
      </p>

      {moduleEnabled ? (
        <div className="mt-5 pt-5 border-t border-gray-200">
          <h3 className="text-sm font-semibold text-gray-800 mb-1">
            {t('profileSettings.supportModule.bridge.title')}
          </h3>
          <p className="text-sm text-gray-600 mb-3 max-w-3xl">
            {t('profileSettings.supportModule.bridge.description')}
          </p>

          <label className="flex items-start gap-3 cursor-pointer select-none max-w-3xl">
            <input
              type="checkbox"
              className="mt-1 h-4 w-4 rounded border-gray-300 text-sky-700 focus:ring-sky-600"
              checked={bridgeEnabled}
              onChange={(e) => handleBridgeToggle(e.target.checked)}
            />
            <span className="min-w-0">
              <span className="block text-sm font-medium text-gray-900">
                {t('profileSettings.supportModule.bridge.toggleLabel')}
              </span>
              <span className="block text-xs text-gray-500 mt-0.5">
                {t('profileSettings.supportModule.bridge.toggleHint')}
              </span>
            </span>
          </label>

          <div className="mt-3 flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => setPreviewOpen(true)}
              className="rounded border border-sky-700 bg-sky-700 px-3 py-1.5 text-sm font-medium text-white hover:bg-sky-800"
            >
              {t('profileSettings.supportModule.bridge.previewCta')}
            </button>
            <span className="text-xs text-gray-500">
              {bridgeEnabled
                ? t('profileSettings.supportModule.bridge.statusOn')
                : t('profileSettings.supportModule.bridge.statusOff')}
            </span>
          </div>

          <SupportBridgePreviewModal open={previewOpen} onClose={() => setPreviewOpen(false)} />
        </div>
      ) : null}
    </div>
  );
};

export default SupportModuleSettingsSection;
