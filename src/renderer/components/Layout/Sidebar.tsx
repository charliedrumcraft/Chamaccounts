import React, { useMemo, useState } from 'react';
import { Link, useLocation } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { GITHUB_REPO_NAME } from '@/shared/githubApp';
import { useSidebarAppInfo } from '../../hooks/useSidebarAppInfo';
import { useSupportModuleEnabled } from '../../hooks/useSupportModuleEnabled';
import { useGuidedTour } from '../../guidedTour/GuidedTourContext';
import GuidedTourMenu from '../GuidedTourMenu';
import SettingsGearIcon from '../Common/SettingsGearIcon';

export interface SidebarProps {
  collapsed: boolean;
  /** Uniquement le clic sur la flèche en tête de barre : le parent y met l’affichage et la persistance (ex. localStorage). */
  onCollapsedPreferenceToggle: () => void;
}

function ChartIcon({ className }: { className?: string }) {
  return (
    <svg className={className} fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
      <path strokeLinecap="round" strokeLinejoin="round" d="M9 19v-6a2 2 0 00-2-2H5a2 2 0 00-2 2v6a2 2 0 002 2h2a2 2 0 002-2zm0 0V9a2 2 0 012-2h2a2 2 0 012 2v10m-6 0a2 2 0 002 2h2a2 2 0 002-2m0 0V5a2 2 0 012-2h2a2 2 0 012 2v14a2 2 0 01-2 2h-2a2 2 0 01-2-2z" />
    </svg>
  );
}

function HomeIcon({ className }: { className?: string }) {
  return (
    <svg className={className} fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
      <path
        strokeLinecap="round"
        strokeLinejoin="round"
        d="M3 12l2-2m0 0l7-7 7 7M5 10v10a1 1 0 001 1h3m10-11l2 2m-2-2v10a1 1 0 01-1 1h-3m-4 0a1 1 0 01-1-1v-4a1 1 0 011-1h2a1 1 0 011 1v4a1 1 0 01-1 1h-2z"
      />
    </svg>
  );
}

function TableIcon({ className }: { className?: string }) {
  return (
    <svg className={className} fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
      <path strokeLinecap="round" strokeLinejoin="round" d="M3 10h18M3 14h18m-9-4v8m-7 0h14a2 2 0 002-2V8a2 2 0 00-2-2H5a2 2 0 00-2 2v12a2 2 0 002 2z" />
    </svg>
  );
}

function BankIcon({ className }: { className?: string }) {
  return (
    <svg className={className} fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
      <path strokeLinecap="round" strokeLinejoin="round" d="M3 21h18M3 10h18M5 6l7-4 7 4M4 10v11M20 10v11M8 14v3M12 14v3M16 14v3" />
    </svg>
  );
}

function CalendarIcon({ className }: { className?: string }) {
  return (
    <svg className={className} fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
      <path strokeLinecap="round" strokeLinejoin="round" d="M8 7V3m8 4V3m-9 8h10M5 21h14a2 2 0 002-2V7a2 2 0 00-2-2H5a2 2 0 00-2 2v12a2 2 0 002 2z" />
    </svg>
  );
}

function BudgetIcon({ className }: { className?: string }) {
  return (
    <svg className={className} fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
      <path strokeLinecap="round" strokeLinejoin="round" d="M12 8c-1.657 0-3 .895-3 2s1.343 2 3 2 3 .895 3 2-1.343 2-3 2m0-8c1.11 0 2.08.402 2.599 1M12 8V7m0 1v8m0 0v1m0-1c-1.11 0-2.08-.402-2.599-1M21 12a9 9 0 11-18 0 9 9 0 0118 0z" />
    </svg>
  );
}

function StatementIcon({ className }: { className?: string }) {
  return (
    <svg className={className} fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
      <path
        strokeLinecap="round"
        strokeLinejoin="round"
        d="M9 12h6m-6 4h6m2 5H7a2 2 0 01-2-2V5a2 2 0 012-2h5.586a1 1 0 01.707.293l5.414 5.414a1 1 0 01.293.707V19a2 2 0 01-2 2z"
      />
    </svg>
  );
}

function ProfileIcon({ className }: { className?: string }) {
  return (
    <svg className={className} fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
      <path
        strokeLinecap="round"
        strokeLinejoin="round"
        d="M16 7a4 4 0 11-8 0 4 4 0 018 0zM12 14a7 7 0 00-7 7h14a7 7 0 00-7-7z"
      />
    </svg>
  );
}

function HeartIcon({ className }: { className?: string }) {
  return (
    <svg className={className} fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
      <path
        strokeLinecap="round"
        strokeLinejoin="round"
        d="M4.318 6.318a4.5 4.5 0 000 6.364L12 20.364l7.682-7.682a4.5 4.5 0 00-6.364-6.364L12 7.636l-1.318-1.318a4.5 4.5 0 00-6.364 0z"
      />
    </svg>
  );
}

function ChevronIcon({ left }: { left: boolean }) {
  return (
    <svg
      className={`w-5 h-5 transition-transform ${left ? 'rotate-0' : 'rotate-180'}`}
      fill="none"
      viewBox="0 0 24 24"
      stroke="currentColor"
      strokeWidth={2}
    >
      <path strokeLinecap="round" strokeLinejoin="round" d="M15 19l-7-7 7-7" />
    </svg>
  );
}

function TourIcon({ className }: { className?: string }) {
  return (
    <svg className={className} fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
      <path
        strokeLinecap="round"
        strokeLinejoin="round"
        d="M9 20l-5.447-2.724A2 2 0 013 15.382V6.618a2 2 0 011.553-1.894L9 2m0 18l6-3m-6 3V2m6 15l5.447 2.724A2 2 0 0021 17.382V8.618a2 2 0 00-1.553-1.894L15 4m0 13V4m0 0L9 2"
      />
    </svg>
  );
}

function SidebarFooter({
  collapsed,
  appVersion,
  activeProfileName,
  settingsActive,
  onOpenTourMenu,
  tourActive,
  onExpand,
}: {
  collapsed: boolean;
  appVersion: string | null;
  activeProfileName: string | null;
  settingsActive: boolean;
  onOpenTourMenu: () => void;
  tourActive: boolean;
  onExpand: () => void;
}) {
  const { t } = useTranslation();
  const versionLabel = appVersion ? `v${appVersion}` : null;
  const profileLabel = activeProfileName ?? t('nav.profileNotConfigured');
  const tooltip = [profileLabel, versionLabel].filter(Boolean).join(' · ');
  const settingsLabel = t('nav.settings');

  if (collapsed) {
    return (
      <div className="shrink-0 border-t border-gray-100 py-2 flex flex-col items-center gap-1">
        <Link
          to="/settings"
          data-tour="nav-/settings"
          className={`flex h-8 w-8 items-center justify-center rounded-md transition-colors ${
            settingsActive
              ? 'bg-gray-100 text-gray-900'
              : 'text-gray-500 hover:bg-gray-100 hover:text-gray-700'
          }`}
          title={settingsLabel}
          aria-label={settingsLabel}
        >
          <SettingsGearIcon className="w-4 h-4" />
        </Link>
        <button
          type="button"
          onClick={onOpenTourMenu}
          disabled={tourActive}
          className="flex h-8 w-8 items-center justify-center rounded-md text-blue-600 hover:bg-blue-50 disabled:opacity-50"
          title={t('nav.guidedTour')}
          aria-label={t('nav.guidedTour')}
        >
          <TourIcon className="w-4 h-4" />
        </button>
        <button
          type="button"
          onClick={onExpand}
          className="flex h-8 w-8 items-center justify-center rounded-md text-gray-400 hover:bg-gray-100 hover:text-gray-600 transition-colors"
          title={tooltip ? `${tooltip} — ${t('nav.openMenu')}` : t('nav.openMenu')}
          aria-label={t('nav.openMenu')}
        >
          <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
            <path
              strokeLinecap="round"
              strokeLinejoin="round"
              d="M13 16h-1v-4h-1m1-4h.01M21 12a9 9 0 11-18 0 9 9 0 0118 0z"
            />
          </svg>
        </button>
      </div>
    );
  }

  return (
    <div className="shrink-0 border-t border-gray-100 px-3 py-3 space-y-2">
      <Link
        to="/settings"
        data-tour="nav-/settings"
        className={`w-full flex items-center gap-2 rounded-lg px-2 py-2 text-xs font-medium transition-colors ${
          settingsActive
            ? 'bg-gray-100 text-gray-900'
            : 'text-gray-600 hover:bg-gray-50 hover:text-gray-800'
        }`}
      >
        <SettingsGearIcon className="w-4 h-4 shrink-0 text-gray-500" />
        {settingsLabel}
      </Link>
      <button
        type="button"
        onClick={onOpenTourMenu}
        disabled={tourActive}
        className="w-full flex items-center justify-center gap-2 rounded-lg border border-blue-200 bg-blue-50 px-2 py-2 text-xs font-medium text-blue-800 hover:bg-blue-100 disabled:opacity-50 transition-colors"
      >
        <TourIcon className="w-4 h-4 shrink-0" />
        {t('nav.guidedTour')}
      </button>
      <div className="min-w-0">
        <p className="text-[10px] font-medium uppercase tracking-wide text-gray-400">{t('nav.activeProfile')}</p>
        <p className="text-xs font-medium text-gray-700 truncate" title={profileLabel}>
          {profileLabel}
        </p>
      </div>
      {versionLabel && (
        <p className="text-[11px] text-gray-400 tabular-nums" title={t('nav.version', { version: versionLabel })}>
          {versionLabel}
        </p>
      )}
    </div>
  );
}

const Sidebar: React.FC<SidebarProps> = ({ collapsed, onCollapsedPreferenceToggle }) => {
  const location = useLocation();
  const { t } = useTranslation();
  const { appVersion, activeProfileName } = useSidebarAppInfo();
  const { active: tourActive } = useGuidedTour();
  const supportModuleEnabled = useSupportModuleEnabled();
  const [tourMenuOpen, setTourMenuOpen] = useState(false);

  const navGroups = useMemo(() => {
    type NavItem = { to: string; label: string; icon: typeof HomeIcon; accent?: boolean };
    const accounting: NavItem[] = [
      { to: '/analyses', label: t('nav.analyses'), icon: ChartIcon },
      { to: '/monthly-accounting', label: t('nav.monthlyAccounting'), icon: CalendarIcon },
      { to: '/annual-budget', label: t('nav.annualBudget'), icon: BudgetIcon },
    ];
    if (supportModuleEnabled) {
      accounting.push({ to: '/soutien', label: t('nav.support'), icon: HeartIcon });
    }
    const groups: NavItem[][] = [
      [
        { to: '/profile', label: t('nav.profile'), icon: ProfileIcon },
        { to: '/', label: t('nav.dashboard'), icon: HomeIcon, accent: true },
      ],
      [
        { to: '/transactions', label: t('nav.transactions'), icon: TableIcon },
        { to: '/account-balance', label: t('nav.accountBalance'), icon: BankIcon },
      ],
      accounting,
      [{ to: '/financial-statement', label: t('nav.financialStatement'), icon: StatementIcon }],
    ];
    return groups;
  }, [t, supportModuleEnabled]);

  return (
    <aside
      className={`
        flex flex-col bg-white border-r border-gray-200 shadow-sm
        transition-[width] duration-200 ease-in-out shrink-0
        ${collapsed ? 'w-14' : 'w-56'}
      `}
    >
      {/* En-tête avec bouton réduire */}
      <div className={`flex items-center h-12 border-b border-gray-100 shrink-0 ${collapsed ? 'justify-center px-0' : 'justify-between px-3'}`}>
        {!collapsed && (
          <span className="text-sm font-semibold text-gray-700 truncate">{GITHUB_REPO_NAME}</span>
        )}
        <button
          type="button"
          onClick={onCollapsedPreferenceToggle}
          className="p-1.5 rounded-md text-gray-500 hover:bg-gray-100 hover:text-gray-700 transition-colors"
          title={collapsed ? t('nav.openMenu') : t('nav.collapseMenu')}
          aria-label={collapsed ? t('nav.openMenu') : t('nav.collapseMenu')}
        >
          <ChevronIcon left={collapsed} />
        </button>
      </div>

      {/* Liens de navigation */}
      <nav className="flex-1 py-2 overflow-y-auto" data-tour="sidebar-nav">
        <ul className={`space-y-0.5 ${collapsed ? 'flex flex-col items-center px-0' : 'px-2'}`}>
          {navGroups.map((group, groupIndex) => (
            <React.Fragment key={group.map((item) => item.to).join('|')}>
              {groupIndex > 0 && (
                <li
                  aria-hidden="true"
                  className={`my-1.5 ${collapsed ? 'w-6 mx-auto' : 'mx-1'}`}
                >
                  <div className="border-t border-gray-200" />
                </li>
              )}
              {group.map(({ to, label, icon: Icon, accent }) => {
                const isActive =
                  location.pathname === to || (to !== '/' && location.pathname.startsWith(to));
                const linkClass = accent
                  ? isActive
                    ? 'bg-gray-100 text-blue-800'
                    : 'text-blue-700 hover:bg-gray-50 hover:text-blue-800'
                  : isActive
                    ? 'bg-gray-100 text-gray-900'
                    : 'text-gray-600 hover:bg-gray-50 hover:text-gray-800';
                const iconClass = accent
                  ? 'text-blue-600'
                  : 'text-gray-500';
                return (
                  <li key={to} className={collapsed ? 'w-full flex justify-center' : ''}>
                    <Link
                      to={to}
                      data-tour={`nav-${to}`}
                      className={`
                        flex items-center gap-3 rounded-lg py-2 text-sm font-medium transition-colors
                        ${collapsed ? 'justify-center px-0 w-10' : 'px-3'}
                        ${linkClass}
                      `}
                      title={collapsed ? label : undefined}
                    >
                      <Icon className={`w-5 h-5 shrink-0 ${iconClass}`} />
                      {!collapsed && <span className="truncate">{label}</span>}
                    </Link>
                  </li>
                );
              })}
            </React.Fragment>
          ))}
        </ul>
      </nav>

      <SidebarFooter
        collapsed={collapsed}
        appVersion={appVersion}
        activeProfileName={activeProfileName}
        settingsActive={location.pathname === '/settings' || location.pathname.startsWith('/settings')}
        onOpenTourMenu={() => setTourMenuOpen(true)}
        tourActive={tourActive}
        onExpand={onCollapsedPreferenceToggle}
      />
      <GuidedTourMenu open={tourMenuOpen} onClose={() => setTourMenuOpen(false)} />
    </aside>
  );
};

export default Sidebar;
