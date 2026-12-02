<p align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="docs/images/banner-dark.png">
    <img src="docs/images/banner-light.png" alt="APEC Telemetry: see which model is running, who handed it the work, and how full your context is. Live, local, zero tokens." width="860">
  </picture>
</p>

<p align="center">
  <a href="https://github.com/thanasud/apec-telemetry/actions/workflows/ci.yml"><img src="https://github.com/thanasud/apec-telemetry/actions/workflows/ci.yml/badge.svg" alt="CI"></a>
  <img src="https://img.shields.io/badge/version-0.1.4-ece6d6?labelColor=15171b" alt="Version 0.1.4">
  <img src="https://img.shields.io/badge/Antigravity-plugin-e0a526?labelColor=15171b" alt="Antigravity plugin">
  <img src="https://img.shields.io/badge/node-%E2%89%A522-3fb27f?labelColor=15171b" alt="Node 22 or newer">
  <a href="LICENSE"><img src="https://img.shields.io/badge/license-MIT-5aa9e6?labelColor=15171b" alt="MIT license"></a>
</p>

**APEC Telemetry** is a live Side Panel for [Google Antigravity](https://antigravity.google) agent sessions. It answers the two questions you have mid-session, at a glance: **which model is running right now** (and who handed it the work), and **how full is the context window**. It also shows quota pools, subagents, and the full handoff history, using only Antigravity's official plugin APIs. It is fully local and adds **zero tokens** to your conversation.

<p align="center">
  <img src="docs/images/panel-live.gif" alt="Animated APEC Telemetry panel: tokens flow down the relay line into the running model, a baton spins down when Gemini 4 Neon hands the work to Gemini 4 Hydrogen and back, and the token-muncher mascot chews. Example data." width="420">
  <br>
  <sub>While a model works: tokens flow to the running model, a baton passes on every handoff, and the mascot keeps chewing.</sub>
</p>

<p align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="docs/images/panel-dark.png">
    <img src="docs/images/panel-light.png" alt="The APEC Telemetry Side Panel near its limits: Running now relay, a red context grid with Compact now, three subagents, and a red Gemini 5h quota bar. Example data." width="420">
  </picture>
  <br>
  <sub>The full panel near its limits. Example data; your panel follows the Antigravity theme.</sub>
</p>

## What you see

| Section | What it tells you |
|---|---|
| **Running now** | The active model and effort, who handed it the work (the planner, you, or a parent agent), the task it received, and the tool it is running. |
| **Context** | A 128-cell grid of what fills the window (messages, skills, tools, prompt and rules, agents, MCP), measured against the real budget **until autocompact**, plus a forecast ("autocompact in ~N replies") and a **Compact now** button when it gets tight. |
| **Agents working** | Subagents and swarm workers with their model, task, and status: running, no reply, done. Only shown while agents exist. |
| **Quota** | 5-hour and weekly bars for each pool, reset times, and a "runs out in ~X" forecast for the 5-hour window. |
| **Metrics & cost** | Session cost, cache hit, speed (tokens/s, time to first token), thinking share, and calls and cost per model and effort. |
| **History** | Every plan → execute handoff (newest first), the cold-cache tax of switching models, subagent details, and deferred MCP tools. |

Amber means "getting close" and red means "act now", for quota, context and switching cost alike. Phase colours (Plan blue, Execute green, Review purple) never use those two colours. The UI comes in English and Thai, light and dark.

## Install

Requires the Antigravity app with the `agy` CLI.

```bash
agy plugin install https://github.com/thanasud/apec-telemetry
```

Then in Antigravity:

- Open **Plugins → APEC Telemetry** in the side pane for the live panel, or from the left sidebar for the full-page view.
- Or type `/telemetry` in chat.

### Updating

The panel shows a notice when a new release is out. Update by running the same install command:

```bash
agy plugin install https://github.com/thanasud/apec-telemetry
```

Antigravity may also update it for you automatically.

### From source

For contributors who want to run or modify a local checkout:

```bash
git clone https://github.com/thanasud/apec-telemetry.git
cd apec-telemetry
agy plugin validate --strict .
agy plugin install .
```

The UI is pre-built in `dist/index.html`, so no `npm install` is needed to run the plugin. After changing the UI, `./scripts/install-local.sh` rebuilds, validates and reinstalls in one go (run `npm ci` first).

## Compatibility and known limitations

This is an early release, tested on macOS and Windows so far. Reports from other setups are very welcome: please [open an issue](https://github.com/thanasud/apec-telemetry/issues/new/choose).

| | Status |
|---|---|
| macOS, Antigravity 1.5.18–1.5.20 | Tested daily by the author |
| Windows | Fresh install of v0.1.1 tested and working |
| Linux | Not tested yet. Antigravity's data paths or Language Server discovery may differ. |
| Gemini models (incl. orchestrated plan → execute) | Tested |
| Claude and GPT models in Antigravity | Tracked, but cost shows only for models with a built-in reference price |

Known limitations:

- **Inline chat banner is locked off.** Antigravity (still on 1.5.20) drops `metadata.user_markdown`. The setting unlocks once Antigravity fixes it.
- **The quota forecast needs history.** "Runs out in ~X" appears after about 10 minutes of samples. Until then you see only the reset time.
- **Reload after edits.** Antigravity caches the sidecar, so after changing `core/` or `sidecars/`, toggle the plugin off and on.
- **The context breakdown is an estimate.** Category sizes are scaled to the exact token total the model reports, so the total is exact but the split is approximate.

## Privacy and the zero-token promise

- **Local only.** It reads Antigravity's local transcripts, the local Language Server's quota RPCs, and local MCP and skill definitions. No analytics are collected; the only network call is a once-a-day version check to GitHub's public releases API, which you can turn off in Settings.
- **No tokens.** The panel runs beside the chat as a sidecar. The tools the UI calls for itself are hidden from the model (`visibility: ["app"]`).
- **Inline chat banner:** a per-step banner inside the chat is built but **locked off**. Antigravity (still on 1.5.20) drops `metadata.user_markdown`, so it waits for a host fix.

## How it works

```text
apec-telemetry/
├── plugin.json · hooks.json · mcp_config.json   Antigravity plugin manifest and wiring
├── core/                      Zero-dependency Node ESM engine
│   ├── telemetry-service.mjs    builds one snapshot for every surface
│   ├── orchestrator-tracker.mjs phases, handoffs, work split, cold-cache tax
│   ├── context-inspector.mjs    category breakdown, effective budget, top consumers
│   ├── forecast.mjs             autocompact and quota run-out forecasts
│   ├── alerts.mjs               the amber/red rules in one place
│   ├── quota-collector.mjs      5h / weekly pools from the local Language Server
│   └── quota-history.mjs        rolling samples behind the quota forecast
├── hooks/telemetry-hook.mjs   lifecycle hooks that keep live state fresh
├── sidecars/telemetry/        the Side Panel server (long-poll, no SSE)
├── mcp/server.mjs             MCP App for the full-page view
├── ui/                        React 19 + TypeScript + Vite source
└── dist/index.html            the single-file UI that ships
```

The design system lives in [DESIGN.md](DESIGN.md), and the product brief in [PRODUCT.md](PRODUCT.md).

## Develop

```bash
npm ci               # dev dependencies only (React, TypeScript, Vite)
npm test             # node --test
npm run build        # typecheck and bundle ui/ into dist/index.html
npm run dev:server   # preview with your real data at http://127.0.0.1:4319
npm run validate     # agy plugin validate --strict .
```

After editing `core/` or `sidecars/`, toggle the plugin off and on in Antigravity, because the sidecar caches its imports. See [CONTRIBUTING.md](CONTRIBUTING.md) for commit style and the PR checklist. Report security issues as described in [SECURITY.md](SECURITY.md). Changes are listed in [CHANGELOG.md](CHANGELOG.md).

## ภาษาไทย

**APEC Telemetry** เป็น Side Panel สำหรับ Google Antigravity ที่ตอบสองคำถามระหว่างทำงานได้ในแวบเดียว: **ตอนนี้โมเดลไหนทำงานอยู่** (ใครส่งงานมา กำลังทำอะไร) และ **Context เต็มแค่ไหนแล้ว** นอกจากนั้นยังแสดงโควต้า 5 ชั่วโมงและรายสัปดาห์พร้อมคาดการณ์เวลาหมด, subagent ที่กำลังทำงาน และประวัติการส่งต่องานทั้งหมด ทำงานในเครื่องเท่านั้น และไม่เพิ่ม token ในแชทเลย สลับภาษาไทยและอังกฤษได้ในตัว panel

## License

[MIT](LICENSE) © 2026 Thanasud
