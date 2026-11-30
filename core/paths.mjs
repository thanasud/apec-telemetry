import { existsSync, mkdirSync, readFileSync, renameSync, unlinkSync, writeFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { randomBytes } from 'node:crypto';

const CORE_DIR = dirname(fileURLToPath(import.meta.url));
export const PLUGIN_ROOT = resolve(CORE_DIR, '..');

/**
 * Resolve runtime Antigravity & plugin paths consistently across hooks, MCP server, and sidecar.
 */
export function resolveApecPaths(env = process.env, home = homedir()) {
  const geminiDir = String(env.ANTIGRAVITY_GEMINI_DIR || '').trim() || join(home, '.gemini');
  const appDataDir = join(geminiDir, 'antigravity');
  const configDir = join(geminiDir, 'config');
  const brainDir = join(appDataDir, 'brain');
  const mcpDir = join(appDataDir, 'mcp');
  const daemonDir = join(appDataDir, 'daemon');
  const conversationsDir = join(appDataDir, 'conversations');

  const candidates = [
    env.APEC_PLUGIN_DATA,
    env.PLUGIN_DATA,
    env.ANTIGRAVITY_EXECUTABLE_DATA_DIR,
  ];
  let pluginDataDir = '';
  for (const cand of candidates) {
    const clean = String(cand || '').trim();
    if (clean && !clean.includes('${')) {
      pluginDataDir = clean;
      break;
    }
  }
  if (!pluginDataDir) {
    pluginDataDir = join(appDataDir, 'plugin_data', 'apec-telemetry');
  }

  return {
    geminiDir,
    appDataDir,
    configDir,
    brainDir,
    mcpDir,
    daemonDir,
    conversationsDir,
    pluginDataDir,
    settingsFile: join(pluginDataDir, 'settings.json'),
    liveStateFile: join(pluginDataDir, 'live-state.json'),
    quotaHistoryFile: join(pluginDataDir, 'quota-history.json'),
    updateCheckFile: join(pluginDataDir, 'update-check.json'),
  };
}

export function readJsonSafe(filePath, fallback = null) {
  try {
    if (!filePath || !existsSync(filePath)) return fallback;
    const raw = readFileSync(filePath, 'utf8');
    return raw.trim() ? JSON.parse(raw) : fallback;
  } catch {
    return fallback;
  }
}

export function writeJsonAtomic(filePath, data) {
  if (!filePath) return false;
  const dir = dirname(filePath);
  const tmpPath = join(dir, `.tmp-${process.pid}-${randomBytes(4).toString('hex')}`);
  try {
    mkdirSync(dir, { recursive: true });
    writeFileSync(tmpPath, JSON.stringify(data, null, 2), 'utf8');
    renameSync(tmpPath, filePath);
    return true;
  } catch {
    try {
      if (existsSync(tmpPath)) unlinkSync(tmpPath);
    } catch {
      // ignore cleanup error
    }
    return false;
  }
}
