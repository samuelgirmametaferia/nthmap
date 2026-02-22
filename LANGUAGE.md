# nthmap Script Language Reference

Scripts are JavaScript executed in a sandbox that exposes seven functions. Order of calls matters: typically set **title**, **legend**, and **option** first, then **section** and **node**, then **edge**, then **loop**.

---

## 1. `title(text)`

Sets the document title shown in the header and (optionally) on export.

- **Arguments:** one value (string or convertible to string); `null`/omitted clears the title.
- **Example:** `title("Access to Clean Water – Causal Loop Diagram");`

---

## 2. `legend(config)`

Defines the legend: title, description, and symbol/list items. Used in the Legend panel and (if enabled) on export.

- **Arguments:**
  - **String:** `legend("My Legend");` — title only, no items.
  - **Object:**
    - `title` (string) — legend heading. Default: `"Legend"`.
    - `description` (string) — short text under the title.
    - `items` (array) — list of `{ symbol, label }`:
      - `symbol`: text shown as the symbol (e.g. `"+"`, `"−"`, `"R"`, `"B"`).
      - `label`: explanation (e.g. `"Positive effect"`, `"Reinforcing loop"`).

- **Example:**
```js
legend({
  title: "Legend",
  description: "Key factors and feedback loops.",
  items: [
    { symbol: "+", label: "Positive / same-direction effect" },
    { symbol: "−", label: "Negative / opposite-direction effect" },
    { symbol: "R", label: "Reinforcing feedback loop" },
    { symbol: "B", label: "Balancing feedback loop" }
  ]
});
```

---

## 3. `option(key, value)` or `option({ ... })`

Sets default layout, styling, and behavior. Can be called multiple times; later keys override earlier ones.

- **Form 1:** `option(key, value)` — set one key.
- **Form 2:** `option({ key1: value1, key2: value2, ... })` — set many at once.

**Keys (all optional):**

| Key | Type | Default | Description |
|-----|------|---------|-------------|
| `layout` | string | `"cose"` | Layout algorithm: `"cose"`, `"circle"`, `"grid"`, `"compact"`. |
| `positions` | object | — | Lock positions: `{ "nodeId": { x, y }, ... }`. Use “Copy layout” to generate. |
| `backgroundColor` | string | theme | Graph background (e.g. `"#020617"`). |
| `nodeFontSize` | number | 10 | Node label font size. |
| `nodeFontFamily` | string | — | Node label font (e.g. `"Inter, system-ui, sans-serif"`). |
| `nodeTextColor` | string | — | Node label color. |
| `nodeTextOutlineColor` | string | — | Node label outline. |
| `nodeTextOutlineWidth` | number | 2 | Node label outline width. |
| `nodeTextMaxWidth` | number | 80 | Node label wrap width. |
| `nodeBorderWidth` | number | 1.5 | Node border width. |
| `showNodeLabels` | boolean | true | If `false`, node text is hidden; edge labels remain. |
| `edgeFontSize` | number | 9 | Edge label font size. |
| `edgeFontFamily` | string | — | Edge label font. |
| `edgeWidth` | number | 2 | Edge line width. |
| `edgeLineStyle` | string | — | `"solid"` or `"dashed"`. |
| `edgeCurveStyle` | string | `"bezier"` | Edge curve (e.g. `"bezier"`, `"haystack"`). |
| `edgeArrowScale` | number | 1 | Arrow size. |
| `sectionPadding` | number | 20 | Padding inside section (compound) nodes. |
| `sectionBackgroundColor` | string | — | Section fill (e.g. `"rgba(15,23,42,0.65)"`). |
| `sectionBorderColor` | string | — | Section border color. |
| `sectionBorderWidth` | number | 1.5 | Section border width. |
| `sectionBorderStyle` | string | `"dashed"` | Section border style. |
| `sectionFontFamily` | string | — | Section header font. |
| `sectionTextColor` | string | — | Section header text color. |

**Example:**
```js
option({
  layout: "compact",
  edgeCurveStyle: "bezier",
  nodeFontSize: 11,
  backgroundColor: "#020617",
  sectionPadding: 18,
  sectionBackgroundColor: "rgba(15,23,42,0.65)",
  sectionBorderColor: "rgba(129,140,248,0.85)",
  showNodeLabels: true,
  positions: { "ACW": { x: -19.4, y: 524.1 }, "IQ": { x: 185.1, y: 642.1 } }
});
```

---

## 4. `section(name, nodeIds)`

Groups nodes into a named section (drawn as a compound node). Sections are optional.

- **Arguments:**
  - `name` (string) — Section label (e.g. `"Core & Infrastructure"`).
  - `nodeIds` (array of strings/numbers) — Node IDs that belong to this section. Same IDs as in `node()`.

- **Example:** `section("Core & Infrastructure", ["ACW", "IQ", "GF", "MWS", "CM", "CT"]);`

---

## 5. `node(id, options)`

Defines one node (variable or concept) in the diagram.

- **Arguments:**
  - `id` (string or number) — Unique ID. Used in `section`, `edge`, and `loop`.
  - `options` (object) — All optional.

**Node options:**

| Option | Type | Default | Description |
|--------|------|---------|-------------|
| `label` | string | same as `id` | Text shown on the node. |
| `group` | string | — | Semantic group for color (e.g. `"core"`, `"social"`, `"environmental"`). |
| `shape` | string | `"ellipse"` | `"ellipse"`, `"rectangle"`, `"round-rectangle"`, `"hexagon"`, `"diamond"`, etc. |
| `size` | number | 36 | Node size. |
| `color` | string | — | Fill color (overrides group color). |
| `borderColor` | string | — | Border color. |
| `borderWidth` | number | from option | Border width. |
| `fontSize` | number | from option | Label font size. |
| `fontFamily` | string | from option | Label font. |
| `textColor` | string | — | Label color. |
| `padding` | number | — | Label padding. |
| `labelOffsetX` / `labelOffsetY` | number | — | Nudge label position (e.g. to avoid overlap). |

**Example:**
```js
node("ACW", {
  label: "Access to Clean Water",
  group: "core",
  shape: "ellipse",
  size: 70,
  color: "#4f46e5",
  fontSize: 12
});
```

---

## 6. `edge(fromId, toId, options)`

Defines a directed edge (causal link) from one node to another.

- **Arguments:**
  - `fromId` (string or number) — Source node ID.
  - `toId` (string or number) — Target node ID.
  - `options` (object) — All optional.

**Edge options:**

| Option | Type | Default | Description |
|--------|------|---------|-------------|
| `label` or `sign` | string | `"+"` | Label on the edge (e.g. `"+"`, `"−"`). |
| `type` | string | inferred from label | `"positive"`, `"negative"`, or `"neutral"`. |
| `description` | string | — | Shown in details when edge is clicked. |
| `weight` | number | 1 | Influence weight (visual weight can follow this). |
| `width` | number | from option | Line width. |
| `fontSize` | number | from option | Label font size. |
| `color` | string | — | Line/label color. |
| `lineStyle` or `dashed` | string | solid for +, dashed for − | `"solid"` or `"dashed"`. |
| `curveStyle` | string | from option | e.g. `"bezier"`. |
| `arrowScale` | number | from option | Arrow size. |

**Example:**
```js
edge("GF", "IQ", {
  label: "+",
  description: "More government funding improves infrastructure quality"
});
edge("ACW", "WD", { label: "−", type: "negative" });
```

---

## 7. `loop(id, nodeSequence, options)`

Declares a feedback loop so it gets a label (e.g. R1, B1) on the diagram and in the legend.

- **Arguments:**
  - `id` (string) — Label shown on the diagram (e.g. `"R1"`, `"B1"`, `"R2"`).
  - `nodeSequence` (array) — Ordered list of node IDs forming the cycle (each consecutive pair must have an edge; first and last are connected).
  - `options` (object) — Optional.

**Loop options:**

| Option | Type | Description |
|--------|------|-------------|
| `type` | string | `"R"` (reinforcing) or `"B"` (balancing). Drives color and legend. |
| `label` | string | Descriptive name (e.g. for legend / tooltip). |

**Example:**
```js
loop("R1", ["GF", "IQ", "MWS", "ACW", "PH", "EP", "GF"], {
  type: "R",
  label: "Infrastructure investment reinforcement loop"
});
loop("B1", ["ACW", "UWS", "TSCW", "P", "ACW"], {
  type: "B",
  label: "Time burden & poverty balancing loop"
});
```

---

## Execution model

- The script is run as strict JavaScript: `"use strict";\n` + your code.
- Only these globals are passed in: `node`, `edge`, `loop`, `option`, `title`, `legend`, `section`.
- Each call appends to internal lists (nodes, edges, sections, etc.). Duplicate node IDs are warned; edges must reference existing nodes.
- Loops can be **explicit** (declared with `loop()`) or **auto-detected** from cycles in the graph. Explicit loops use your `id` and `type`; auto-detected ones get IDs like `L1`, `L2` and a type from the sign of edges around the cycle.

---

## Summary

| Call | Purpose |
|------|--------|
| `title(s)` | Document title. |
| `legend({ title, description, items })` | Legend content. |
| `option({ ... })` | Layout, fonts, colors, positions, `showNodeLabels`. |
| `section(name, [id1, id2, ...])` | Group nodes into a section. |
| `node(id, { label, shape, size, color, ... })` | Define a node. |
| `edge(from, to, { label, type, description, ... })` | Define an edge. |
| `loop(id, [n1, n2, ..., n1], { type: "R"\|"B", label })` | Declare a loop and its label. |

Script order: **title → legend → option → sections → nodes → edges → loops.**
