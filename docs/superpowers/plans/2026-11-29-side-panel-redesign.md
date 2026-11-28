# Side Panel Redesign Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Rebuild the APEC Telemetry Side Panel UI around "which model is running, who handed it the work, what it is doing" and "how full is the context", per the approved Timetable v4 design.

**Architecture:** All new logic (state colours, forecasts, quota history, running-now relay info) lives in pure functions in `core/*.mjs`, is computed server-side into the existing snapshot, and is unit-tested with `node --test`. The React UI (`ui/src/`) only renders snapshot fields; its components are replaced section by section and verified by build + screenshots.

**Tech Stack:** Node ESM (`core/`, `node:test`), React 19 + TypeScript + Vite 6, `vite-plugin-singlefile`, `@fontsource-variable/archivo` (new devDependency, bundled into the single file).

**Spec:** `docs/superpowers/specs/2026-11-29-side-panel-redesign-design.md` (read it with this plan; its "Builder-check resolutions" override earlier sections). Visual reference: `.impeccable/mocks/decision/assigned-v4.html`, screenshot `.impeccable/mocks/shots/assigned-v4/860x1000.png`. Direction contract: `.impeccable/surfaces/ui-src-app-tsx.md`.

## Global Constraints

- Not a git repo: no `git init`, no commits. Each task ends with the three verification commands instead.
- Verification after every task: `npm run build` (exit 0), `npm test` (all pass, 0 fail), `agy plugin validate --strict .` ("Validation passed").
- No runtime network fetches from the UI; fonts bundled. Only one new dependency: `@fontsource-variable/archivo` (devDependency).
- Do not change MCP tool names or input schemas (`open_telemetry`, `apec_get_telemetry`, `apec_update_settings`), hooks, `inlineBannerMode`, or sidecar long-poll protocol.
- Never edit `~/.gemini/config/config.json`; never call LS mutation RPCs.
- Thresholds (exact): quota % left ok > 30, warn 10–30, danger < 10; context warn ≥ `compactWarnPct` (default 70), danger ≥ `compactDangerPct` (default 85) of the effective budget; re-read cost warn when tax ≥ 50% of session cost; subagent stalled after 120000 ms without update while running.
- Effective budget = `limitTokens − autocompactBufferTokens`.
- Colours: phases Plan blue, Execute green, Review purple, Direct neutral; amber/red only for warn/danger; context categories never amber/red.
- Type: Archivo variable; labels condensed caps (`font-stretch: 75%`, 700, 11px, letter-spacing .06em); body 13px; running model name 24px/800; `font-variant-numeric: tabular-nums` on all numbers. No other sizes except 12px secondary text.
- Every user-visible string goes through `ui/src/i18n.ts` with `th` and `en` values.
- No nested cards, no dotted underlines, no emoji/unicode glyph icons (draw SVG), no one-sided border accents.
- After editing `core/*.mjs` or `sidecars/telemetry/main.mjs`, live Antigravity needs the plugin toggled off/on; the dev server (`npm run dev:server`, port 4319) does not.

## Review Focus

1. **No conversation / LS offline** (`activeConversation: null`, `quotas: []`, `lsConnected: false`): the panel renders plain empty states for each section, never crashes. Pinned by Task 10 Step 4 (empty-data screenshot).
2. **Over budget or a 1M limit** (`usedTokens > effectiveLimitTokens`, `limitTokens: 1_000_000`): grid never exceeds 128 cells, `usedPct` caps at 100, state is danger, forecast returns 0. Pinned by Task 2 tests.
3. **Quota reset inside the history** (fraction goes up between samples): forecast uses only samples after the last increase, never a negative rate. Pinned by Task 3 tests.
4. **Long names and Thai copy at 360px** (e.g. "Gemini 4 Hydrogen (XHigh)", a 200-char task, language `th`): text wraps or truncates with ellipsis, no horizontal overflow. Pinned by Task 10 Step 3 (360px Thai screenshot + overflow check).
5. **Subagent with no `lastActivityMs`**: treated as running, never shown as stalled. Pinned by Task 1 tests.

---

### Task 1: Alert rules (`core/alerts.mjs`)

**Files:**
- Create: `core/alerts.mjs`
- Test: `tests/alerts.test.mjs`

**Interfaces:**
- Produces:
  - `QUOTA_WARN_PCT = 30`, `QUOTA_DANGER_PCT = 10`, `REREAD_WARN_RATIO = 0.5`, `STALL_MS = 120000`
  - `quotaWindowState(remainingPct: number, runsOutBeforeReset?: boolean): 'ok'|'warn'|'danger'`
  - `contextState(usedPct: number, warnPct = 70, dangerPct = 85): 'ok'|'warn'|'danger'`
  - `rereadCostState(taxUsd: number, totalCostUsd: number): 'ok'|'warn'`
  - `agentState({ status: 'running'|'done'|'unknown', lastActivityMs?: number }, nowMs: number): 'running'|'stalled'|'done'|'unknown'`

- [ ] **Step 1: Write the failing tests** in `tests/alerts.test.mjs`:

```js
test('quotaWindowState thresholds', () => {
  assert.equal(quotaWindowState(30.1), 'ok');
  assert.equal(quotaWindowState(30), 'warn');
  assert.equal(quotaWindowState(10), 'warn');
  assert.equal(quotaWindowState(9.9), 'danger');
  assert.equal(quotaWindowState(80, true), 'warn');   // runs out before reset
  assert.equal(quotaWindowState(5, true), 'danger');
});
test('contextState uses settings thresholds', () => {
  assert.equal(contextState(69.9), 'ok');
  assert.equal(contextState(70), 'warn');
  assert.equal(contextState(85), 'danger');
  assert.equal(contextState(60, 50, 80), 'warn');
});
test('rereadCostState', () => {
  assert.equal(rereadCostState(7.53, 18.29), 'ok');
  assert.equal(rereadCostState(9.2, 18.29), 'warn');
  assert.equal(rereadCostState(1, 0), 'ok');            // no cost data
});
test('agentState', () => {
  const now = 1_000_000;
  assert.equal(agentState({ status: 'running', lastActivityMs: now - 119_999 }, now), 'running');
  assert.equal(agentState({ status: 'running', lastActivityMs: now - 120_000 }, now), 'stalled');
  assert.equal(agentState({ status: 'running' }, now), 'running');   // Review Focus 5
  assert.equal(agentState({ status: 'done', lastActivityMs: 0 }, now), 'done');
  assert.equal(agentState({ status: 'unknown' }, now), 'unknown');
});
```

- [ ] **Step 2: Run** `node --test tests/alerts.test.mjs` → FAIL (module not found).
- [ ] **Step 3: Implement** the four functions and constants in `core/alerts.mjs` (pure, no imports).
- [ ] **Step 4: Run** `node --test tests/alerts.test.mjs` → PASS; then the three global verification commands.

### Task 2: Effective budget, folded categories, context forecast

**Files:**
- Create: `core/forecast.mjs`
- Modify: `core/context-inspector.mjs` (`buildContextBreakdown`, return block near lines 378–455)
- Modify: `mcp/server.mjs` (`formatTextSummary`: show `used / effective`)
- Test: `tests/forecast.test.mjs`, `tests/context-inspector.test.mjs` (update line ~103)

**Interfaces:**
- Consumes: `contextState` (Task 1).
- Produces:
  - `forecastContextCalls(contextSizes: number[], usedTokens: number, effectiveLimitTokens: number): number | null` in `core/forecast.mjs`. `contextSizes` = context size (`inputTokens + cacheReadTokens`) of each model call since the last compaction, oldest first.
  - `buildContextBreakdown` return adds: `effectiveLimitTokens: number`, `groups: Array<{ key: 'messages'|'skills'|'systemTools'|'systemPromptRules'|'customAgents'|'mcp', tokens: number }>` (order as listed; `systemPromptRules` = systemPrompt + memoryFiles, `mcp` = mcpTools + mcpInstructions), `forecastCalls: number | null`. `usedPct` and `alertLevel` now use `effectiveLimitTokens`; `usedPct` caps at 100. Existing fields stay.

- [ ] **Step 1: Write failing tests** in `tests/forecast.test.mjs`:

```js
test('forecastContextCalls averages growth over the last 10 calls', () => {
  assert.equal(forecastContextCalls([100_000, 110_000, 120_000, 130_000], 130_000, 478_720), 35); // ceil(348720/10000)
});
test('forecastContextCalls needs 3+ calls and positive growth', () => {
  assert.equal(forecastContextCalls([100_000, 110_000], 110_000, 478_720), null);
  assert.equal(forecastContextCalls([130_000, 120_000, 110_000], 110_000, 478_720), null);
});
test('forecastContextCalls returns 0 when already over budget', () => {
  assert.equal(forecastContextCalls([400_000, 450_000, 500_000], 500_000, 478_720), 0); // Review Focus 2
});
```

  In `tests/context-inspector.test.mjs`, change the existing assertion to the effective budget (with the default 6.5% buffer: 410000 / (512000 − 33280) = 85.6%; if the fixture yields a different buffer, keep the relational assertions and set the expected level from the computed pct):

```js
assert.equal(result.effectiveLimitTokens, result.limitTokens - result.autocompactBufferTokens);
assert.equal(result.usedPct, Math.min(100, +((result.usedTokens / result.effectiveLimitTokens) * 100).toFixed(1)));
assert.equal(result.alertLevel, 'danger');
assert.deepEqual(result.groups.map((g) => g.key), ['messages','skills','systemTools','systemPromptRules','customAgents','mcp']);
assert.equal(result.groups.reduce((a, g) => a + g.tokens, 0), result.usedTokens);
```

  Add a test `buildContextBreakdown caps usedPct at 100 over budget` with a 1M `maxContextTokens` and used tokens above the effective limit: `usedPct === 100`, `alertLevel === 'danger'`.

- [ ] **Step 2: Run** `npm test` → the new/changed tests FAIL.
- [ ] **Step 3: Implement** `forecastContextCalls`: take the last ≤ 10 sizes, average consecutive deltas, return `null` if < 3 sizes or average ≤ 0, else `Math.max(0, Math.ceil((effective − used) / avg))`. In `buildContextBreakdown`, build `contextSizes` from model steps after the last `isCompaction` step (main conversation steps or the inspected subagent's steps, whichever are passed), compute the new fields, and use `contextState` for `alertLevel`.
- [ ] **Step 4: Run** `npm test` → PASS; then the three global verification commands.

### Task 3: Quota history and 5h forecast

**Files:**
- Create: `core/quota-history.mjs`
- Modify: `core/forecast.mjs` (add function)
- Modify: `core/paths.mjs` (add `quotaHistoryFile: join(pluginDataDir, 'quota-history.json')`)
- Test: `tests/forecast.test.mjs`, `tests/quota-history.test.mjs`

**Interfaces:**
- Produces:
  - `forecastQuotaRunOut(samples: Array<{ tMs: number, remainingFraction: number }>, nowMs: number, resetInSec: number | null): { runOutInSec: number | null, beforeReset: boolean }` in `core/forecast.mjs`.
  - `createQuotaHistory(filePath: string, { readJson, writeJson } = defaults)` in `core/quota-history.mjs` returning `{ record(pools: QuotaPool[], nowMs: number): void, samples(poolKey: string): Array<{ tMs, remainingFraction }> }` (5h window only). `record` appends a sample when the 5h fraction changed or the last sample for that pool is ≥ 300000 ms old; drops samples older than 24 h; writes with `writeJsonAtomic`, reads with `readJsonSafe`.

- [ ] **Step 1: Write failing tests:**

```js
test('forecastQuotaRunOut uses trailing 60 min', () => {
  const now = 10_000_000;
  const s = [{ tMs: now - 1_800_000, remainingFraction: 0.40 }, { tMs: now, remainingFraction: 0.30 }];
  const r = forecastQuotaRunOut(s, now, 8_000);           // 0.10 per 30 min → 0.30 lasts 90 min
  assert.equal(r.runOutInSec, 5_400);
  assert.equal(r.beforeReset, true);
});
test('forecastQuotaRunOut ignores samples before a reset', () => {            // Review Focus 3
  const now = 10_000_000;
  const s = [{ tMs: now - 3_000_000, remainingFraction: 0.05 }, { tMs: now - 900_000, remainingFraction: 1.0 }, { tMs: now, remainingFraction: 0.95 }];
  assert.equal(forecastQuotaRunOut(s, now, 18_000).runOutInSec, 17_100);   // 0.05 per 15 min
});
test('forecastQuotaRunOut needs 2 samples over 10 min and a positive rate', () => {
  const now = 10_000_000;
  assert.equal(forecastQuotaRunOut([{ tMs: now - 300_000, remainingFraction: 0.5 }, { tMs: now, remainingFraction: 0.4 }], now, 100).runOutInSec, null);
  assert.equal(forecastQuotaRunOut([{ tMs: now - 900_000, remainingFraction: 0.5 }, { tMs: now, remainingFraction: 0.5 }], now, 100).runOutInSec, null);
});
```

  `tests/quota-history.test.mjs`: with an in-memory `readJson/writeJson` stub, assert dedupe (same fraction within 5 min → 1 sample), 5-min refresh (same fraction 5 min later → 2 samples), and 24 h pruning.

- [ ] **Step 2: Run** `npm test` → FAIL.
- [ ] **Step 3: Implement.** Forecast: keep samples starting at the sample where the last increase in fraction landed (the post-reset value), then those within 3_600_000 ms of `nowMs`; require ≥ 2 and span ≥ 600_000 ms; `rate = (first − last) / spanSec`; `rate ≤ 0` → null; `runOutInSec = Math.round(last / rate)`; `beforeReset = resetInSec != null && runOutInSec < resetInSec`.
- [ ] **Step 4: Run** `npm test` → PASS; then the three global verification commands.

### Task 4: Running-now relay info and agent rows (`core/orchestrator-tracker.mjs`)

**Files:**
- Modify: `core/orchestrator-tracker.mjs` (`liveStatus` near line 385, `subagents` near line 352)
- Test: `tests/orchestrator-tracker.test.mjs`

**Interfaces:**
- Consumes: `agentState` (Task 1).
- Produces (added to `orchestrator.liveStatus`):
  - `handoffFrom: { kind: 'model', displayName: string, phase: 'plan'|'execute'|'review'|'direct' } | { kind: 'user' } | { kind: 'parent', title: string } | null`
  - `task: string` (≤ 160 chars, leading `#`, quotes and the "New user turn…" sentinel stripped)
  - `callsInPhase: number`
- Produces (added to each `orchestrator.subagents[]` item): `task: string` (delegation `promptPreview`), `lastActivityMs: number | null`, `state: 'running'|'stalled'|'done'|'unknown'`. Delegations with no matching snapshot are appended as `{ role, model: requestedModel, effort: 'Default', task, status: 'unknown', state: 'unknown', conversationId: null }`.
- `analyzeOrchestrator(steps, options)` accepts `options.nowMs` (default `Date.now()`) and `options.parentTitle` (default `''`); snapshots may carry `lastActivityMs`.

Rules: current phase = last entry of `phases`. If it is a `plan` phase whose `handoffNote` matches `/user turn/i`, or there is no previous phase → `{ kind: 'user' }` and `task` = latest user-input step `contentPreview`. Else → `{ kind: 'model' }` from the previous phase and `task` = cleaned current `handoffNote`. `options.parentTitle` non-empty → `{ kind: 'parent', title }`.

- [ ] **Step 1: Write failing tests** (reuse the existing Plan→Execute fixture in this file): `liveStatus.handoffFrom` is `{ kind: 'model', displayName: <planner display name>, phase: 'plan' }` during execute; `liveStatus.task` equals the execute handoff note without `#`/quotes; a fresh transcript with only a user input and one planner step gives `{ kind: 'user' }` and the user text as `task`; an `invoke_subagent` delegation without a snapshot appears in `subagents` with `state: 'unknown'`.
- [ ] **Step 2: Run** `node --test tests/orchestrator-tracker.test.mjs` → FAIL.
- [ ] **Step 3: Implement** per the rules above.
- [ ] **Step 4: Run** `npm test` → PASS; then the three global verification commands.

### Task 5: Wire everything into the snapshot (`core/telemetry-service.mjs`)

**Files:**
- Modify: `core/telemetry-service.mjs` (`getSnapshot`, lines ~111–252)
- Modify: `ui/src/types.ts` (mirror every new field from Tasks 2–5)
- Test: `tests/mcp-server.test.mjs` (extend the `open_telemetry` assertions)

**Interfaces:**
- Consumes: Tasks 1–4, `paths.quotaHistoryFile`.
- Produces in the snapshot:
  - each `quotas[i].fiveHour` and `.weekly` gain `state: 'ok'|'warn'|'danger'`; `fiveHour` also gains `runOutInSec: number | null` (weekly: state from % only).
  - `session: { switches: number, rereadUsd: number, totalCostUsd: number | null, rereadState: 'ok'|'warn' }` (from `coldCacheTax.handoffCount`, `coldCacheTax.estimatedTaxUsd`, `metrics.totalCostUsd`).
  - `context` fields from Task 2; `orchestrator` fields from Task 4.
- Call `quotaHistory.record(quotaState.pools, Date.now())` once per snapshot; pass `lastActivityMs: liveStore.conversations[cid]?.updatedAtMs ?? null` into each subagent snapshot; pass `parentTitle` when the target conversation is itself a known subagent of another listed conversation (skip if not cheaply known: `''`).

- [ ] **Step 1: Extend** `tests/mcp-server.test.mjs` id-5 assertions: `structuredContent.session` has numeric `switches`; `structuredContent.context.effectiveLimitTokens` is a number when `context` is non-null; every quota window present has `state`.
- [ ] **Step 2: Run** `npm test` → FAIL.
- [ ] **Step 3: Implement** the wiring and the matching `types.ts` interfaces.
- [ ] **Step 4: Run** `npm test` → PASS; `curl -s localhost:4319/api/telemetry` (after `npm run dev:server`) shows `liveStatus.handoffFrom`, `session`, `context.groups`; then the three global verification commands.

### Task 6: Design tokens, fonts, shell

**Files:**
- Modify: `package.json` (devDependency `@fontsource-variable/archivo`)
- Replace: `ui/src/styles/theme.css`
- Modify: `ui/src/main.tsx` (import the Archivo variable CSS that includes the `wdth` axis)
- Create: `ui/src/components/icons.tsx` (SVG: chevron, info, back, settings, refresh)

**Interfaces:**
- Produces CSS custom properties used by every later task: `--ground --ink --ink-2 --rule --track --empty --warn --danger --phase-plan --phase-execute --phase-review --phase-direct --cat-messages --cat-skills --cat-systemTools --cat-systemPromptRules --cat-customAgents --cat-mcp`, plus utility classes `.cap` (condensed caps label), `.num` (tabular numerals), `.section`, `.section-head`.
- Theme selection order: host vars (`--color-background-primary`, `--color-text-primary`, `--background`, `--foreground`) when defined → `html.light` / `[data-theme="light"]` → `@media (prefers-color-scheme: light)` unless `html.dark` / `[data-theme="dark"]`. Dark values from the v4 mockup; light values tuned to ≥ 4.5:1 body contrast.
- Theme the browser surfaces: selection colour, focus ring (2px `--ink` outline, offset 2px), scrollbar.

- [ ] **Step 1: Install** `npm install -D @fontsource-variable/archivo` and import it in `main.tsx`.
- [ ] **Step 2: Write** the token sheet and icons.
- [ ] **Step 3: Run** `npm run build` → exit 0 and `grep -c "font/woff2" dist/index.html` ≥ 1 (font inlined, no URL fetch); then `npm test` and validate.

### Task 7: Top bar and Running now

**Files:**
- Create: `ui/src/components/TopBar.tsx`, `ui/src/components/RunningNow.tsx`
- Modify: `ui/src/i18n.ts`

**Interfaces:**
- Consumes: `snapshot.activeConversation.isRunning`, `orchestrator.liveStatus` (incl. Task 4 fields), tokens from Task 6.
- Produces: `<TopBar lang isRunning onOpenSettings onRefresh onToggleLang />`, `<RunningNow lang live={liveStatus} isRunning />`.

Content exactly per spec "Layout" item 2 and mockup v4: relay rail (previous-phase dot → line + arrow → current-phase dot), "Handed over by **model** after planning|executing|reviewing" / "Started from your message" / "Delegated by **title**", model name 24px/800, "<effort> effort · <phase phrase>" (phrase in phase colour), rows Task and Doing ("· Nth call in this run"). Idle: label "Last ran", Doing "Waiting for you · stopped Xm ago". On `activeModel` change, one ≤ 200 ms ease-out fade/slide of the block; none under `prefers-reduced-motion`.

- [ ] **Step 1: Implement** both components and their TH/EN strings.
- [ ] **Step 2: Temporarily mount** them at the top of `App.tsx` (the old cards stay below until Task 10).
- [ ] **Step 3: Verify:** `npm run build`, `npm run dev:server`, then `impeccable shot http://127.0.0.1:4319/ --viewport 420x900 --out .impeccable/review/task7` and compare the top block with the v4 mockup; then test and validate.

### Task 8: Context section

**Files:**
- Create: `ui/src/components/ContextSection.tsx`, `ui/src/components/CellGrid.tsx`
- Modify: `ui/src/i18n.ts`

**Interfaces:**
- Consumes: `snapshot.context` (Task 2 fields), `client.canSendCompact`, `onCompact()`, `onInspectAgent`.
- Produces: `<ContextSection lang data canSendCompact onCompact />`.

Rules: header "used / effective until autocompact" with state colour and a "Compacts soon" flag in danger; 128-cell grid, cell value `limitTokens / 128`, cells filled per `groups` in order (round each group to whole cells, min 1 for non-zero, total ≤ cells used), autocompact buffer cells hatched at the end (hatch colour follows state); legend of all 6 groups (zero values greyed); forecast line "Autocompact in ~N replies at the current pace" hidden when `forecastCalls` is null; Compact now button only in warn/danger (outline in warn, solid in danger), hidden when `!canSendCompact`; "Top 5 context consumers" disclosure (SVG chevron, collapsed by default, open state in localStorage key `apec.top5.open`, try/catch).

- [ ] **Step 1: Implement** and mount under Running now.
- [ ] **Step 2: Verify** with a dev-server screenshot at 420x900 (as Task 7 Step 3, out dir `task8`); then build, test, validate.

### Task 9: Agents and Quota sections

**Files:**
- Create: `ui/src/components/AgentsSection.tsx`, `ui/src/components/QuotaSection.tsx`
- Modify: `ui/src/i18n.ts`

**Interfaces:**
- Consumes: `orchestrator.subagents` (Task 4 fields), `quotas` (Task 5 fields), `session` (Task 5), `settings.quotaDisplayMode`.
- Produces: `<AgentsSection lang agents onInspect onOpenChat? />` (renders nothing when `agents.length === 0`), `<QuotaSection lang pools session mode onOpenHistory />`.

Agents rows: dot (running filled green, stalled amber, done hollow, unknown grey), "model · effort", status at right ("running Xs/Xm", "no reply Xm", "done", "status unknown"), task line under. Click → `onInspect(conversationId)` when `conversationId` non-null. Quota: per pool, 5h and Week bars (% left, or % used when `mode === 'used'`), value right, line under the bar: 5h "runs out ~X · resets Y" when `runOutInSec` else "resets Y"; colour from `state`. Session line: "N model switches · +$X re-reading context" (amber when `rereadState === 'warn'`) and a History link.

- [ ] **Step 1: Implement** and mount in order Context → Agents → Quota.
- [ ] **Step 2: Verify** screenshot at 420x900 (out dir `task9`); then build, test, validate.

### Task 10: History view, settings, App wiring, cleanup

**Files:**
- Create: `ui/src/components/HistoryView.tsx`
- Modify: `ui/src/App.tsx`, `ui/src/components/SettingsDrawer.tsx`, `ui/src/components/InfoTip.tsx`
- Delete: `ui/src/components/HeaderBar.tsx`, `QuotaStrip.tsx`, `OrchestratorCard.tsx`, `ContextCard.tsx` (move any still-needed pieces into `HistoryView`)

**Interfaces:**
- Consumes: everything above.
- Produces: `App` with `view: 'main' | 'history'`; History replaces the main view and has a Back control (SVG). History shows: full handoff timeline (`orchestrator.phases`), cost, speed (t/s, TTFT), cache hit, thinking ratio, cold-cache events, deferred MCP tools, subagent details. Settings keeps the existing options, restyled. InfoTip: no dotted underline; trigger is the SVG info icon, keyboard-focusable, viewport-clamped as today. Wide surfaces: content column max-width 480px, centred.

- [ ] **Step 1: Implement** and remove the old components.
- [ ] **Step 2: Verify main view** screenshots: `impeccable shot http://127.0.0.1:4319/ --viewport 420x900,360x800,1280x900 --out .impeccable/review/task10`; dark and light (emulate light with `prefers-color-scheme` or `html.light`).
- [ ] **Step 3: Long text check** (Review Focus 4): set language to `th` via the settings API (`POST /api/settings {"language":"th"}`), screenshot at 360x800, and run in the page `document.documentElement.scrollWidth <= innerWidth` → true.
- [ ] **Step 4: Empty data check** (Review Focus 1): `ANTIGRAVITY_GEMINI_DIR=$(mktemp -d) APEC_DEV_PORT=4320 npm run dev:server`, screenshot `http://127.0.0.1:4320/` at 420x900: every section shows a plain empty state, no console errors.
- [ ] **Step 5:** build, test, validate; restore language setting to its previous value.

### Task 11: Finish (Claude, not the builder)

- [ ] Run `impeccable detect --json` on the changed UI files; fix mechanical findings.
- [ ] Spawn the impeccable finish reviewer with the spec, direction contract, v4 mockup as critique reference (code-led), and the Task 10 screenshots; apply its fix round.
- [ ] Spawn the impeccable documenter to write `DESIGN.md` + `.impeccable/design.json` from the built world.
- [ ] Ask the user to toggle the plugin off/on in Antigravity and check the Side Panel in the app's light and dark themes; fix what they report.
- [ ] Update the handoff notes with verified results.
