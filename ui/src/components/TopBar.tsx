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
      <span className="top-brand">
        <svg
          className={`mascot ${isRunning ? 'is-live' : ''}`}
          viewBox="0 0 128 128"
          width="20"
          height="20"
          fill="none"
          aria-hidden="true"
        >
          <path
            d="M64 18 C94 18 110 35 110 66 C110 96 93 112 64 112 C35 112 18 96 18 66 C18 35 34 18 64 18 Z"
            fill="#3FB27F"
            stroke="#15171B"
            strokeWidth="7"
          />
          <g className="mascot-eyes">
            <path
              d="M74 40 L90 34"
              stroke="#15171B"
              strokeWidth="7"
              strokeLinecap="round"
            />
            <circle cx="45" cy="54" r="7" fill="#15171B" />
            <circle cx="82" cy="52" r="8" fill="#15171B" />
          </g>
          <g className="mascot-jaw">
            <path d="M34 70 Q64 104 96 68 Z" fill="#15171B" />
          </g>
          <rect
            className="mascot-crumb"
            x="100"
            y="80"
            width="12"
            height="10"
            rx="2"
            fill="#ECE6D6"
            stroke="#15171B"
            strokeWidth="3"
          />
          <rect
            className="mascot-crumb c2"
            x="96"
            y="92"
            width="9"
            height="8"
            rx="2"
            fill="#ECE6D6"
            stroke="#15171B"
            strokeWidth="3"
          />
        </svg>
        {tr(lang, 'appName')}
      </span>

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
