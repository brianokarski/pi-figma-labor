---
name: rightfont
description: Use when a Figma task names a font that isn't loaded, or loadFontAsync fails. Finds the font in RightFont through its MCP server, activates it temporarily (or from Google Fonts), makes the open Figma file pick it up, and never substitutes another font silently. Also use to turn fonts on or off for a Figma job.
---

# RightFont → Figma

Applies when the [RightFont](https://rightfontapp.com) MCP is connected (`rightfont`, local
server at `127.0.0.1:31127/mcp`). Big libraries keep most fonts off: a font named in a
prompt is usually installed but **inactive**, and `loadFontAsync()` fails. Never fall back
to Inter or any other font silently. Resolve it through the `rightfont` MCP first.

1. Check Figma first: `figma.listAvailableFontsAsync()`, match on `fontName.family`.
   If every needed style is there, skip to step 5.
2. Find it: `search_fonts({ query, families: true })`, then search again with the exact
   family as `query` (no `families`) to get each style's `ref`.
3. Turn it on: `activate_fonts({ font_refs: [...], permanent: false })`. Temporary only:
   permanent activations pile up across jobs. Activate only the styles you need.
   - Not in the library: `search_google_fonts`, then `add_google_font`.
   - Not anywhere: `find_alternatives`, offer the closest 2–3, and **stop and ask**.
4. Get Figma to see it. Verified 2026-12-18: RightFont activates instantly and Figma's
   font agent (`127.0.0.1:44950/figma/font-files`) lists the file within seconds, but
   the editor's font list (`listAvailableFontsAsync`, `loadFontAsync`) only refreshes
   on **mouse movement while Figma is the active app** (it then shows a "fonts
   installed" toast). No timer: it stayed stale for 5+ min untouched. Focus alone
   (`osascript activate`), events posted to Figma's pid, and a cursor wiggle while
   Figma is in the background all fail.
   → Activate every font the task needs **before** building, then run
   `skills/rightfont/scripts/figma-font-refresh` (bash, macOS). It brings Figma to the
   front, wiggles the cursor over its window, puts the cursor back and returns focus
   to the previous app (~1s). Verified twice; fonts appear within 3–6s.
   Then poll `listAvailableFontsAsync()` every 3s, each poll its own short
   `labor_run_script` (a loop inside one script times out at 60s). Run it once per
   batch, not once per font. If the fonts still aren't there after ~15s, run it once
   more, then ask the user to move the mouse over Figma. The binary isn't committed;
   if it's missing, build it once in that folder:
   `swiftc -O figma-font-refresh.swift -o figma-font-refresh`. Moving the cursor
   needs Accessibility permission for the terminal or app running the agent.
5. `loadFontAsync()` each style, then build.

Family names must match exactly what Figma lists (e.g. `00 Wagram Display Non-Commercial`,
not `Wagram`). Use RightFont's `family` and `style` fields as-is.

## Cleanup

- When the job is done, turn off what you activated: `list_active_fonts({ temporary: true })`, then `deactivate_fonts({ font_refs })` with the refs you activated. Leave anything you didn't turn on yourself
