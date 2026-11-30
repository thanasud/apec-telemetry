# Update Notice Implementation Plan

**Goal:** Users never have to clone/pull to stay current: install straight from the GitHub URL, and the panel tells them when a newer release exists, with the one command that updates.

**Decided with the user (2026-11-30):** install from GitHub URL; in-panel update notice; the daily version check is **on by default**, can be turned off in Settings, and README discloses it. No self-updating code (no download/overwrite of plugin files).

**Branch:** `feat/update-notice` (already checked out). Commit per task with Conventional Commits, each ending with `Co-Authored-By: Gemini <noreply@google.com>`. No push.

## Global constraints
- Verification after every task: `npm test` (all pass), `npm run build` (exit 0), `agy plugin validate --strict .` (passed). Baseline: 34/34.
- Repo: `thanasud/apec-telemetry`. Release API: `GET https://api.github.com/repos/thanasud/apec-telemetry/releases/latest` → use `tag_name` and `html_url`. Headers: `Accept: application/vnd.github+json`, `User-Agent: apec-telemetry` (nothing user-identifying). Timeout 4000 ms (`AbortSignal.timeout`).
- Update command shown to users (exact): `agy plugin install https://github.com/thanasud/apec-telemetry`
- No new dependencies. Every new string via `ui/src/i18n.ts` in `en` and `th`. Follow DESIGN.md (no cards, no one-sided borders, SVG icons only, amber/red only for warnings: the notice is NOT a warning, use ink/--track tones).
- The snapshot path must never wait on the network.

## Task 1: `core/update-check.mjs` (pure + cached checker)
Produces:
- `compareVersions(a: string, b: string): -1 | 0 | 1` — accepts optional leading `v`, numeric `major.minor.patch`; pre-release/junk → treat missing parts as 0.
- `createUpdateChecker({ currentVersion, cacheFile, fetchImpl = fetch, readJson, writeJson, now = Date.now, onChange = () => {} })` returning:
  - `status(): { available: boolean, current: string, latest: string | null, url: string | null, checkedAt: number | null }`
  - `refreshIfDue(enabled: boolean): Promise<void>` — returns immediately when `!enabled` or when the last successful check is < 24 h old (or last failure < 1 h old). Otherwise fetches; on success writes `{ checkedAt, latest, url }` to `cacheFile` and calls `onChange()` if `latest` changed; on any error (offline, 403 rate limit, bad JSON) records `failedAt` and never throws. Concurrent calls share one in-flight request.
Tests `tests/update-check.test.mjs` (stub fetch + in-memory read/write):
- `compareVersions('0.1.10','0.1.2') === 1`, `compareVersions('v0.1.1','0.1.1') === 0`, `compareVersions('0.1.1','0.2.0') === -1`.
- newer tag → `available: true`, `url` from `html_url`; equal tag → `available: false`.
- second `refreshIfDue(true)` within 24 h → fetch called once; after 24 h (advance `now`) → called again.
- fetch rejects → no throw, `available: false`, retry not before 1 h.
- `refreshIfDue(false)` → fetch never called.
- cache file from a previous run is read at creation (status available without fetching).

## Task 2: setting + snapshot wiring
- `core/settings.mjs`: add `checkForUpdates: true` to `DEFAULT_SETTINGS`; `normalizeSettings` keeps a boolean, anything else → `true`. Extend `tests/settings.test.mjs`.
- `core/paths.mjs`: `updateCheckFile: join(pluginDataDir, 'update-check.json')`.
- `core/telemetry-service.mjs`: create one checker per service with `currentVersion` read from `plugin.json` at `PLUGIN_ROOT` (`readJsonSafe`), `onChange: bumpRevision`. In `getSnapshot`: call `void checker.refreshIfDue(settings.checkForUpdates)` (do not await) and add `update: settings.checkForUpdates ? checker.status() : null` to the returned snapshot.
- `mcp/server.mjs`: `apec_update_settings` input schema gains `checkForUpdates: { type: 'boolean' }`.
- `ui/src/types.ts`: `TelemetrySettings.checkForUpdates: boolean`; `TelemetrySnapshot.update: { available; current; latest; url; checkedAt } | null`.
- `telemetry-service` treats env `APEC_DISABLE_UPDATE_CHECK=1` as `enabled=false` (tests and CI must never hit the network). Set it in `sendRpcSession`'s env in `tests/mcp-server.test.mjs` and in `.github/workflows/ci.yml` (job-level `env`).
- Extend `tests/mcp-server.test.mjs` id-5 assertion: `'update' in structuredContent` (value may be null or object).

## Task 3: UI notice + setting toggle
- `ui/src/lib/transport.ts`: add `openExternal(url: string): void` to `TelemetryClient` — MCP mode: `app.openLink({ url })` (ignore errors); sidecar/browser: `window.open(url, '_blank', 'noopener,noreferrer')`.
- New `ui/src/components/UpdateNotice.tsx`, rendered directly under `TopBar` on the main view (not in History) only when `snapshot.update?.available` and the user has not dismissed this `latest` (localStorage key `apec.update.dismissed` = latest tag; wrap in try/catch). Content: "Update available: v{latest} (you have v{current})", a "What's new" button → `openExternal(url)`, a "Copy update command" button that copies the exact command via `navigator.clipboard.writeText` and shows "Copied" for 2 s; if clipboard fails, reveal the command in a selectable `<code>` line. A dismiss icon button (SVG X, aria-label). Visual: full-width row, `--track` background, 12–13px, condensed caps label "UPDATE", no border accent.
- `SettingsDrawer.tsx`: checkbox "Check for updates" with hint "Asks GitHub once a day if a newer version exists. Nothing else is sent." (TH translation too).
- i18n keys in en and th.
- Do not add any fake-version flag to product code. Visual verification of the notice is done by the reviewer with a test fixture; you only need `npm run build` to pass.

## Task 4: docs
- `README.md` Install section: primary command `agy plugin install https://github.com/thanasud/apec-telemetry` (keep the clone route as "From source" for contributors). New "Updating" subsection: the panel shows a notice when a new release is out; update by running the same install command; Antigravity may also update it for you. Privacy section: replace the "Nothing is sent anywhere: no analytics, no network calls." sentence with: no analytics; the only network call is a once-a-day version check to GitHub's public releases API, which you can turn off in Settings.
- `CHANGELOG.md` under `[Unreleased]` → `### Added`: update notice + GitHub-URL install; `### Changed`: privacy wording.
- `CONTRIBUTING.md`: mention `APEC_DISABLE_UPDATE_CHECK=1` for tests/dev.
