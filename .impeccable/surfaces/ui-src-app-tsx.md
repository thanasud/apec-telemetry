---
version: 1
slug: "ui-src-app-tsx"
primary_target: "ui/src/App.tsx"
related_targets: ["sidecars/telemetry/sidecar.json"]
---

Scope: sidecar Side Panel (aux_pane, ~360-480px) and the shared MCP App surfaces. Mode: Operate.
Audience/job: developers running Antigravity agent sessions (author + public OSS users) glancing mid-session to learn which model runs now, who handed it the work, what it is doing, and how full context is. Spec: docs/superpowers/specs/2026-11-29-side-panel-redesign-design.md. Approved mockup: .impeccable/mocks/decision/assigned-v4.html.

## Direction contract

THESIS: The session reads like a printed timetable: the live relay (from → now) at the top, context as a counted grid, quotas as ruled bars. It refuses the category default of a dark dashboard of nested cards and neon accents.

OWN-WORLD: Host-tinted ground and ink, hairline rules, Archivo condensed caps labels with tabular numerals, two type sizes plus one 24px model name. Phase colours blue/green/purple; amber and red reserved for warnings only; context categories in muted distinct hues; hatched autocompact buffer.

STORY: The visitor sees who is working and on what, sees how much room is left before autocompact and before quota runs out, acts with Compact now when warned, and opens History only when investigating cost or loops.

FIRST VIEWPORT: Top bar with LIVE/IDLE; Running now relay rail (previous-phase dot → arrow → current-phase dot) beside "Handed over by…", 24px model name, effort · phase; Task and Doing rows; then Context headline, 128-cell grid, legend, forecast line. All visible without scrolling at 420x900.

FORM: Timetable, candidate 3 of 7 on the grounded list; seed: 11069739591ce85c.

FINISH: unreviewed and undocumented is unfinished; this build ends with the finish review, the verdict, DESIGN.md, and every shipping raster carrying its provenance
