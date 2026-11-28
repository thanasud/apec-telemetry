# PLAN: render `open_telemetry` inline in chat

> **Status: implemented then REVERTED (2026-11-29).** Inline MCP App only appears when the model calls the tool, is not per-step and not sticky, so it cannot replace the `user_markdown` per-phase banner. All code was restored to the pre-plan state. Keep this file only as a record; re-test `user_markdown` after an Antigravity upgrade instead.

## Why
`metadata.user_markdown` inline banners are broken on Antigravity v1.5.18 (host bug). The user wants telemetry shown inline in the chat anyway, at minimal model-token cost.
Antigravity MCP Apps spec (`~/.gemini/antigravity/builtin/skills/mcp-app-development/SKILL.md`): a tool with `_meta.ui.resourceUri` renders **inline** in the conversation; a tool that also declares an `aux_pane` entrypoint is opened in the side pane instead. So we drop the entrypoints from `open_telemetry`. The Side Panel keeps working because it comes from the sidecar (`sidecars/telemetry/sidecar.json`), not from this tool.
User decisions: no new tool; `open_telemetry`'s model-visible `content` becomes **one line**.

## Out of scope
- No new MCP tool, no new dependency, no change to the sidecar, hooks, `core/*.mjs`, or `inlineBannerMode`.
- No change to `apec_get_telemetry` / `apec_update_settings` behaviour or schema.
- No redesign of existing cards; the full dashboard view stays as is.

## Steps

1. **`mcp/server.mjs` — drop entrypoints, one-line content.**
   - In `TOOLS[0]._meta` (`open_telemetry`), remove the whole `'com.google.antigravity/ui'` key. Keep `ui: { resourceUri: UI_RESOURCE_URI }`.
   - Update its `description` to say it shows the dashboard inline in the chat (keep it short, one sentence).
   - In `tools/call`, split the shared branch: for `open_telemetry` return
     `content: [{ type: 'text', text: 'APEC Telemetry dashboard is shown inline to the user.' }]` plus `structuredContent: snapshot` (unchanged). For `apec_get_telemetry` keep `formatTextSummary(snapshot)` as today.
   - Done when: `tools/list` shows `open_telemetry` without `com.google.antigravity/ui`, and an `open_telemetry` call returns that exact one-line text.

2. **`tests/mcp-server.test.mjs` — update assertions.**
   - Replace the `entrypoints.length === 2` assertion with `assert.equal(openTool._meta['com.google.antigravity/ui'], undefined)`.
   - Replace `byId[5].result.content[0].text.includes('APEC Telemetry')` with an exact equality on the one-line text, and assert `byId[5].result.content.length === 1`.
   - Add a call to `apec_get_telemetry` (id 6) and assert its `content[0].text` still contains `'APEC Telemetry ('` (the full summary) and it has `structuredContent.orchestrator`.
   - Done when: `npm test` passes.

3. **UI compact inline view (`ui/src/App.tsx`, new `ui/src/components/InlineSummary.tsx`, `ui/src/i18n.ts`, `ui/src/styles/theme.css`).**
   In MCP mode the app now only ever renders inline (max frame height 800px, target ≤ 450px; frame auto-resizes to content). Rules:
   - When `client?.mode === 'mcp'`, render a compact view by default:
     - `HeaderBar` as today (settings + lang + refresh still work).
     - `SettingsDrawer` when open, as today.
     - `QuotaStrip` as today.
     - New `InlineSummary` component: one compact card showing active model, effort, phase (from `snapshot.orchestrator.liveStatus.activeModel / activeEffort / activePhase`, reuse the existing phase label keys `phasePlan`/`phaseExecute`/`phaseReview`/`phaseDirect` via `tr`), and context usage `snapshot.context.usedPct`% with `formatTokens(usedTokens)` / `formatTokens(limitTokens)` and a thin progress bar. Reuse existing CSS classes/tokens from `theme.css` where possible; add only the few classes needed, prefixed `inline-`.
     - A text button "Show details" / "Hide details" (new i18n keys `showDetails`, `hideDetails` in both `th` and `en`; Thai: `ดูรายละเอียด` / `ซ่อนรายละเอียด`) that toggles rendering the existing `main-grid` (`OrchestratorCard` + `ContextCard`) below the summary. Default collapsed. Local `useState`, no persistence.
   - When `client?.mode` is `'sidecar'` or `'browser'`, render exactly what renders today (no behaviour change).
   - Never use `100vh`/`h-screen`/`height:100%` on the top-level container in MCP mode (frame height is derived from content). Check `theme.css` `.app-shell` and override for inline with a class (e.g. `app-shell inline-mode`) if it sets a viewport-relative height/min-height.
   - Done when: `npm run build` passes (tsc + vite), and the bundle still builds to single-file `dist/index.html`.

4. **Docs.**
   - `skills/telemetry/SKILL.md`: step 1 says `open_telemetry` renders the dashboard **inline in the chat**; the Side Panel is the sidecar (`[APEC Telemetry](sidecar://apec-telemetry/telemetry/)`). Replace step 2 ("Read the structured summary... and present") with: the tool's text result is intentionally one line; the model does not receive the numbers, so do **not** restate or guess telemetry values — tell the user to read them from the inline dashboard. Only call `open_telemetry` when the user asks (e.g. `/telemetry`); never call it automatically every turn.
   - `README.md`: line ~50 comment `(global + aux_pane)` → `(inline MCP App)`; lines ~78-79: replace the "Full-Page MCP App (`global`)" bullet with "Run `/telemetry` (or ask for telemetry) to show the dashboard inline in chat via the `open_telemetry` MCP App". Keep the Side Panel (sidecar) bullet. Line ~105: mention `open_telemetry` returns a one-line text result.
   - Done when: no remaining mention of `open_telemetry` opening a side pane / global view.

## Revisions (override the steps above)
From plan review, checked against the code by Claude.

- **R1 (transport, buffer pushed result).** `ui/src/lib/transport.ts` is now in scope. In the MCP branch keep `let lastPushed: TelemetrySnapshot | null = null;`; `ontoolresult` stores into it before notifying listeners; `subscribePush(cb)` calls `cb(lastPushed)` immediately if it is set, then adds the listener. Reason: `ontoolresult` can fire before `App.tsx` subscribes.
- **R2 (stop leaks / idle polling).** In the MCP branch `dispose()` also calls `void app.close().catch(() => {})`. In `App.tsx` polling loop, when `client.mode === 'mcp'` and `document.hidden` is true, skip the fetch for that tick (still sleep). No other polling change.
- **R3 (collapse resets agent).** In step 3, when the user clicks "Hide details", also reset `inspectedAgentId` to `'main'` and call `refreshNow('main')` if it was not already `'main'`, so `InlineSummary` never mixes main-agent model/phase with a subagent's context.
- **R4 (plugin.json prompts).** `plugin.json` is now in scope, only `suggestedPrompts`: replace with `["Open the APEC Telemetry dashboard", "Show my Context Window usage", "Show Model Orchestrator phases and quota"]` (these all just open the inline dashboard; the model no longer gets numbers). In `skills/telemetry/SKILL.md` frontmatter `description`, change "Open the APEC Telemetry dashboard or inspect live ..." to "Show the APEC Telemetry dashboard inline in chat (live ...)" and keep the rest/trigger words.
- **R5 (README).** Replace README lines ~78-80 (the three bullets under "Once installed, open Antigravity App") with exactly two bullets: Side Panel toggle (say "sidecar Side Panel", drop the `aux_pane` wording) and "Run `/telemetry` (or ask for telemetry) to show the dashboard inline in chat". No duplicate `/telemetry` bullet.
- **R6 (intended removal).** Removing `com.google.antigravity/ui` intentionally drops the MCP App "+" side-pane entry and the global full-page view. This is the user's decision; no replacement.
- **R7 (inline CSS).** `InlineSummary`'s progress bar and chips must not rely on `rgba(255,255,255,…)` backgrounds; use the existing CSS custom properties in `theme.css` (e.g. border/accent tokens) so it stays visible. Keep the compact view ≤ ~450px at 360px width: the summary card must be a single row/two-row layout, not a multi-column grid. Do not change `.quota-grid` or other existing classes.
- **R8 (tests).** In step 2's id-6 assertion also assert `structuredContent.context` exists. No UI runtime tests (no UI test infra; out of scope).

## Test commands
```bash
cd <repo>
npm run build
npm test
agy plugin validate --strict .
```
Baseline before this change: build OK, 16/16 tests, validate passed. Expected after: build OK, all tests pass (count may stay 16; the test file has the same number of `test()` blocks), validate passed.

## Rules for the builder
- This folder is **not a git repo**: do not run `git init`, do not commit. Just edit files.
- No new dependencies, no edits outside the files named above (including those added in Revisions).
- Do not touch `~/.gemini/config/config.json` or any Antigravity internals.
- If something in the plan is wrong or blocked, stop and write the problem in `docs/PLAN_inline-telemetry.REVIEW.md` instead of improvising.
- At the end, print: files changed, exact test commands with pass/fail counts, and anything not done.
