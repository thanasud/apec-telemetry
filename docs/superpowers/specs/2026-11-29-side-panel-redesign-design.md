# Side Panel redesign: design

Date: 2026-11-29. Status: approved direction (mockup v4), awaiting builder check.
Approved mockups: `.impeccable/mocks/decision/assigned-v4.html` (screenshot `.impeccable/mocks/shots/assigned-v4/860x1000.png`). Product context: `PRODUCT.md`.

## Intent and why

The APEC Telemetry Side Panel (Antigravity `aux_pane` sidecar, ~360–480px wide, open all session beside the chat) has to answer two questions in about one second:

1. Which model is running right now, who handed it the work, and what is it doing?
2. How full is the context window?

Today the panel is ~2,860px tall at 420px. The live answer sits under the quota block, a 22-row handoff timeline dominates, everything is boxes inside boxes, five saturated accents compete, and there is no light theme. The redesign rebuilds the whole UI around those two questions, for the author and for public users of the open-source (MIT) release.

## Goals

- **Running now** at the top: current model + effort + phase, who handed the work over (previous model/phase, the user, or the parent agent), the task it received, and what it is doing now (current tool). Idle state shows what ran last and "Waiting for you · stopped Xm ago".
- **Context**: a 128-cell grid (each cell = limit/128, ~4K tokens at a 512K limit) coloured by category, the autocompact buffer hatched at the end, headline "used / effective budget until autocompact", legend with all categories, a forecast "Autocompact in ~N steps at the current pace", a **Compact now** button only in warn/danger, and a collapsed "Top 5 context consumers" disclosure.
- **Agents working** (only when subagents or swarm workers exist in the session): one row per agent with model · effort, task (delegation prompt preview), and status: running (with elapsed), no reply (warn), done.
- **Quota**: one block per pool; each window (5h, Week) is a horizontal bar of % left, value at right, and a forecast/reset line under the bar ("runs out ~1h 10m · resets 2h 19m").
- **Session line** at the bottom of Quota: "N model switches · +$X re-reading context" and a **History** link.
- **History view** (behind the link): full handoff timeline, cost, speed (t/s, TTFT), cache hit, thinking ratio, cold-cache events, deferred MCP tool list, subagent details.
- **State colours**: everything near a limit changes colour (rules below).
- Light and dark themes, following the host theme.
- Thai (default) and English for every string; every metric explains itself in plain words.

## Non-goals

- No change to the hook pipeline, the `inlineBannerMode` behaviour, or MCP server tool contracts (`open_telemetry`, `apec_get_telemetry`, `apec_update_settings`).
- No inline-in-chat rendering (tried and reverted 2026-11-29; see `docs/PLAN_inline-telemetry.md`).
- No new external network calls; no analytics.

## Anti-goals (a failure even if it works)

- The panel needs scrolling to answer "what is running and how full".
- Cards inside cards, a dotted underline under every label, emoji/unicode glyphs as icons, or colour used for decoration rather than meaning.
- Red/amber used for anything other than warnings (phase colours must never look like alerts).
- Any extra tokens added to the model's conversation.
- Constant motion beside the chat while the user works.

## Constraints

- Stack stays: React 19 + Vite 6, single-file `dist/index.html` (`vite-plugin-singlefile`), served by the sidecar (`sidecars/telemetry/main.mjs`) and by the MCP App (`mcp/server.mjs`). No runtime network fetches; fonts must be bundled.
- Sidecar has no SSE; keep the long-poll `GET /api/telemetry?sinceRev&waitMs`.
- After editing `core/*.mjs` or `sidecars/telemetry/main.mjs` the user must toggle the plugin off/on (Antigravity caches sidecar imports).
- Never hand-edit `~/.gemini/config/config.json`; never call restricted LS mutation RPCs.
- Verification after every change set: `npm run build`, `npm test`, `agy plugin validate --strict .`.

## Approaches considered

1. **Timetable** (chosen). The session read like a printed timetable: condensed caps labels, tabular numerals, ruled rows, two type sizes, rank by weight/case. Context as a whole-cell grid. Chosen by the user over the others; revised through v2–v4 (normal background for Running now instead of a goldenrod plate; quota as bars; handoff section reduced to one line; state colours; agents, forecasts, compact button).
2. **Transit line**. Phases as coloured metro lines, handoffs as interchanges. Reads instantly but the line drawing costs height and grows with long sessions.
3. **Category standard**. Native editor-style collapsible tree sections. Familiar, but indistinguishable from any extension panel.

## Decided details

### Layout (top to bottom, 420px reference)
1. Top bar: product name (condensed caps) left; status right: `● LIVE` green when the conversation is running, `● IDLE` grey otherwise. Step number is not shown on the main view.
2. Running now (or "Last ran" when idle). A relay rail on the left: small dot coloured by the previous phase, a line and arrow, a larger dot coloured by the current phase. Lines: "Handed over by **<model · effort>** after <planning|executing|reviewing>" (or "Started from your message" when the segment began at a user turn, or "Delegated by **<parent>**" inside a subagent); model name large (24px, 800); "<effort> effort · <phase phrase>" with the phase phrase in the phase colour. Then two labelled rows: **Task** = the current segment's handoff note / instruction (fallback: the last user message title); **Doing** = the current tool (`liveStatus.currentActivity`) plus "· Nth call in this run". Idle: Doing = "Waiting for you · stopped Xm ago".
3. Context section (described in Goals).
4. Agents working section, only when present.
5. Quota section + session line + History link.
Sections are separated by full-width hairline rules and condensed-caps section labels; no card containers.

### Typography
- Archivo variable (width + weight axes), bundled into the single file (Latin subset). Condensed caps (`font-stretch: 75%`, 700, 11px, +0.06em) for labels; 13px regular for body; 24px/800 only for the running model name. Tabular numerals everywhere numbers appear.
- Thai text falls back to the system Thai face; check line height for Thai in both languages.

### Colour
- Ground/ink/rules come from host theme variables with our own fallbacks, defined once as tokens for dark and light.
- Phases: Plan = blue, Execute = green, Review = purple, Direct = neutral ink. Never red or amber.
- Context categories: muted distinct hues (messages ink, skills teal, system tools slate-blue, system prompt mauve, agents rose, MCP olive). Never red or amber.
- States: warn = amber, danger = red.

### State rules
| Item | Normal | Warn (amber) | Danger (red) |
|---|---|---|---|
| Quota window, % left | > 30% | 10–30%, or forecast says it runs out before reset | < 10% |
| Context, used / effective budget | < `compactWarnPct` (default 70) | ≥ warn | ≥ `compactDangerPct` (default 85): headline red, "Compacts soon" flag, buffer hatch turns red, solid Compact button |
| Session re-read cost | < 50% of session cost | ≥ 50% | — |
| Subagent | running (green dot) / done (hollow) | no update for ≥ 2 min while running: "no reply Xm" | — |
| Top status | LIVE green | — | — |

Quota thresholds (30/10), the 50% re-read rule and the 2-minute no-reply rule are fixed constants for now.

### Effective budget
`effective = limitTokens − autocompactBufferTokens`. Headline shows `used / effective until autocompact`; % for state rules uses the same denominator.

### Forecasts
- **Context**: from the last ≥ 3 model calls of the current conversation, take context size per call (`inputTokens + cacheReadTokens`) against step index; growth per step = slope (simple linear fit or average delta). Steps left = (effective − used) / growth. Show "~N steps"; hide when growth ≤ 0 or fewer than 3 calls. Reset after a compaction step.
- **Quota**: persist samples `{poolKey, window, remainingFraction, tMs}` to `$PLUGIN_DATA/quota-history.json` whenever the snapshot reads quota (dedupe unchanged values, keep 24h). Rate = drop in fraction over the trailing 60 minutes within the current reset window. Time-to-empty = remaining / rate. Show "runs out ~X · resets Y" only with ≥ 2 samples spanning ≥ 10 minutes and a positive rate; otherwise show "resets Y" only.

### Agents data
Uses `orchestrator.subagents` and `delegations` (task = `promptPreview`); add each subagent's `lastActivityMs` from `live-state.json` (`conversations[cid].updatedAtMs`) to drive the running/no-reply state. Clicking a row inspects that agent's context (existing behaviour) on the sidecar.

### Interaction and motion
- Compact now sends `/compact` to the active conversation (existing `triggerCompact`; hidden where the surface cannot send messages).
- Top 5 consumers: a disclosure with a drawn chevron (SVG), collapsed by default; remember the open state per viewer in localStorage (wrapped in try/catch).
- History: an in-panel view that replaces the main view, with a Back control; not a modal.
- Settings: keep the existing settings (language, quota display mode, warn/danger thresholds, banner mode) reachable from the top bar, restyled to the new system.
- Motion: one moment only. When the running model changes, the Running now block updates once with a short fade/slide (≤ 200ms, ease-out); everything else updates without animation. Respect `prefers-reduced-motion`.
- Tooltips: plain-language explanations stay (TH/EN) but without dotted underlines; trigger on a small drawn info icon or label hover, keyboard focusable.

### Surfaces
The same UI ships in the sidecar Side Panel and the MCP App (side pane "+" and global full page). At wide widths (global view) cap the content column (~480px) and centre it rather than stretching.

## Builder-check resolutions (Claude's calls, 2026-11-29)

1. **Theme signal.** Antigravity documents no sidecar theme API. Support all three signals, in this order: host CSS variables when present (already read via `var(--color-*, var(--background, …))`), `html.light` / `data-theme` classes, then `prefers-color-scheme`. Both palettes ship. The plan includes a manual check in Antigravity in light and dark (user toggles the app theme); probing host internals stays off-limits.
2. **Swarm and unresolvable delegations.** No new backend discovery. Agents with a resolvable conversation (`subagentRefs`) get live status; delegations without one (e.g. swarm workers) render as static rows from the delegation record (model, task, "status unknown"), not clickable.
3. **Alert denominator.** Switch `buildContextBreakdown` to the effective budget (`limitTokens − autocompactBuffer`) for `usedPct` and `alertLevel`, add `effectiveLimitTokens` to the payload, and update the existing test expectations. Only our own UI consumes this payload.
4. **Categories.** Fold the 8 backend buckets into 6 for the grid and legend: memory files into "System prompt & rules", MCP tools + MCP server instructions into "MCP". Cells sum to `usedTokens`. Zero-value categories stay in the legend, greyed.
5. **Quota forecast.** Forecast and "runs out before reset" amber apply to the **5h window only**. The weekly window shows % left and reset time; its colour follows the % thresholds only.
6. **Delegated by / row click.** Inside a subagent conversation show "Delegated by the main agent" plus the parent conversation title when it is already in the conversation list (no extra RPC). Clicking an agent row switches the in-panel Context to that agent (`agentId`, works on every surface); the sidecar additionally shows a small "Open chat" link (existing `toggleConversation`).
7. **Forecast unit.** Count model calls, not transcript steps. Copy reads "Autocompact in ~N replies at the current pace" (TH equivalent).

## Left to the builder
- Component breakdown and file structure under `ui/src/` (existing `HeaderBar`, `QuotaStrip`, `OrchestratorCard`, `ContextCard` may be replaced).
- Exact token values for light theme, tuned for contrast (≥ 4.5:1 body text).
- Phase phrase wording and TH translations (keep them short and plain).
- How the History view lays out its content.
- Grid behaviour for limits other than 512K (keep 128 cells; cell value = limit/128).
- Tests: unit tests for the two forecast functions and the state-rule mapping; keep the existing 16 passing.
