# Product

<!-- impeccable:product-schema 1 -->

## Platform

web

## Users
Developers who run agent sessions in the Antigravity app (`agy`), including orchestrated runs where one model plans and another executes, plus subagents and swarm workers. Primary: the author's own daily use. Also public users who install the open-source (MIT) plugin from GitHub, so labels and terms must explain themselves without knowledge of the author's workflow.

They glance at the panel mid-session, while the agent works in the chat beside it, to answer two questions in about a second:
1. Which model (and effort) is running right now, and in which phase?
2. How full is the context window?

## Product Purpose
A live, local telemetry panel for Antigravity agent sessions: active model and effort per step, plan/execute/review handoffs, Context Window usage broken down by category, and quota pools. Success means the user never has to guess which model is working or be surprised by an autocompact or exhausted quota.

## Positioning
Reads Antigravity's own local transcripts, Language Server quota RPCs, and lifecycle hooks, so it can show per-step model handoffs and a Claude Code `/context`-style breakdown that the host app does not show. Fully local, no external telemetry.

## Operating Context
- Main surface: the sidecar Side Panel (`aux_pane`) beside the chat, roughly 360–480px wide, open all session long. Live updates arrive by long-polling every few seconds.
- Secondary surfaces: the `open_telemetry` MCP App (side pane "+" menu and full-page global view) share the same single-file UI (`dist/index.html`).
- The host supplies light or dark theme variables; the UI must work in both.
- Language: English (default) and Thai, switchable in the panel.

## Capabilities and Constraints
- Must stay visible without a click: active model + effort + phase, context fullness, quota pools (5h and weekly remaining, reset time), recent handoffs, context breakdown by category.
- Can move behind a tap or details view: session cost, cold-cache handoff tax, cache hit, speed/TTFT/thinking ratio, full handoff history, subagent tree, deferred MCP tool list.
- Settings: language, quota display (remaining vs used), compact warn/danger thresholds, inline banner mode (kept off on Antigravity v1.5.18 because of a host bug).
- Stack: React 19 + Vite 6, bundled into one HTML file (`vite-plugin-singlefile`); no external network assets at runtime.
- Sidecar cannot stream SSE; keep long-poll.

## Evidence on Hand
Live data from the author's sessions (e.g. 22 plan/execute handoffs in one session, Gemini pool at 23.9% 5h remaining, context 192K / 512K with a 33K autocompact buffer). No user research, testimonials, or benchmarks exist; do not invent them.

## Product Principles
1. The answer to "what's running and how full" is readable in one glance at the top of the panel.
2. Live state over history: recent activity is shown; full history is on demand.
3. Show the effective budget (until autocompact), not only the advertised maximum.
4. Every metric explains itself in plain words for a first-time user.
5. Zero model-token cost: the panel never adds tokens to the conversation.
