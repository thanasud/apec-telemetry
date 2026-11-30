import type {
  InlineBannerMode,
  LanguageCode,
  QuotaDisplayMode,
  TelemetrySettings,
} from '../types';
import { tr } from '../i18n';

interface SettingsDrawerProps {
  lang: LanguageCode;
  settings: TelemetrySettings;
  onUpdate: (patch: Partial<TelemetrySettings>) => void;
  onReset: () => void;
  onClose: () => void;
}

export function SettingsDrawer({
  lang,
  settings,
  onUpdate,
  onReset,
  onClose,
}: SettingsDrawerProps) {
  return (
    <section className="settings-panel" aria-label={tr(lang, 'settingsTitle')}>
      <div className="section-head" style={{ marginBottom: 2 }}>
        <h2 className="cap">{tr(lang, 'settingsTitle')}</h2>
      </div>

      <div className="field-group">
        <label htmlFor="apec-setting-banner">{tr(lang, 'inlineBannerLabel')}</label>
        {/* shortcut: locked off because Antigravity 1.5.18 drops user_markdown banners; re-enable after a host upgrade fixes it */}
        <select
          id="apec-setting-banner"
          value={settings.inlineBannerMode}
          disabled
          aria-describedby="apec-setting-banner-hint"
          onChange={(e) => onUpdate({ inlineBannerMode: e.target.value as InlineBannerMode })}
        >
          <option value="phase">{tr(lang, 'bannerPhase')}</option>
          <option value="every_step">{tr(lang, 'bannerEvery')}</option>
          <option value="off">{tr(lang, 'bannerOff')}</option>
        </select>
        <p id="apec-setting-banner-hint" className="field-hint">{tr(lang, 'bannerUnavailable')}</p>
      </div>

      <div className="field-group">
        <label htmlFor="apec-setting-quota">{tr(lang, 'quotaModeLabel')}</label>
        <select
          id="apec-setting-quota"
          value={settings.quotaDisplayMode}
          onChange={(e) => onUpdate({ quotaDisplayMode: e.target.value as QuotaDisplayMode })}
        >
          <option value="remaining">{tr(lang, 'quotaRemaining')}</option>
          <option value="used">{tr(lang, 'quotaUsed')}</option>
        </select>
      </div>

      <div className="field-group">
        <label htmlFor="apec-setting-warn">{tr(lang, 'warnThreshold')}</label>
        <div style={{ display: 'flex', gap: 8 }}>
          <input
            id="apec-setting-warn"
            className="num"
            type="number"
            min={30}
            max={90}
            value={settings.compactWarnPct}
            onChange={(e) => {
              const v = Number(e.target.value);
              if (Number.isFinite(v)) onUpdate({ compactWarnPct: v });
            }}
          />
          <input
            id="apec-setting-danger"
            aria-label="Danger threshold %"
            className="num"
            type="number"
            min={50}
            max={99}
            value={settings.compactDangerPct}
            onChange={(e) => {
              const v = Number(e.target.value);
              if (Number.isFinite(v)) onUpdate({ compactDangerPct: v });
            }}
          />
        </div>
      </div>

      <div className="field-group">
        <label htmlFor="apec-setting-lang">{tr(lang, 'languageLabel')}</label>
        <select
          id="apec-setting-lang"
          value={settings.language}
          onChange={(e) => onUpdate({ language: e.target.value as LanguageCode })}
        >
          <option value="th">ไทย (TH)</option>
          <option value="en">English (EN)</option>
        </select>
      </div>

      <div className="field-group">
        <label htmlFor="apec-setting-updates" className="field-check">
          <input
            id="apec-setting-updates"
            type="checkbox"
            checked={settings.checkForUpdates}
            aria-describedby="apec-setting-updates-hint"
            onChange={(e) => onUpdate({ checkForUpdates: e.target.checked })}
          />
          <span>{tr(lang, 'checkForUpdatesLabel')}</span>
        </label>
        <p id="apec-setting-updates-hint" className="field-hint">
          {tr(lang, 'checkForUpdatesHint')}
        </p>
      </div>

      <div className="settings-actions">
        <button type="button" className="btn" onClick={onReset}>
          {tr(lang, 'resetSettings')}
        </button>
        <button type="button" className="btn" onClick={onClose}>
          {tr(lang, 'close')}
        </button>
      </div>
    </section>
  );
}
