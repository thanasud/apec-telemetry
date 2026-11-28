import type { LanguageCode } from '../types';
import { tr } from '../i18n';
import { RefreshIcon, SettingsIcon } from './icons';

interface TopBarProps {
  lang: LanguageCode;
  isRunning: boolean;
  settingsOpen?: boolean;
  onOpenSettings: () => void;
  onRefresh: () => void;
  onToggleLang: () => void;
}

export function TopBar({
  lang,
  isRunning,
  settingsOpen = false,
  onOpenSettings,
  onRefresh,
  onToggleLang,
}: TopBarProps) {
  return (
    <header className="top-bar">
      <span className="top-brand">{tr(lang, 'appName')}</span>

      <div className="top-right">
        <button
          type="button"
          className="icon-btn"
          onClick={onRefresh}
          title={tr(lang, 'refresh')}
          aria-label={tr(lang, 'refresh')}
        >
          <RefreshIcon size={13} />
        </button>

        <button
          type="button"
          className="icon-btn num"
          onClick={onToggleLang}
          title={tr(lang, 'toggleLanguage')}
          aria-label={tr(lang, 'toggleLanguage')}
        >
          {lang.toUpperCase()}
        </button>

        <button
          type="button"
          className={`icon-btn ${settingsOpen ? 'is-active' : ''}`}
          onClick={onOpenSettings}
          title={tr(lang, 'settings')}
          aria-label={tr(lang, 'settings')}
          aria-expanded={settingsOpen}
        >
          <SettingsIcon size={13} />
        </button>

        <span className={`top-status ${isRunning ? 'is-live' : ''}`}>
          <span className="top-status-dot" aria-hidden="true" />
          {tr(lang, isRunning ? 'live' : 'idle')}
        </span>
      </div>
    </header>
  );
}
