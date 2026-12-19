> Made @ Shopify

# pi-figma-labor

Connects [pi-coding-agent](https://github.com/badlogic/pi-mono) to Figma.

- Uses WS connection via local bridge that comes with pi extension
- Uses [Figma plugin API](https://developers.figma.com/docs/plugins/api/api-reference/), so you can do everything it allows
- Uses [Figma MCP](https://help.figma.com/hc/en-us/articles/32132100833559-Guide-to-the-Figma-MCP-server) for screenshots and design context if available

```
↓ pi
↓ Bridge server (HTTP)
↓ WebSocket
↓ Figma plugin
↓ Plugin API
. Figma canvas
```

> Fork of [mkaralevich/pi-figma-labor](https://github.com/mkaralevich/pi-figma-labor) with **Claude Code support**, **RightFont font activation** and a **moodboard skill** (a Labor take on [Moodboard 3000](https://github.com/ptnza/Moodboard-3000) by [@ptnza](https://github.com/ptnza)).

## Install

### pi

```
pi install https://github.com/brianokarski/pi-figma-labor
```

### Claude Code

This repo is its own plugin marketplace (it isn't listed in Anthropic's directory). Inside Claude Code:

```
/plugin marketplace add brianokarski/pi-figma-labor
/plugin install figma-labor@pi-figma-labor
```

Or from a shell, in one step:

```
claude plugin install figma-labor --marketplace brianokarski/pi-figma-labor
```

Claude Code runs the same extension through a small MCP server (`claude/dist/labor-mcp.mjs`): the same `labor_*` tools, the same bridge, the same skills, and the Labor guide (`extensions/prompt.md`) as the server's instructions. When the Figma desktop MCP is enabled, its tools are proxied too, like in pi. Requires Node 20+.

pi and Claude Code share one bridge on `127.0.0.1:3846`. Open the plugin in several Figma files to give each agent its own file.

## Use

- Bridge auto-starts when pi (or Claude Code) launches
- Import the Figma plugin once: Figma desktop → **Plugins → Development → Import plugin from manifest…** → pick `figma-plugin/manifest.json` from this repo
- Open it in Figma Design, FigJam, or Slides: **Plugins → Development → Labor**, and keep its window open
- Ask your agent to do things

`figma-plugin/` is the Labor plugin from [mkaralevich/figma-labor](https://github.com/mkaralevich/figma-labor) (`plugin/`), with its own local ID so it doesn't depend on a published Community plugin.

Extension includes **Desktop Figma MCP**. To enable:

1. Open design file
2. Switch to Dev Mode
3. Inspect panel → MCP server → Enable desktop MCP server

Port defaults to the one in the [official docs](https://developers.figma.com/docs/figma-mcp-server/local-server-installation/). To override:

```sh
FIGMA_MCP_PORT=3845 pi
```

### Commands

| Command              | Description                                           |
| -------------------- | ----------------------------------------------------- |
| `/figma-labor-start` | Start bridge server manually                          |
| `/figma-labor-stop`  | Stop bridge server manually                           |
| `/figma-labor`       | Show bridge status and connected Figma files          |
| `/figma-mcp`         | Show Figma MCP server status and list available tools |

### Footer status

```text
<nothing>     bridge (your local server) is not running
labor ◌ ◌     bridge running, but plugin and MCP are not working
labor ◌ M     MCP working (Figma is open and MCP is enabled)
labor P M     plugin is running and MCP is working
labor P2 M    plugin is open in 2 files
```

### Multiple files

Open _Labor_ in several files and run one agent per file. The bridge keeps a connection per file, and each agent (subagents included) targets one:

- `labor_list_files` lists the connected files; `labor_use_file` picks one by name or connection id
- With a single file connected, an agent's first Labor call pins it to that file, so a file opened later can't redirect its writes
- With several files connected and none picked, Labor tools refuse instead of guessing
- Agents in the same file share its undo history, selection, and viewport
- The desktop Figma MCP may describe the file in the active tab rather than the agent's target

## MCP ↔ Labor

MCP tools are preferred for reading. If MCP is unavailable, Labor will use Figma API equivalent.

| MCP tool             | labor equivalent                                                  |
| -------------------- | ----------------------------------------------------------------- |
| `get_screenshot`     | `labor_zoom_to_node` + manual inspect                             |
| `get_design_context` | `labor_get_node_full` + `labor_get_children` + `labor_run_script` |
| `get_metadata`       | `labor_get_children` + `labor_run_script`                         |
| `get_variable_defs`  | `labor_run_script`                                                |

### Labor vs Figma's remote MCP (`use_figma`)

Figma's own MCP can now edit files too. Tested side by side on 2026-12-18:

| Task | Figma MCP | Labor |
| ---- | --------- | ----- |
| Build 3 pages and 520 layers | ✓ | ✓ |
| Rename 500 layers | ✓ ~11s per call | ✓ ~0.1s |
| Build on another page | ✓ | ✓ |
| FigJam and Slides edits | ✓ | ✓ |
| Use a font from your Mac (e.g. turned on in RightFont) | ✗ cloud fonts only, can't even edit text set in a local font | ✓ |
| See your selection and current page | ✗ runs in its own headless copy | ✓ |

Use Figma's MCP when you want no setup or its AI tools (image generation, HTML → Figma). Use Labor for
local fonts, live selection, fast iteration, and anything that combines Figma with other tools on your machine.


## Available tools

| Tool                              | Description                                                    |
| --------------------------------- | -------------------------------------------------------------- |
| `labor_get_selection`             | Get currently selected nodes                                   |
| `labor_get_node`                  | Get a node by ID                                               |
| `labor_get_node_full`             | Get a node with all layout and constraint properties           |
| `labor_get_children`              | List children of a node                                        |
| `labor_get_component_props`       | Get component variant definitions                              |
| `labor_get_component_set_summary` | Get a component set summary                                    |
| `labor_reorder_variant_options`   | Reorder variant options on a component set                     |
| `labor_create_component_set`      | Combine components into a component set                        |
| `labor_update_properties`         | Change generic and supported native product properties         |
| `labor_update_table`              | Insert, remove, move, or resize FigJam table rows and columns  |
| `labor_resize_node`               | Resize a node                                                  |
| `labor_scale_node`                | Scale a node proportionally like Figma Scale tool              |
| `labor_clone_node`                | Clone a node                                                   |
| `labor_update_fills`              | Change fill colors (r/g/b/a, 0–1 range)                        |
| `labor_update_text`               | Change text on standard or native text-bearing nodes           |
| `labor_set_layout`                | Set auto-layout direction, alignment, sizing, padding, spacing |
| `labor_create_node`               | Create standard, FigJam-native, or Slides-native nodes         |
| `labor_create_instance`           | Create an instance of a component                              |
| `labor_delete_node`               | Delete a node                                                  |
| `labor_move_node`                 | Move a node to a different parent                              |
| `labor_select_node`               | Select a node and zoom to it                                   |
| `labor_zoom_to_node`              | Zoom the viewport to a node without selecting it               |
| `labor_detach_instance`           | Detach a component instance into a plain frame                 |
| `labor_run_script`                | Run arbitrary JavaScript in the Figma plugin context           |
| `labor_undo`                      | Undo the last operation                                        |
| `labor_list_files`                | List connected Figma files and this agent's target             |
| `labor_use_file`                  | Point this agent's Labor tools at one connected file           |

Tools are registered when the desktop MCP server is enabled. `/figma-mcp` to see available tools.

### Product support

| Capability                                 | Design       | FigJam                                         | Slides                                         |
| ------------------------------------------ | ------------ | ---------------------------------------------- | ---------------------------------------------- |
| Local selection, reads, writes, zoom, undo | ✓            | ✓                                              | ✓                                              |
| Native product nodes                       | Design nodes | Stickies, shapes, connectors, tables, sections | Slides, rows, slide content                    |
| Components, variants, styles, variables    | ✓            | —                                              | —                                              |
| MCP `get_figjam`                           | —            | ✓                                              | —                                              |
| Desktop MCP screenshots                    | ✓            | ✓                                              | Runtime-dependent; local verification fallback |


## Available skills

| Skill                 | Description                                                        |
| --------------------- | ------------------------------------------------------------------ |
| `figma-create`        | Create, clone, compose, and insert UI in Figma                     |
| `figjam-create`       | Create and edit native FigJam board content                        |
| `figma-slides-create` | Create slides, rows, focused-slide content, grids, and transitions |
| `figma-design-system` | Work with variables, tokens, components, variants, and styles      |
| `figma-select`        | Find, inspect, extract, and batch-select Figma nodes               |
| `figma-prototype`     | (WIP) Prototype flows, reactions, transitions, and start points    |

## Fork-only skills

Not in [upstream](https://github.com/mkaralevich/pi-figma-labor); added in this fork.

| Skill       | Description |
| ----------- | ----------- |
| `moodboard` | Arrange selected images into a moodboard without cropping (justified rows, masonry, contain). Based on [Moodboard 3000](https://github.com/ptnza/Moodboard-3000) by [@ptnza](https://github.com/ptnza). See [Moodboards](#moodboards) |
| `rightfont` | Turn on fonts a task names through the [RightFont](https://rightfontapp.com) MCP and make the open Figma file pick them up, instead of falling back to Inter. Also iterates layouts across a typeface or a whole RightFont set ("try these in ABC Arizona"). See [Fonts (RightFont)](#fonts-rightfont) |
| `figma-workflow` | Run bigger Figma jobs with both Labor and Figma's remote MCP: which tool does each step, handing work between them by node ID, and end-to-end processes (new design, review comments, library components, design → code, moodboards, diagrams). See [Labor vs Figma's remote MCP](#labor-vs-figmas-remote-mcp-use_figma) |

## Fonts (RightFont)

If the [RightFont](https://rightfontapp.com) MCP server is connected, a font named in a prompt gets
turned on before the build instead of silently falling back to Inter. The `rightfont` skill handles it:

1. Check whether Figma already lists the font (`listAvailableFontsAsync`)
2. Find it in RightFont (`search_fonts`), turn on only the styles needed, **temporarily** (`activate_fonts`)
3. Not in the library: try Google Fonts (`add_google_font`). Not anywhere: suggest alternatives (`find_alternatives`) and ask
4. Make Figma see it, then `loadFontAsync` and build

**Step 4 is the catch.** An open Figma file doesn't pick up newly activated fonts on a timer. It only
re-reads them when the mouse moves while Figma is the front app. Bringing it to the front, sending
events to its process, or moving the cursor over it in the background all fail.
`skills/rightfont/scripts/figma-font-refresh.swift` (macOS) brings Figma to the front, wiggles
the cursor over its window, then puts the cursor back and returns focus, in about a second. New fonts
show up within 3–6 seconds.

```bash
cd skills/rightfont/scripts && swiftc -O figma-font-refresh.swift -o figma-font-refresh
```

The terminal or app running the agent needs Accessibility permission to move the cursor.

## Development

If you modify `bridge-src/src/server.ts`:

```bash
cd bridge-src && npm install && npm run build
```

This rebundles `bridge.js` into the `extensions/` directory.

## Moodboards

The `moodboard` skill (`/moodboard`) turns selected images into a composed board. It reads each image's real pixel size, so by default nothing gets cropped. It's a Labor take on [Moodboard 3000](https://github.com/ptnza/Moodboard-3000) by [@ptnza](https://github.com/ptnza).

### How to use it

1. Open Labor in a Figma Design file.
2. Select the images you want on the board: image layers, or frames and shapes with image fills. Up to about 40.
3. Ask your agent, for example: *"moodboard these"*, *"make a moodboard from my selection"*, or *"lay these out as a board"*.
4. The agent reports how many images it found and shows the layout menu below. Pick a mode, and change any settings you want, or say *"go"* for the defaults.
5. It builds the board in a new frame next to your selection and checks it with a screenshot.

### Layouts

| Mode | Crops? | How it works | Good for |
| --- | --- | --- | --- |
| **1. Justified rows** (default) | No | Every image in a row shares a height; widths follow each image's shape, so rows fill the board edge to edge | Mixed shapes, most moodboards |
| **2. Masonry** | No | Fixed number of columns; heights follow each image's shape, Pinterest-style | Lots of portrait images |
| **3. Contain** | No | Equal cells; each whole image is fitted inside its cell with empty space around it | When the board size or grid must stay fixed |
| **4. Fill grid** | **Yes** | Equal tiles; images are cropped to fill them | A tight, uniform, full-bleed grid |

```
1) Justified rows          2) Masonry
┌────┐┌──────┐┌───┐        ┌────┐┌────┐┌────┐
│    ││      ││   │        │    ││    ││    │
└────┘└──────┘└───┘        │    │└────┘│    │
┌──────┐┌───┐┌────┐        └────┘┌────┐└────┘
│      ││   ││    │        ┌────┐│    │┌────┐
└──────┘└───┘└────┘        └────┘└────┘└────┘

3) Contain                 4) Fill grid (crops)
┌────────┐┌────────┐       ┌──────┐┌──────┐┌──────┐
│ ▓▓▓▓▓▓ ││  ▓▓▓▓  │       │██████││██████││██████│
│ ▓▓▓▓▓▓ ││  ▓▓▓▓  │       └──────┘└──────┘└──────┘
└────────┘└────────┘       ┌──────┐┌──────┐┌──────┐
                           │██████││██████││██████│
                           └──────┘└──────┘└──────┘
```

### Settings

| Setting | Default | Applies to |
| --- | --- | --- |
| Board width | 1600 | All modes |
| Gap between images | 16 | All modes |
| Columns | 4 | Masonry, Fill grid |
| Corner radius | 8 | All modes |

You can set these in the request, for example *"moodboard these as masonry, 3 columns, 24px gap, no rounded corners"*, and the agent fills them into the menu so you only have to confirm.

### Tips

- If the agent finds 0 images, your selection has no image fills. Select the image layers themselves.
- Images that were already cropped on the canvas still come out uncropped: the skill uses the original image size, not the layer's current size.
- For the full interactive plugin with live controls, use [Moodboard 3000 on Figma Community](https://www.figma.com/community/plugin/1616902199522165388).

## Claude Code development

The MCP server loads `extensions/index.ts` against a stand-in for pi's extension API, so tool changes land in both agents. After editing the extension, rebuild the bundle:

```bash
cd claude && npm install && npm run build
```

## Credits

- [mkaralevich/pi-figma-labor](https://github.com/mkaralevich/pi-figma-labor) and [mkaralevich/figma-labor](https://github.com/mkaralevich/figma-labor): the pi extension, bridge, skills and Figma plugin this fork builds on.
- [RightFont](https://rightfontapp.com): the font manager whose MCP server drives font activation.
- [ptnza/Moodboard-3000](https://github.com/ptnza/Moodboard-3000): the moodboard layout plugin that `moodboard` reimplements through Labor. Get the real plugin on [Figma Community](https://www.figma.com/community/plugin/1616902199522165388).

