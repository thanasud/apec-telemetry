#!/usr/bin/env bash
set -euo pipefail

ROOT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
cd "$ROOT_DIR"

echo "==> Building UI bundle..."
npm run build

echo "==> Validating Antigravity plugin (--strict)..."
agy plugin validate --strict .

echo "==> Installing plugin locally..."
agy plugin install .

echo "==> Done! Open Antigravity App -> Customizations -> APEC Telemetry to inspect or toggle."
