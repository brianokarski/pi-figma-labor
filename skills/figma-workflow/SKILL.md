---
name: figma-workflow
description: Use for any Figma job bigger than a single edit, when both Labor and Figma's remote MCP (use_figma, get_comments, save_file_version, search_design_system…) are available. Decides which tool does each step, hands work between them by node ID, and runs end-to-end processes - new design from a brief, fixing review comments, building with team library components, design-to-code handoff, moodboards, and diagrams.
---

# Figma workflow: Labor + Figma's MCP

Two tools edit the same file. They split by **where they run**, not by what they can draw.

- **Labor** runs inside the Figma app on this Mac, in the file that's open. It sees the
  live selection and page, local fonts (RightFont), local files and other local tools.
  Calls take milliseconds.
- **Figma's MCP** runs on Figma's servers against a headless copy of the file. It reaches
  what lives in Figma the service: files that aren't open, comments, version history,
  team libraries, Code Connect, Figma AI. Calls take ~10s.

Tested side by side 2026-12-18. Both handle batch edits (500 layers), page switching,
FigJam and Slides.

If Figma's MCP tools aren't available (pi has none by default), run the Labor steps and
skip the MCP ones; say which steps were skipped.

## Who does what

| Job | Tool | Why |
| --- | ---- | --- |
| Anything with the user's selection or current page | Labor | MCP sees no selection, and keeps its own current page |
| Text in a font from this Mac (RightFont, local installs) | Labor + `rightfont` skill | MCP only loads Figma's cloud fonts; it can't even edit text already set in a local font |
| Fast iteration, many small edits | Labor | ms per call vs ~10s |
| Local images, Eagle references, moodboards | Labor + `moodboard` | MCP needs uploads first |
| Create a file, or work on a file that isn't open | MCP `create_new_file`, `use_figma` | Labor needs the file open with the plugin running |
| Comments | MCP `get_comments`, `set_comment_resolved_state` | Plugins can't access comments |
| Checkpoints and rollback | MCP `save_file_version`, `create_branch` | Plugins can't touch version history |
| Find team library components, variables, styles | MCP `search_design_system`, `get_libraries` | Plugins can't search components across libraries; they can only import one by its key |
| Design → code, Code Connect | MCP `get_design_context`, `get_code_connect_map`, `add_code_connect_map` | Server-side features |
| Screenshot for verification | MCP `get_screenshot`, else Labor zoom + inspect | Either works |
| Text-only image generation | MCP `generate_image` (**costs Figma AI credits, ask first**) or local models + Labor | Local models also take reference images and go to 4K |
| FigJam diagram from Mermaid | MCP `generate_diagram`, then Labor to restyle | |
| HTML → Figma, MP4 export, shaders, Weave | MCP | No Labor equivalent |

## Handoff rules

- **Node IDs match across both tools** (verified). Resolve the target with one tool, pass
  the ID to the other. Typical: Labor reads `figma.currentPage.selection`, MCP acts on those IDs.
- **Edits show up in both straight away**: MCP changes appear live in the open file, and
  MCP sees Labor's nodes. No sync step.
- **File key ↔ open file.** MCP needs a `fileKey` (from the URL `figma.com/design/<key>/…`).
  Labor needs the file open: `open "figma://file/<key>"` opens it in the desktop app, then
  the user runs Plugins → Labor (or Quick Actions → "Labor"). Confirm with
  `labor_list_files` and `labor_use_file`.
- **Fonts first.** Before any step that touches text, check its fonts. If a font is local,
  every step touching that text goes through Labor. Never let MCP fall back to another font.
- **Checkpoint before big edits.** Labor's undo is shared with the user and anyone else in
  the file. Call MCP `save_file_version` before batch or destructive work, so there's a
  clean version to restore.
- **Paid tools ask first.** `generate_image`, `generate_vector_illustration` and other Figma
  AI tools use the file plan's credits. Ask before calling them, and say afterwards
  that credits were used.
- Call MCP `create_session` once per task before the first MCP file call, and pass its
  `sessionId` on later calls.

## Processes

### 1. New design from a brief

1. MCP `create_new_file` (or take the user's file key). `create_session`.
2. Open it for Labor (see Handoff rules).
3. MCP `search_design_system` for components, variables and styles to reuse. Note their keys.
4. `rightfont` skill: activate every font the brief names, in one batch.
5. Labor: build (`figma-create`). Import library components by key
   (`figma.importComponentByKeyAsync`), bind variables, set type.
6. MCP `save_file_version` ("First pass").
7. Verify: MCP `get_screenshot` per screen, fix with Labor, screenshot once more.

### 2. Fix review comments

1. MCP `get_comments`. Group them by node.
2. MCP `save_file_version` ("Before comment fixes").
3. For each comment: Labor selects and zooms to the node, makes the fix (fonts via
   `rightfont` if needed). Unclear comments: list them and ask; don't guess.
4. MCP `set_comment_resolved_state` only for comments actually fixed. Leave the rest open.
5. MCP `save_file_version` ("Comment fixes"), then report fixed vs. still open.

### 3. "Fix what I've selected"

1. Labor: read selection and current page. Nothing selected → ask.
2. Labor does the edit. Use MCP only if the fix needs a library component
   (`search_design_system`) or a server feature.
3. Verify with a screenshot of the selection.

### 4. Build with team library components

1. MCP `get_libraries` and `search_design_system` → component and style keys.
2. Labor: `importComponentByKeyAsync` / `importStyleByKeyAsync`, then place and override.
3. If an import fails, the library may not be published or shared with this file's team:
   tell the user which one. Don't rebuild the component by hand.

### 5. Design → code handoff

1. Labor: confirm the frames to hand off (selection or names).
2. MCP `get_design_context` + `get_variable_defs` per frame. `get_code_connect_map` for
   components that already have code.
3. Missing mappings: `get_code_connect_suggestions`, confirm with the user, then
   `send_code_connect_mappings`.
4. MCP `download_assets` for icons and images.

### 6. Moodboard or image-led layout

1. References on disk: Labor + `moodboard` skill.
2. New images: local models (Krea, Nano Banana) when there are references or you need over
   2048px; MCP `generate_image` for quick text-only options, after asking about credits.
3. Labor arranges, MCP `save_file_version`.

### 7. Type exploration ("iterate on these layouts with X")

1. Labor: read the selected layouts.
2. `rightfont` skill, Type exploration section: activate the family or set, refresh Figma,
   warm up, run `type-iterate.js`. Figma's MCP can't do this step: it has no local fonts.
3. MCP `save_file_version` ("Type exploration: X"), then `get_screenshot` of the result.

### 8. Diagrams and workshops (FigJam)

1. MCP `generate_diagram` from Mermaid for flowcharts, sequences, gantt charts and ERDs.
2. Labor (`figjam-create`) to restyle, add stickies and sections, regroup.

## Finish

- Every MCP call that edited: ended with a `save_file_version` if the job was big
- Fonts that `rightfont` activated: turned off again
- Report what each tool did, any skipped MCP steps, and any Figma AI credits used
