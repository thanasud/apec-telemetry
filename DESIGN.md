---
name: APEC Telemetry
description: A live side-panel timetable for Antigravity agent sessions — who is running, how full the context is, how much quota is left.
colors:
  ground: "#15171b"
  ink: "#ece6d6"
  ink-2: "#a8a293"
  rule: "#2c2f36"
  track: "#262930"
  empty: "#23262c"
  hatch: "#3a3d44"
  popover-bg: "#0f1114"
  popover-bg-light: "#181a1f"
  solid-ink: "#111111"
  warn: "#e0a526"
  danger: "#f0524a"
  phase-plan: "#5aa9e6"
  phase-execute: "#3fb27f"
  phase-review: "#b08be8"
  cat-messages: "#c9c2b0"
  cat-skills: "#4fb3a9"
  cat-system-tools: "#7b8fc9"
  cat-system-prompt-rules: "#a77fb8"
  cat-custom-agents: "#d8789a"
  cat-mcp: "#9aa86a"
  ground-light: "#f6f5f0"
  ink-light: "#181a1f"
  ink-2-light: "#57534a"
  rule-light: "#d8d4c9"
  track-light: "#e6e2d8"
  empty-light: "#cfcbc0"
  hatch-light: "#aba699"
  warn-light: "#8c5a00"
  danger-light: "#c42b23"
  phase-plan-light: "#1864ab"
  phase-execute-light: "#157347"
  phase-review-light: "#6f42c1"
  cat-messages-light: "#454139"
  cat-skills-light: "#217a72"
  cat-system-tools-light: "#445996"
  cat-system-prompt-rules-light: "#7c4d94"
  cat-custom-agents-light: "#a84266"
  cat-mcp-light: "#5f6e2d"
typography:
  display:
    fontFamily: "'Archivo Variable', 'Archivo', system-ui, -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif"
    fontSize: "24px"
    fontWeight: 800
    lineHeight: 1.12
    letterSpacing: "-0.01em"
  title:
    fontFamily: "'Archivo Variable', 'Archivo', system-ui, sans-serif"
    fontSize: "13px"
    fontWeight: 700
    lineHeight: 1.45
  body:
    fontFamily: "'Archivo Variable', 'Archivo', system-ui, sans-serif"
    fontSize: "13px"
    fontWeight: 400
    lineHeight: 1.45
  body-sm:
    fontFamily: "'Archivo Variable', 'Archivo', system-ui, sans-serif"
    fontSize: "12px"
    fontWeight: 400
    lineHeight: 1.45
  label:
    fontFamily: "'Archivo Variable', 'Archivo', system-ui, sans-serif"
    fontSize: "11px"
    fontWeight: 700
    lineHeight: 1.3
    letterSpacing: "0.06em"
    fontVariation: "'wdth' 75"
  brand:
    fontFamily: "'Archivo Variable', 'Archivo', system-ui, sans-serif"
    fontSize: "13px"
    fontWeight: 800
    letterSpacing: "0.08em"
    fontVariation: "'wdth' 75"
rounded:
  cell: "1px"
  flag: "3px"
  sm: "4px"
  full: "50%"
spacing:
  hair: "2px"
  xs: "6px"
  sm: "8px"
  md: "10px"
  lg: "14px"
  gutter: "16px"
components:
  button:
    backgroundColor: "transparent"
    textColor: "{colors.ink}"
    typography: "{typography.title}"
    rounded: "{rounded.sm}"
    padding: "4px 10px"
  button-hover:
    backgroundColor: "{colors.track}"
  button-warn:
    backgroundColor: "transparent"
    textColor: "{colors.warn}"
    rounded: "{rounded.sm}"
    padding: "4px 10px"
  button-danger-solid:
    backgroundColor: "{colors.danger}"
    textColor: "{colors.solid-ink}"
    rounded: "{rounded.sm}"
    padding: "4px 10px"
  icon-button:
    backgroundColor: "transparent"
    textColor: "{colors.ink-2}"
    typography: "{typography.label}"
    rounded: "{rounded.sm}"
    height: "26px"
    padding: "0 6px"
  icon-button-active:
    backgroundColor: "{colors.track}"
    textColor: "{colors.ink}"
  input:
    backgroundColor: "{colors.track}"
    textColor: "{colors.ink}"
    typography: "{typography.body}"
    rounded: "{rounded.sm}"
    padding: "6px 8px"
  state-flag-warn:
    backgroundColor: "{colors.warn}"
    textColor: "{colors.solid-ink}"
    typography: "{typography.label}"
    rounded: "{rounded.flag}"
    padding: "1px 6px"
  state-flag-danger:
    backgroundColor: "{colors.danger}"
    textColor: "{colors.solid-ink}"
    typography: "{typography.label}"
    rounded: "{rounded.flag}"
    padding: "1px 6px"
  quota-track:
    backgroundColor: "{colors.track}"
    rounded: "{rounded.sm}"
    height: "8px"
  popover:
    backgroundColor: "{colors.popover-bg}"
    textColor: "{colors.ink}"
    typography: "{typography.body-sm}"
    rounded: "{rounded.sm}"
    padding: "7px 10px"
---

# Design System: APEC Telemetry

## Overview

**Creative North Star: "The Printed Timetable"**

The panel reads like a station timetable printed on the host's own paper: one narrow column, hairline rules between sections, condensed uppercase labels set against tabular numerals, and nothing raised off the page. Every value sits on a ruled line where the eye expects it, so the two questions a developer brings mid-session — what is running, and how full is the context — are answered in a single downward glance.

Density is high but calm. Ground and ink are warm, slightly papery neutrals that defer to the host theme when it supplies its own variables. Colour carries meaning only: three phase hues name plan, execute and review; six muted category hues tell context consumers apart; amber and red appear only when something needs attention. The one moment of scale is the 24px model name under the "Running now" relay rail; everything else lives within 11–13px.

The system refuses the category default of a dark dashboard of nested cards, glows and neon accents. There are no cards, no shadows and no gradients other than the hatch pattern that marks the autocompact buffer.

**Key Characteristics:**
- One 480px-max column, 16px side gutter, sections separated by 1px hairline rules.
- Archivo Variable throughout; condensed (75% width) uppercase caps for labels, tabular numerals for every figure.
- Host-tinted ground and ink with full light and dark palettes.
- Meaningful colour only: phase hues, category hues, and reserved warn/danger.
- Data drawn as printed marks: a 16×8 counted cell grid, 8px ruled bars, small dots on a relay rail.

## Colors

A warm paper-and-ink neutral pair carries everything; saturated colour is spent only on phase identity, context categories and warnings. The frontmatter lists the dark palette (the default) and a `-light` sibling for each token that changes in light mode. Host variables (`--color-background-primary`, `--color-text-primary`, or `--background` / `--foreground`) override ground and ink when present.

### Primary
- **Execute Green** (phase-execute): the current-phase colour while executing, the LIVE status dot and label, and the default dot for a working subagent. The closest thing this system has to a primary.
- **Plan Blue** (phase-plan): planning phase on the relay rail and in history phase tags.
- **Review Violet** (phase-review): review phase.

### Secondary
- **Context category hues** (cat-messages, cat-skills, cat-system-tools, cat-system-prompt-rules, cat-custom-agents, cat-mcp): muted, evenly distinct hues used only for context-grid cells and their legend swatches. Messages is the near-ink parchment tone so the largest consumer never shouts.

### Tertiary
- **Signal Amber** (warn): approaching a threshold — quota fill, compact warning, stalled agent, warn flag and the warn-tinted hatch.
- **Signal Red** (danger): past the danger threshold — fill, flag, hatch and the solid "Compact now" button.

### Neutral
- **Night Ground / Paper Ground** (ground, ground-light): page background.
- **Parchment Ink / Carbon Ink** (ink, ink-light): primary text, quota fill at rest, focus ring, selection.
- **Faded Ink** (ink-2): secondary text, caps labels, relay rail line and arrow, muted values.
- **Hairline** (rule): every section divider, row divider, button and input stroke, scrollbar thumb.
- **Track** (track): quota track, input fill, button and icon-button hover fill.
- **Empty Cell** (empty) and **Hatch** (hatch): unused context cells and the diagonal autocompact-buffer stripe.
- **Popover Ground** (popover-bg, popover-bg-light): info-tip background; stays dark in both themes so tips read as a separate layer.
- **Solid Ink** (solid-ink): text on warn/danger fills.

### Named Rules
**The Reserved Signal Rule.** Amber and red mean "act or watch" and nothing else. They never decorate, never mark a phase, and never appear at rest.

**The Phase Owns the Hue Rule.** Blue, green and violet name plan, execute and review wherever those phases appear — relay dots, phase tags, subagent dots. No other element borrows them, except green for LIVE.

**The Host Paper Rule.** Ground and ink resolve through the host's theme variables first; the theme palette is only the fallback. Never hard-code a background on a section.

## Typography

**Display Font:** Archivo Variable (with Archivo, system-ui)
**Body Font:** Archivo Variable
**Label Font:** Archivo Variable at 75% width (`font-stretch: 75%`)

**Character:** One grotesque family doing two jobs: condensed, tracked uppercase caps act as the timetable's column headings, while the normal-width cut carries readable values. Thai text falls back to the system face through the same stack.

### Hierarchy
- **Display** (800, 24px, 1.12, -0.01em): the active model name in Running now. One per screen.
- **Title** (700, 13px): pool names, key-value values, context headline, bold values inside sentences.
- **Body** (400, 13px, 1.45): base text, fact rows, relay sub-line, inputs.
- **Body small** (400, 12px): legend rows, quota notes, agent rows, table rows, buttons, popovers.
- **Label** (700, 11px, 75% width, 0.06em, uppercase): section headings, fact keys, field labels, counts beside headings, phase tags and state flags (800 weight).
- **Brand** (800, 13px, 75% width, 0.08em, uppercase): the top-bar wordmark only.

### Named Rules
**The Tabular Figures Rule.** Every number that can change — tokens, percentages, counts, costs, times — is set with tabular numerals so live updates never jitter.

**The One Big Name Rule.** Only the running model's name is set large. Section titles stay at label size; hierarchy comes from rules and position, not from type scale.

## Layout

A single column, `max-width: 480px`, centred, designed for a 360–480px side panel. Sections are 16px from the side edges and open with 14px top padding; a section head is a baseline-aligned flex row with the label left and a count or action right, closed by a 1px rule and 6px of padding.

Inside sections, alignment is by small fixed grids rather than cards: facts use a 52px key column, agent rows a 10px dot column, quota rows `42px | bar | 56px`, the context legend a four-column `label value label value` grid, and the context map a 16-column cell grid with 2px gaps. The spacing rhythm is 2 / 6 / 8 / 10 / 14 / 16px. Long strings wrap with `overflow-wrap: anywhere` or clamp to two lines; nothing scrolls horizontally.

The first viewport at 420×900 shows the top bar, Running now, the whole Context block and the quota pools without scrolling. History replaces the main view behind a back-button subhead; Settings drops in below the top bar.

## Elevation & Depth

Flat. There are no shadows anywhere. Depth is expressed only by tonal fill (track behind bars and hover states) and by the info-tip popover, which sits on its own darker ground with a hairline border. Separation between content is always a 1px rule, never a raised surface.

### Named Rules
**The Hairline Not Card Rule.** Group content with a 1px rule and spacing. Do not wrap sections in bordered or shadowed boxes.

## Shapes

Small, squared-off corners: 1px on context cells and legend swatches, 3px on state flags, 4px on buttons, inputs, popovers and quota tracks/fills. Circles are reserved for status: relay dots (10px from, 14px current), agent dots (8px; outlined when done), and the 7px LIVE dot. The autocompact buffer is the one patterned shape: a 135° repeating stripe (2px mark, 3px gap) in hatch, amber or red by state.

## Components

### Buttons
Quiet, outlined, compact.
- **Shape:** gently squared (4px), 1px rule stroke, transparent fill, 4px 10px padding, 12px/700.
- **Hover:** track fill, stroke shifts to faded ink; 120ms colour transitions.
- **Warn:** amber stroke and text, used for the "Compact" suggestion at warn level.
- **Danger solid:** red fill with solid-ink text, used only for "Compact now" at danger level; hover drops to 0.9 opacity.
- **Disabled:** 0.45 opacity, not-allowed cursor.

### Icon Buttons
Top-bar controls (refresh, language toggle, settings): 26px tall, transparent with a transparent border, faded-ink icon or condensed caps text; hover and active states fill with track and turn ink, active adds a rule-coloured stroke. Icons are inline stroked SVG at 13px, 1.5–1.6px stroke, round caps.

### Text Links
Underlined (3px offset) ink at 12px/600 — "History", inspect actions. Hover fades to faded ink.

### Inputs / Fields
Track fill, 1px rule stroke, 4px radius, 6px 8px padding, 13px. Labels above in caps label style. Focus uses the global 2px ink outline at 2px offset.

### Status Flags
Inline uppercase chips after a value: 11px/800 condensed, 1px 6px padding, 3px radius, amber or red fill with solid-ink text. Only warn and danger variants exist.

### Relay Rail (signature)
An 18px rail beside "Running now": a 10px dot in the previous phase colour, a 2px faded-ink line ending in a small triangular arrow, and a 14px dot in the current phase colour. To its right: the hand-over sentence (12px faded ink with bold ink names), the 24px model name, and "effort · phase" with the phase in its own hue. A 180ms fade-up plays when the running step changes; it is removed under reduced motion.

### Context Cell Grid (signature)
128 cells in 16 columns, 13px tall, 2px gaps, 1px radius. Filled cells take their category hue in legend order; free cells are empty-coloured; the autocompact buffer is hatched and turns amber or red with the context state. The headline above reads "used / effective-limit until autocompact".

### Quota Bars
8px rounded track with an ink fill; the fill, value and note turn amber or red at threshold. Each pool is a bold name over 5H and WEEK rows.

### Info Tip
A small circled-i trigger after a section label; the popover is fixed, max 245px, popover ground, hairline border, 12px text, 100ms fade.

## Do's and Don'ts

### Do:
- **Do** separate every section and row with a 1px rule in the rule colour and let spacing (14px / 16px) do the rest.
- **Do** set every changing figure with tabular numerals.
- **Do** use condensed 11px uppercase caps (75% width, 0.06em) for section headings, fact keys and field labels.
- **Do** colour a phase by its own hue everywhere it appears, and keep amber and red for threshold states only.
- **Do** resolve ground and ink through host theme variables and keep both light and dark palettes in step.
- **Do** keep the running model name as the only 24px text on the screen.

### Don't:
- **Don't** wrap sections in cards, add drop shadows, or add glows or neon accents.
- **Don't** use amber or red for anything other than warn and danger states.
- **Don't** introduce new type sizes between 13px and 24px.
- **Don't** use emoji or text glyphs as icons; icons are inline stroked SVG.
- **Don't** load fonts or assets from the network at runtime; Archivo is bundled.
