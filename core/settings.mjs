import { readJsonSafe, writeJsonAtomic } from './paths.mjs';
import { join } from 'node:path';

export const INLINE_BANNER_MODES = ['phase', 'every_step', 'off'];
export const QUOTA_DISPLAY_MODES = ['remaining', 'used'];
export const SUPPORTED_LANGUAGES = ['th', 'en'];

export const DEFAULT_SETTINGS = Object.freeze({
  inlineBannerMode: 'off',
  compactWarnPct: 70,
  compactDangerPct: 85,
  autoFollowActive: true,
  quotaDisplayMode: 'remaining',
  language: 'en',
  checkForUpdates: true,
});

function clampPct(val, fallback) {
  const num = Number(val);
  if (!Number.isFinite(num)) return fallback;
  return Math.max(10, Math.min(99, Math.round(num)));
}

export function normalizeSettings(input = {}) {
  const src = input && typeof input === 'object' && !Array.isArray(input) ? input : {};
  const warn = clampPct(src.compactWarnPct, DEFAULT_SETTINGS.compactWarnPct);
  const dangerRaw = clampPct(src.compactDangerPct, DEFAULT_SETTINGS.compactDangerPct);
  const danger = Math.max(warn + 5 <= 99 ? warn + 5 : warn, dangerRaw);

  return {
    inlineBannerMode: INLINE_BANNER_MODES.includes(src.inlineBannerMode)
      ? src.inlineBannerMode
      : DEFAULT_SETTINGS.inlineBannerMode,
    compactWarnPct: warn,
    compactDangerPct: danger,
    autoFollowActive:
      typeof src.autoFollowActive === 'boolean'
        ? src.autoFollowActive
        : DEFAULT_SETTINGS.autoFollowActive,
    quotaDisplayMode: QUOTA_DISPLAY_MODES.includes(src.quotaDisplayMode)
      ? src.quotaDisplayMode
      : DEFAULT_SETTINGS.quotaDisplayMode,
    language: SUPPORTED_LANGUAGES.includes(src.language)
      ? src.language
      : DEFAULT_SETTINGS.language,
    checkForUpdates:
      typeof src.checkForUpdates === 'boolean'
        ? src.checkForUpdates
        : DEFAULT_SETTINGS.checkForUpdates,
  };
}

export function loadSettings(dataDir) {
  const filePath = join(dataDir, 'settings.json');
  return normalizeSettings(readJsonSafe(filePath, {}));
}

export function saveSettings(dataDir, patch = {}) {
  const filePath = join(dataDir, 'settings.json');
  const current = loadSettings(dataDir);
  const next = normalizeSettings({ ...current, ...(patch && typeof patch === 'object' ? patch : {}) });
  writeJsonAtomic(filePath, next);
  return next;
}

export function resetSettings(dataDir) {
  const filePath = join(dataDir, 'settings.json');
  const next = normalizeSettings(DEFAULT_SETTINGS);
  writeJsonAtomic(filePath, next);
  return next;
}
