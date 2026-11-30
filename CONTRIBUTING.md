# Contributing to APEC Telemetry

Thank you for your interest in contributing to **APEC Telemetry**. This project is MIT-licensed and built using official Antigravity Plugin APIs with zero runtime dependencies.

Please also read our [Code of Conduct](CODE_OF_CONDUCT.md) and [Security Policy](SECURITY.md).

## Prerequisites

- **Node.js** `>= 22`
- **Antigravity CLI (`agy`)** for strict plugin manifest and structure validation

## Setup

```bash
npm ci
```

## Development Scripts

- `npm run build` — Type-checks (`tsc --noEmit`) and bundles `ui/` into the self-contained single-file `dist/index.html`.
- `npm test` — Runs the `node:test` unit and integration suite (`tests/*.test.mjs`). Set `APEC_DISABLE_UPDATE_CHECK=1` to disable the daily GitHub Releases version check during tests or local development.
- `npm run dev:server` — Starts the standalone preview server on port `4319` (`http://127.0.0.1:4319`; set `APEC_DISABLE_UPDATE_CHECK=1` to run completely offline).
- `agy plugin validate --strict .` — Validates the Antigravity plugin layout, manifest, hooks, MCP config, and sidecar definition.

> **Important:** `dist/index.html` is the shipped plugin runtime and must be kept up to date and committed whenever `ui/` changes.

## Running Locally in Antigravity

1. Symlink the repository into your local Antigravity plugins directory:

   ```bash
   ln -s "$(pwd)" ~/.gemini/config/plugins/apec-telemetry
   ```

2. Run `agy plugin validate --strict .` to verify the plugin passes strict checks.
3. After editing `core/*.mjs` or anything under `sidecars/`, toggle the **APEC Telemetry** plugin **off and back on** in Antigravity so the sidecar reloads cached ES module imports.

## Commit & Branch Conventions

### Branch Naming

Use short descriptive branch names prefixed by type:

- `feat/<short-description>`
- `fix/<short-description>`
- `docs/<short-description>`
- `refactor/<short-description>`
- `test/<short-description>`
- `chore/<short-description>`
- `ci/<short-description>`

### Conventional Commits

Write commit messages following [Conventional Commits](https://www.conventionalcommits.org/):

- `feat: add 5h quota run-out forecast`
- `fix: handle missing subagent conversation ref`
- `docs: clarify sidecar reload step in contributing guide`
- `refactor: simplify context cell bucketing helper`
- `test: add unit tests for autocompact forecast`
- `chore: update ignore rules for local mocks`
- `ci: verify dist/index.html matches ui source`

## Pull Request Checklist

Before opening a pull request, make sure:

- [ ] `npm test` passes with no failures.
- [ ] `npm run build` succeeds, and `dist/index.html` is committed if `ui/` changed.
- [ ] `agy plugin validate --strict .` passes cleanly.
- [ ] For any UI changes, screenshots are attached showing both **light and dark** themes at **420px** width.
- [ ] All user-facing UI strings are updated in both **Thai (TH)** and **English (EN)**.

## Privacy Rule for Screenshots & Logs

**Never commit or attach screenshots, fixtures, or logs that expose real conversation content, local file paths (such as usernames/home directories), or email addresses.** Redact or use synthetic dev data before sharing.
