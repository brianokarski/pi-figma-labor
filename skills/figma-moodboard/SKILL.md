---
name: figma-moodboard
description: Use when the user wants to moodboard images, build a moodboard, arrange reference images, or lay out a set of images into a composed board in Figma. Reads each image's true aspect ratio and arranges them WITHOUT cropping by default (justified rows / masonry / contain), with optional crop-to-fill modes. Inspired by the Moodboard 3000 plugin but driven entirely through Labor.
---

# Figma Moodboard

Turn a set of selected images into a clean, composed moodboard — **without crushing or
cropping them in weird ways**. This skill reads each image's real pixel aspect ratio and
sizes the layout to the images, instead of forcing images into fixed slots.

This is a Labor reimplementation of [Moodboard 3000](https://github.com/ptnza/Moodboard-3000)
by [@ptnza](https://github.com/ptnza) ([Figma Community](https://www.figma.com/community/plugin/1616902199522165388)), with the cropping problem
fixed. The plugin's Editorial/Cluster modes use `scaleMode: 'FILL'` inside fixed-size
slots, which center-crops every image. This skill defaults to **no-crop** layouts.

## When to use

Trigger phrases: "moodboard these images", "make a moodboard", "arrange these references",
"lay out these images", "build me a board".

## Core principle: never crop by default

An image gets cropped when a cell's aspect ratio differs from the image's and `scaleMode`
is `FILL` or `CROP`. To avoid cropping, do one of:

1. **Size the cell to the image's aspect ratio** (justified rows / masonry). The image
   fills the cell edge-to-edge with zero crop. **This is the default.**
2. **Use `scaleMode: 'FIT'`** inside a fixed cell. The whole image is shown, letterboxed
   (transparent gaps). Use when the frame size is fixed and must be respected.

Only use `FILL`/`CROP` when the user explicitly asks for a tight, uniform, full-bleed grid.

## Workflow

1. `labor_get_selection` — confirm editor is Design and read selection.
2. Extract image fills + **true pixel dimensions** from the selection (script below).
   Always use `getImageByHash(hash).getSizeAsync()` for the real aspect ratio — never
   trust `node.width/height`, which reflects current (possibly cropped) placement.
3. **Always run the interactive menu below** — show the diagrams, report how many images
   were found, and ask the user to pick a mode + confirm options. Never skip straight to
   building, even if the user said "moodboard these."
4. Build the board in a new frame via `labor_run_script` using the chosen mode.
5. Verify with `get_screenshot` (or `labor_zoom_to_node`) and re-read the frame.

## Step 0 — Always ask first (interactive menu)

After extracting images, print this menu verbatim (fill in the real image count). Show the
ASCII diagrams so the user can see the shape of each option, then wait for their choice
before building. Do this **every time**.

```
Found N images. How do you want them laid out?

1) Justified rows  (default · no crop)   2) Masonry  (no crop)
   ┌────┐┌──────┐┌───┐                      ┌────┐┌────┐┌────┐┌────┐
   │    ││      ││   │                      │    ││    ││    ││    │
   └────┘└──────┘└───┘                      │    │└────┘│    │└────┘
   ┌──────┐┌───┐┌────┐                      └────┘┌────┐└────┐┌────┐
   │      ││   ││    │                      ┌────┐│    │┌────┐│    │
   └──────┘└───┘└────┘                      │    │└────┘│    │└────┘
   rows share a height,                     fixed columns, heights
   widths follow each image AR              follow each image AR

3) Contain / FIT  (no crop, fixed size)   4) Fill grid  (CROPS to uniform tiles)
   ┌────────┐┌────────┐                      ┌──────┐┌──────┐┌──────┐
   │ ▓▓▓▓▓▓ ││  ▓▓▓▓  │                      │██████││██████││██████│
   │ ▓▓▓▓▓▓ ││  ▓▓▓▓  │                      └──────┘└──────┘└──────┘
   └────────┘└────────┘                      ┌──────┐┌──────┐┌──────┐
   whole image letterboxed                   │██████││██████││██████│
   inside a fixed cell                       └──────┘└──────┘└──────┘
                                             equal tiles — images get cropped

Also tell me (or accept defaults):
  • Board width  [default 1600]
  • Gap          [default 16]
  • Columns      [masonry/grid only, default 4]
  • Corner round [default 8]
```

Pick the mode they choose. If they just say "go" / "whatever", use **Justified rows** with
the defaults. Confirm the count looks right before building; if 0 images were found, tell
them to select image nodes first.

## Step 1 — Extract images + true aspect ratios

```js
// Returns [{ nodeId, hash, name, w, h, ar }] for each selected node with an image fill.
const sel = figma.currentPage.selection;
const out = [];
const seen = new Set();
for (const node of sel) {
  if (!('fills' in node) || seen.has(node.id)) continue;
  seen.add(node.id);
  const fills = node.fills;
  if (!Array.isArray(fills)) continue;
  const fill = fills.find(f => f.type === 'IMAGE' && f.imageHash);
  if (!fill) continue;
  let w = node.width, h = node.height;
  try {
    const img = figma.getImageByHash(fill.imageHash);
    const size = await img.getSizeAsync();   // TRUE pixel dims → correct aspect ratio
    w = size.width; h = size.height;
  } catch (e) {}
  out.push({ nodeId: node.id, hash: fill.imageHash, name: node.name, w, h, ar: w / h });
}
return out;
```

## Step 2 — Justified rows layout (DEFAULT, no crop)

Packs images into rows; every image in a row shares a height and keeps its own aspect
ratio, so the row fills the width edge-to-edge with **no cropping**. This is the same idea
as the plugin's Grid mode (the one that never crops), ported to Labor.

```js
// INPUT: imgs = [{ hash, ar }], from Step 1
// CONFIG
const BOARD_W = 1600;   // board width
const PAD = 48;         // outer padding
const GAP = 16;         // gap between images
const TARGET_ROW_H = 320; // desired row height; rows flex around this
const RADIUS = 8;       // corner rounding
const BG = { r: 0.08, g: 0.08, b: 0.09 };

const availW = BOARD_W - 2 * PAD;

// 1) Greedily break images into rows: add until the row's natural height
//    (availW / sum-of-ARs) drops near TARGET_ROW_H.
const rows = [];
let row = [];
for (const im of imgs) {
  row.push(im);
  const sumAR = row.reduce((s, x) => s + x.ar, 0);
  const rowH = (availW - (row.length - 1) * GAP) / sumAR;
  if (rowH <= TARGET_ROW_H) { rows.push(row); row = []; }
}
if (row.length) rows.push(row);

// 2) Build the frame + cells. Each cell is sized to the image AR → scaleMode FILL
//    causes ZERO crop because cell AR === image AR.
const frame = figma.createFrame();
figma.currentPage.appendChild(frame);
frame.name = 'Moodboard — Justified ' + imgs.length;
frame.fills = [{ type: 'SOLID', color: BG }];
frame.clipsContent = true;
frame.x = Math.round(figma.viewport.center.x - BOARD_W / 2);

let y = PAD;
for (const r of rows) {
  const sumAR = r.reduce((s, x) => s + x.ar, 0);
  const rowH = (availW - (r.length - 1) * GAP) / sumAR; // exact fit, no crop
  let x = PAD;
  for (const im of r) {
    const cellW = Math.round(rowH * im.ar);
    const rect = figma.createRectangle();
    frame.appendChild(rect);
    rect.resize(Math.max(1, cellW), Math.max(1, Math.round(rowH)));
    rect.x = Math.round(x); rect.y = Math.round(y);
    rect.cornerRadius = RADIUS;
    rect.fills = [{ type: 'IMAGE', scaleMode: 'FILL', imageHash: im.hash }];
    x += cellW + GAP;
  }
  y += rowH + GAP;
}
frame.resize(BOARD_W, Math.round(y - GAP + PAD));
return frame.id;
```

Because each cell's aspect ratio **equals** the image's aspect ratio, `scaleMode: 'FILL'`
shows the whole image with no crop.

## Step 3 — Masonry layout (no crop, Pinterest-style)

Fixed number of columns; images keep full aspect ratio and stack down the shortest column.
Never crops.

```js
const imgsM = imgs;            // from Step 1
const BOARD_W = 1600, PAD = 48, GAP = 16, COLS = 4, RADIUS = 8;
const BG = { r: 0.08, g: 0.08, b: 0.09 };
const colW = (BOARD_W - 2 * PAD - (COLS - 1) * GAP) / COLS;
const colH = new Array(COLS).fill(PAD);

const frame = figma.createFrame();
figma.currentPage.appendChild(frame);
frame.name = 'Moodboard — Masonry ' + imgsM.length;
frame.fills = [{ type: 'SOLID', color: BG }];
frame.clipsContent = true;

for (const im of imgsM) {
  let c = 0;                   // shortest column
  for (let i = 1; i < COLS; i++) if (colH[i] < colH[c]) c = i;
  const cellH = colW / im.ar;  // height from AR → no crop
  const rect = figma.createRectangle();
  frame.appendChild(rect);
  rect.resize(Math.round(colW), Math.max(1, Math.round(cellH)));
  rect.x = Math.round(PAD + c * (colW + GAP));
  rect.y = Math.round(colH[c]);
  rect.cornerRadius = RADIUS;
  rect.fills = [{ type: 'IMAGE', scaleMode: 'FILL', imageHash: im.hash }];
  colH[c] += cellH + GAP;
}
frame.resize(BOARD_W, Math.round(Math.max(...colH) - GAP + PAD));
return frame.id;
```

## Step 4 — Contain (FIT) layout (fixed frame, no crop, letterboxed)

Use only when the board size is fixed and must be respected. Images are shown whole inside
uniform cells with `scaleMode: 'FIT'` — transparent gaps instead of crops.

```js
// Inside each cell:
rect.fills = [{ type: 'IMAGE', scaleMode: 'FIT', imageHash: im.hash }];
```

## Mode reference

| Mode | Crops? | Cell sizing | Use when |
|------|--------|-------------|----------|
| **Justified rows** (default) | No | cell AR = image AR | general moodboards, mixed aspect ratios |
| **Masonry** | No | fixed col width, AR height | lots of portraits, Pinterest feel |
| **Contain (FIT)** | No | fixed cell, letterboxed | board size is locked |
| **Fill grid** | Yes | uniform cells | user explicitly wants tight full-bleed grid |

## Gotchas

- Always `getImageByHash(hash).getSizeAsync()` for true AR. `node.width/height` lies when
  an image was already cropped or resized on canvas.
- `getImageByHash` can be null if the hash isn't loaded; fall back to node dims.
- Build cells inside a frame with `clipsContent = true` for clean rounded corners.
- Precompute the image paint fills if looping over many images; don't rebuild per node.
- Cap at ~40 images per board (large boards get slow and visually noisy), matching the
  plugin's limit.
- Default `scaleMode` for no-crop modes is `FILL` **only because the cell already matches
  the image AR**. Never use `FILL` on a cell whose AR differs from the image.
- Verify with a screenshot — confirm no image is cut off at edges.

## Credit

Layout ideas and the original plugin: [Moodboard 3000](https://github.com/ptnza/Moodboard-3000) by
[@ptnza](https://github.com/ptnza). If someone wants the full interactive tool (layout picker,
controls, one-click generate), point them to the plugin on
[Figma Community](https://www.figma.com/community/plugin/1616902199522165388).

