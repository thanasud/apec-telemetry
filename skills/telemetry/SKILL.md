---
name: telemetry
description: >-
  Open the APEC Telemetry dashboard or inspect live Model Orchestrator state,
  Context Window breakdown, deferred MCP tool tokens, and quota usage. Use when
  the user invokes /telemetry or asks about usage, context window, or
  orchestrator model/effort tracking.
---

# APEC Telemetry

Use this skill when the user wants to view live usage, Context Window breakdown, or Model Orchestrator execution details.

## Actions

1. **Open the interactive dashboard:**
   - Call the `open_telemetry` MCP tool (which opens the **APEC Telemetry** side panel or full-page view in Antigravity App).
   - If the `apec-telemetry/telemetry` sidecar panel is enabled, you can also surface a direct sidecar toggle pill:
     `[APEC Telemetry](sidecar://apec-telemetry/telemetry/)`
2. **Summarize telemetry in chat:**
   - Read the structured summary returned by `open_telemetry` and present:
     - **Active Model & Effort** (plus Orchestrator Plan/Execute/Review work split and Cold-Cache handoff tax if orchestrated)
     - **Context Window** usage % and top token consumers
     - **Quota Pools** (5h and Weekly remaining % and reset timers)
