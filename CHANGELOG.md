# Changelog

All notable changes to this project will be documented in this file.

The format is based on [Keep a Changelog](https://keepachangelog.com/en/1.1.0/),
and this project adheres to [Semantic Versioning](https://semver.org/spec/v2.0.0.html).

## [Unreleased]

## [0.1.4] - 2026-12-02

### Fixed

- Antigravity 1.5.20 lists Carbon and Argon in the shared Gemini quota group's description, which made the panel show a fake third "Gemini 4 Carbon" pool. The shared group is now kept as one pool.
- Inline chat banner re-tested on Antigravity 1.5.20: still dropped by the host, so it stays locked off.

## [0.1.3] - 2026-11-30

### Added
- Live motion (chewing mascot, baton relay with flowing tokens and handoff animation, working line with shimmer and timer, context cursor), respects reduced motion.

### Fixed
- A session that ended without a Stop hook no longer stays LIVE forever: after 30 minutes with no hook events it shows as idle, unless the Language Server still reports it running.

## [0.1.2] - 2026-11-30

### Added
- In-panel update notice when a newer GitHub release is available, with a release-notes link, one-click copy of the update command (`agy plugin install https://github.com/thanasud/apec-telemetry`), per-version dismissal, and a daily check toggle in Settings.
- Direct install from the GitHub repository URL (`agy plugin install https://github.com/thanasud/apec-telemetry`).

### Changed
- Metrics & cost (session cost, cache hit, speed, thinking share, per-model work split) moved from History onto the main panel, under Quota.
- English is now the default language for new installs. A language you already picked is kept; switch any time with the EN/TH button.
- README: Windows confirmed working (fresh install of 0.1.1).
- Privacy section updated to disclose the once-a-day GitHub Releases version check (enabled by default, toggleable in Settings).

## [0.1.1] - 2026-11-29

### Changed
- New token-muncher logo and README banners.
- CI uses `actions/checkout` and `actions/setup-node` v7.
- Dependabot no longer opens semver-major npm upgrades; those are done by hand.

### Added
- README section on compatibility (tested setups) and known limitations.

## [0.1.0] - 2026-11-29

### Added
- **Side Panel redesign** (`ui/`, bundled to `dist/index.html`):
  - **Running now** relay showing the active model, effort, phase, handoff source, task instruction, and current activity (with idle state when stopped).
  - **Context** 128-cell category grid against the effective budget (`limit - autocompactBuffer`), autocompact forecast, **Compact now** action in warn/danger states, and collapsible Top 5 context consumers.
  - **Agents** section listing active/completed subagents and delegations with running/no-reply/done states and per-agent context inspection.
  - **Quota** bars for 5h and Weekly windows with 5h run-out forecast, reset countdowns, and amber/red warning thresholds.
  - **History** view with full handoff timeline, cost, speed, cache hit, thinking ratio, cold-cache events, deferred MCP tools, and subagent details.
  - Bilingual **Thai (default) and English** UI strings plus **light and dark** themes following host theme variables.
- **Core & Antigravity integration**:
  - **Orchestrator tracker** (`core/orchestrator-tracker.mjs`) for phase transitions, model/effort work split, delegation tracking, and cold-cache handoff tax.
  - **Context inspector** (`core/context-inspector.mjs`) for bucketed token breakdown, effective budget alerts, deferred MCP schema scanning, and top offenders.
  - **Quota collector** (`core/quota-collector.mjs`) and local Language Server client (`core/ls-client.mjs`) with 5h/Weekly normalization and local fallback.
  - **Lifecycle hooks** (`hooks/telemetry-hook.mjs`) for live state updates. The zero-token inline phase banner is built but locked off until Antigravity fixes `metadata.user_markdown` (broken on 1.5.18).
  - **MCP App** (`mcp/server.mjs`) exposing `open_telemetry`, `apec_get_telemetry`, and `apec_update_settings` as a full-page `global` view (the Side Panel itself is the sidecar).

[Unreleased]: https://github.com/thanasud/apec-telemetry/compare/v0.1.4...HEAD
[0.1.4]: https://github.com/thanasud/apec-telemetry/compare/v0.1.3...v0.1.4
[0.1.3]: https://github.com/thanasud/apec-telemetry/compare/v0.1.2...v0.1.3
[0.1.2]: https://github.com/thanasud/apec-telemetry/compare/v0.1.1...v0.1.2
[0.1.1]: https://github.com/thanasud/apec-telemetry/compare/v0.1.0...v0.1.1
[0.1.0]: https://github.com/thanasud/apec-telemetry/releases/tag/v0.1.0
