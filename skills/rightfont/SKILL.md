---
name: rightfont
description: Use when a Figma task names a font that isn't loaded, or loadFontAsync fails, or asks to iterate on layouts with a typeface or a RightFont set ("try these layouts in ABC Arizona", "use every font in my Greatest Hits set"). Finds the font in RightFont through its MCP server, activates it temporarily (or from Google Fonts), makes the open Figma file pick it up, and never substitutes another font silently. Also use to turn fonts on or off for a Figma job.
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

## Type exploration: "iterate on these layouts with…"

For prompts like "iterate on these layouts using ABC Arizona" or "…with every typeface in my
Greatest Hits set". Each typeface gets a row of copies of the layouts, with every text range
switched to the closest style (weight + italic) in that typeface. Size, spacing and colour stay.

1. **Layouts:** the user's selection (Labor `figma.currentPage.selection`), or named frames.
   Nothing selected → ask.
2. **Typefaces:**
   - A family name: `search_fonts({ query, families: true })`, then search again without
     `families` for each style's `ref`. Skip the `… Variable` duplicates unless asked.
   - A RightFont set: `list_libraries` for the path (e.g. `★ Picks/Greatest Hits`), then
     `activate_fonts({ font_set, permanent: false })` turns the whole set on in one call.
     `list_font_set_fonts` gives the family names.
   - A tag: `activate_fonts({ tag, permanent: false })`.
   - More than ~30 rows (a superfamily counts once per sub-family): list them and ask which.
   - **Check character coverage:** `get_font_info` on one style per family. `glyph_count`
     under ~95 can't set basic Latin (A–Z, a–z, 0–9, punctuation): missing characters
     render **blank**, with no error. Hand-drawn and display faces are often like this
     (tested: 44–71 glyphs, rows came out mostly empty). Tell the user which families are
     partial and ask: skip them, or include them for headlines only.
   - Watch for name clashes: a family name can match a system font too (a "Kai" row
     rendered as a different, system Kai). Compare `sources` from `search_fonts`.
3. **Activate + refresh** as in the steps above, one batch, then wait until
   `listAvailableFontsAsync()` lists every family.
4. **Warm up, one family per call:** run `scripts/type-iterate.js` with `warmOnly: true`.
   Figma sometimes takes 5–60s to load a local font and freezes the plugin meanwhile, so a
   call can hit Labor's 60s timeout. Just repeat it; the load finishes inside Figma and is
   cached. Give up on a family after 3 tries and say so.
5. **Build:** run `scripts/type-iterate.js` once with all families (batches of ~8 with
   `into: <frame id>` for big sets). It returns per row: `swaps`, `fails`, and `approx`.
6. **Check the picture, not just the numbers:** `swaps` counts ranges set, not glyphs drawn.
   Screenshot the result frame and look for blank or broken rows before reporting.
7. **Report:** rows with `approx > 0` don't have a matching weight or italic, so they flatten
   the hierarchy (one-style display faces). Say which. Screenshot the result frame.

Run the script by reading the file and sending it through `labor_run_script` with one line
before it: `const ARGS = { families: ["ABC Arizona"], title: "ABC Arizona" };`. Other options
are documented at the top of the file. Tested 2026-12-18: ABC Arizona (5 sub-families) and a
16-row set rendered in under 1s once warm.

## Cleanup

- When the job is done, turn off what you activated: `list_active_fonts({ temporary: true })`, then `deactivate_fonts({ font_refs })` with the refs you activated. Leave anything you didn't turn on yourself
