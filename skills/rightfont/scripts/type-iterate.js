// Type exploration: clone layouts once per typeface and reset every text range in it.
// Run through labor_run_script. Prepend one line that defines ARGS, then this file:
//
//   const ARGS = { families: ["ABC Arizona"], title: "ABC Arizona" };
//
// ARGS
//   families    Figma family names, exactly as listAvailableFontsAsync() lists them (required)
//   sources     node IDs of the layouts to iterate on (default: current selection)
//   title       name for the result frame
//   maxOptions  stop and return the option list if there would be more rows than this (default 30)
//   into        ID of an earlier result frame: append rows to it instead of making a new one
//               (run big sets in batches of ~8 families per call; Labor calls time out at 60s)
//   warmOnly    true: only load the fonts the swap will need (no canvas changes). Run this
//               first, one family per call. Figma sometimes takes 5-60s to load a local
//               font and freezes the plugin while it does (no timeout can fire), so a
//               call may hit Labor's 60s limit: run the same call again, the load keeps
//               going inside Figma and is cached once done. Give up on a family after 3 tries.
//   split       true (default): a superfamily packed into style names ("Flare Bold",
//               "A Regular") becomes one row per sub-family; false: one row per family
//
// Every text range keeps its size, spacing and colour; only fontName changes, to the style
// in the new typeface closest in weight and italic. `approx` counts ranges with no exact
// weight/italic match (e.g. a one-style family flattens bold and italic): mention those rows. Fonts must already be active and
// visible to Figma (see the rightfont skill), or the row is reported as failed.

const A = typeof ARGS === "object" ? ARGS : {};
const maxOptions = A.maxOptions ?? 30;
const split = A.split ?? true;

const WEIGHTS = [
  [/\b(hairline|thin)\b/, 100],
  [/\b(extra|ultra) ?light\b/, 200],
  [/\b(semi|demi) ?bold\b/, 600],
  [/\b(extra|ultra) ?bold\b/, 800],
  [/\bheavy\b/, 800],
  [/\bblack\b/, 900],
  [/\blight\b/, 300],
  [/\bbold\b/, 700],
  [/\bmedium\b/, 500],
  [/\b(regular|roman|book|normal|plain)\b/, 400],
];
function parseStyle(style) {
  let s = style.replace(/([a-z])([A-Z])/g, "$1 $2");
  let low = " " + s.toLowerCase() + " ";
  let weight = null;
  for (const [re, w] of WEIGHTS) {
    if (re.test(low)) { if (weight === null) weight = w; low = low.replace(re, " "); }
  }
  const italic = /\b(italic|oblique)\b/.test(low);
  low = low.replace(/\b(italic|oblique)\b/g, " ");
  const prefix = low.trim().split(/\s+/).filter(Boolean)
    .map((t) => t.charAt(0).toUpperCase() + t.slice(1)).join(" ");
  return { weight: weight ?? 400, italic, prefix };
}

const sources = (A.sources && A.sources.length)
  ? await Promise.all(A.sources.map((id) => figma.getNodeByIdAsync(id)))
  : [...figma.currentPage.selection];
if (!sources.length || sources.some((n) => !n)) return { error: "No layouts: select frames or pass ARGS.sources" };
if (!A.families || !A.families.length) return { error: "ARGS.families is required" };

// Build the options (rows)
const avail = await figma.listAvailableFontsAsync();
const byFamily = {};
for (const f of avail) (byFamily[f.fontName.family] = byFamily[f.fontName.family] || []).push(f.fontName.style);
const missing = A.families.filter((f) => !byFamily[f]);
const options = [];
for (const fam of A.families) {
  if (!byFamily[fam]) continue;
  const groups = {};
  for (const style of byFamily[fam]) {
    const p = parseStyle(style);
    const key = split ? p.prefix : "";
    (groups[key] = groups[key] || []).push({ style, weight: p.weight, italic: p.italic });
  }
  for (const [prefix, styles] of Object.entries(groups)) {
    options.push({ label: prefix ? `${fam} ${prefix}` : fam, family: fam, styles });
  }
}
if (!options.length) return { error: "None of the families are visible to Figma", missing };
if (options.length > maxOptions) {
  return { stopped: `Would make ${options.length} rows (max ${maxOptions}). Ask which to keep, or raise maxOptions.`, options: options.map((o) => o.label), missing };
}

function nearest(styles, want) {
  let pool = styles.filter((s) => s.italic === want.italic);
  if (!pool.length) pool = styles;
  return pool.slice().sort((a, b) => {
    const d = Math.abs(a.weight - want.weight) - Math.abs(b.weight - want.weight);
    if (d) return d;
    return want.weight >= 500 ? b.weight - a.weight : a.weight - b.weight;
  })[0].style;
}

const loaded = new Map();
function load(fontName) {
  const k = fontName.family + "|" + fontName.style;
  if (!loaded.has(k)) loaded.set(k, figma.loadFontAsync(fontName).then(() => true, () => false));
  return loaded.get(k);
}

if (A.warmOnly) {
  const want = new Map();
  for (const src of sources) {
    const texts = "findAll" in src ? src.findAll((n) => n.type === "TEXT") : (src.type === "TEXT" ? [src] : []);
    for (const t of texts) for (const seg of t.getStyledTextSegments(["fontName"])) want.set(seg.fontName.style, parseStyle(seg.fontName.style));
  }
  const warmed = [];
  for (const opt of options) {
    const styles = [...new Set([...want.values()].map((p) => nearest(opt.styles, p)))];
    const t0 = Date.now();
    const ok = [];
    for (const style of styles) if (await load({ family: opt.family, style })) ok.push(style);
    warmed.push({ label: opt.label, loaded: ok.length, of: styles.length, ms: Date.now() - t0 });
  }
  return { warmed, missing };
}

// Label font
let labelFont = { family: "Inter", style: "Medium" };
if (!(await load(labelFont))) { labelFont = avail[0].fontName; await load(labelFont); }

// Result frame, right of the layouts
let box = A.into ? await figma.getNodeByIdAsync(A.into) : null;
if (!box) {
  const parent = sources[0].parent;
  const right = Math.max(...sources.map((n) => n.x + n.width));
  const top = Math.min(...sources.map((n) => n.y));
  box = figma.createFrame();
  parent.appendChild(box);
  box.name = `Type exploration: ${A.title ?? A.families.join(", ")}`;
  box.layoutMode = "VERTICAL"; box.itemSpacing = 80;
  box.paddingTop = box.paddingBottom = box.paddingLeft = box.paddingRight = 80;
  box.primaryAxisSizingMode = "AUTO"; box.counterAxisSizingMode = "AUTO";
  box.x = right + 200; box.y = top;
}

const rows = [];
const errors = [];
for (const opt of options) {
  const row = figma.createFrame();
  box.appendChild(row);
  row.name = opt.label; row.fills = [];
  row.layoutMode = "VERTICAL"; row.itemSpacing = 24;
  row.primaryAxisSizingMode = "AUTO"; row.counterAxisSizingMode = "AUTO";
  const label = figma.createText();
  row.appendChild(label);
  label.fontName = labelFont; label.fontSize = 20; label.characters = opt.label;
  const strip = figma.createFrame();
  row.appendChild(strip);
  strip.name = "layouts"; strip.fills = [];
  strip.layoutMode = "HORIZONTAL"; strip.itemSpacing = 60;
  strip.primaryAxisSizingMode = "AUTO"; strip.counterAxisSizingMode = "AUTO";

  let swaps = 0, fails = 0, approx = 0;
  for (const src of sources) {
    const c = src.clone();
    strip.appendChild(c);
    const texts = "findAll" in c ? c.findAll((n) => n.type === "TEXT") : (c.type === "TEXT" ? [c] : []);
    for (const t of texts) {
      for (const seg of t.getStyledTextSegments(["fontName"])) {
        const p = parseStyle(seg.fontName.style);
        const pickStyle = nearest(opt.styles, p);
        const got = opt.styles.find((s) => s.style === pickStyle);
        if (got.weight !== p.weight || got.italic !== p.italic) approx++;
        const target = { family: opt.family, style: pickStyle };
        if (await load(target)) {
          try { t.setRangeFontName(seg.start, seg.end, target); swaps++; }
          catch (e) { fails++; if (errors.length < 10) errors.push(`${opt.label}: ${String(e).slice(0, 120)}`); }
        } else {
          fails++; if (errors.length < 10) errors.push(`${opt.label}: can't load ${target.style}`);
        }
      }
    }
  }
  rows.push({ label: opt.label, styles: opt.styles.length, swaps, approx, fails });
}

figma.viewport.scrollAndZoomIntoView([box]);
return { frame: box.id, rows, missing, errors };
