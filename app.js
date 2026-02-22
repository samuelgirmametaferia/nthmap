// nthmap – core scripting and visualization logic

let cy = null;
let editor = null;
let currentThemeId = "dark-science";

/** Custom labels for feedback loops, keyed by canonical loop key (e.g. "1->4->5->3") */
const loopLabelsMap = new Map();

/** Current document title and legend from script (updated on run) */
let currentDocTitle = "";
let currentLegend = null;

/** Loop data for re-adding badges when layout changes */
let lastAllLoopsForLabels = [];

function getScript() {
  return editor ? editor.getValue() : (document.getElementById("script-input") && document.getElementById("script-input").value) || "";
}

function setScript(code) {
  if (editor) editor.setValue(code || "", -1);
  else {
    const ta = document.getElementById("script-input");
    if (ta) ta.value = code || "";
  }
}

function initEditor() {
  const wrap = document.getElementById("editor-wrap");
  const inner = document.getElementById("editor");
  if (!inner || !inner.parentElement) return;
  if (typeof ace === "undefined") {
    inner.innerHTML = "<textarea id=\"script-input\" spellcheck=\"false\"></textarea>";
    return;
  }
  editor = ace.edit(inner);
  editor.setTheme("ace/theme/twilight");
  editor.session.setMode("ace/mode/javascript");
  editor.setOptions({
    fontSize: "13px",
    showPrintMargin: false,
    highlightActiveLine: true,
    showGutter: true,
    tabSize: 2,
    useSoftTabs: true,
    wrap: false
  });
  editor.session.on("changeCursor", () => updateStatusBar());
  return editor;
}

const NTHMAP_THEMES = {
  "dark-science": {
    bodyClass: "",
    nodeDefault: "#4f46e5",
    nodeText: "#e5e7eb",
    nodeOutline: "#020617",
    edgePositive: "#22c55e",
    edgeNegative: "#f97316",
    edgeNeutral: "#6b7280",
    exportBg: "#020617"
  },
  "paper-ready": {
    bodyClass: "theme-paper-ready",
    nodeDefault: "#3b82f6",
    nodeText: "#1f2937",
    nodeOutline: "#ffffff",
    edgePositive: "#16a34a",
    edgeNegative: "#ea580c",
    edgeNeutral: "#64748b",
    exportBg: "#ffffff"
  },
  "presentation": {
    bodyClass: "theme-presentation",
    nodeDefault: "#0ea5e9",
    nodeText: "#e2e8f0",
    nodeOutline: "#0f172a",
    edgePositive: "#22c55e",
    edgeNegative: "#fb923c",
    edgeNeutral: "#94a3b8",
    exportBg: "#0f172a"
  }
};

function getTheme() {
  return NTHMAP_THEMES[currentThemeId] || NTHMAP_THEMES["dark-science"];
}

function applyTheme(themeId) {
  currentThemeId = themeId;
  const theme = getTheme();
  document.body.classList.remove("theme-paper-ready", "theme-presentation", "theme-dark-science");
  if (theme.bodyClass) document.body.classList.add(theme.bodyClass);
  const sel = document.getElementById("theme-select");
  if (sel) sel.value = themeId;
  if (cy) {
    cy.style().update();
  }
}

function createCytoscapeInstance() {
  const container = document.getElementById("graph");
  if (!container) return;

  if (cy) {
    cy.destroy();
  }

  const theme = getTheme();

  cy = cytoscape({
    container,
    style: [
      {
        selector: "node",
        style: {
          "background-color": ele => ele.data("color") || theme.nodeDefault,
          "shape": ele => ele.data("shape") || "ellipse",
          "width": ele => ele.data("size") || 34,
          "height": ele => ele.data("size") || 34,
          "label": "data(label)",
          "font-size": ele => ele.data("fontSize") || 10,
          "font-family": ele => ele.data("fontFamily") || undefined,
          "color": ele => ele.data("textColor") || theme.nodeText,
          "text-outline-color": ele => ele.data("textOutlineColor") || theme.nodeOutline,
          "text-outline-width": ele => ele.data("textOutlineWidth") ?? 2,
          "text-valign": "center",
          "text-wrap": "wrap",
          "text-max-width": ele => ele.data("textMaxWidth") ?? 80,
          "text-margin-x": ele => ele.data("labelOffsetX") ?? 0,
          "text-margin-y": ele => ele.data("labelOffsetY") ?? 0,
          "border-width": ele => ele.data("borderWidth") ?? 1.5,
          "border-color": ele => ele.data("borderColor") || "#94a3b8",
          "padding": ele => ele.data("padding") ?? undefined
        }
      },
      {
        selector: "node:not([isSection]):not([isLoopBadge])",
        style: {
          "label": ele => (currentGraphDefaults.showNodeLabels === false ? "" : (ele.data("label") ?? ""))
        }
      },
      {
        selector: "node[group]",
        style: {
          "border-color": ele => groupColor(ele.data("group"))
        }
      },
      {
        selector: "node[isSection]",
        style: {
          "shape": "round-rectangle",
          "background-color": "rgba(79,70,229,0.08)",
          "border-color": "rgba(79,70,229,0.5)",
          "border-width": 1.5,
          "border-style": "dashed",
          "padding": 20,
          "width": "label",
          "height": "label",
          "text-valign": "top",
          "text-halign": "center",
          "font-size": 11,
          "color": "#94a3b8",
          "text-outline-width": 0,
          "text-max-width": 120,
          "z-index": -1
        }
      },
      {
        selector: "node[isLoopBadge]",
        style: {
          "shape": "round-rectangle",
          "label": "data(label)",
          "background-color": ele => ele.data("loopKind") === "B" ? "rgba(249,115,22,0.98)" : "rgba(34,197,94,0.98)",
          "border-color": ele => ele.data("loopKind") === "B" ? "#f97316" : "#22c55e",
          "border-width": 2,
          "padding": 8,
          "width": 52,
          "height": 32,
          "font-size": 14,
          "font-weight": "bold",
          "color": "#fff",
          "text-outline-color": "#0f172a",
          "text-outline-width": 2,
          "text-valign": "center",
          "text-halign": "center",
          "z-index": 999
        }
      },
      {
        selector: "edge",
        style: {
          "width": ele => ele.data("width") ?? 2,
          "curve-style": ele => ele.data("curveStyle") || "bezier",
          "opacity": 0.9,
          "target-arrow-shape": "triangle",
          "target-arrow-color": ele => ele.data("color") || edgeColor(ele),
          "line-color": ele => ele.data("color") || edgeColor(ele),
          "line-style": ele => (ele.data("lineStyle") || (ele.data("type") === "negative" ? "dashed" : "solid")),
          "label": "data(label)",
          "font-size": ele => ele.data("fontSize") ?? 9,
          "font-family": ele => ele.data("fontFamily") || undefined,
          "text-background-opacity": 0.9,
          "text-background-color": theme.nodeOutline,
          "text-background-padding": 1.5,
          "color": ele => ele.data("textColor") || theme.nodeText,
          "arrow-scale": ele => ele.data("arrowScale") ?? 1
        }
      },
      {
        selector: "edge[loopKind = 'R']",
        style: {
          "line-style": "solid",
          "width": 2.4
        }
      },
      {
        selector: "edge[loopKind = 'B']",
        style: {
          "line-style": "dashed",
          "width": 2.4
        }
      },
      {
        selector: ".highlighted",
        style: {
          "border-width": 3,
          "border-color": "#facc15",
          "line-color": "#facc15",
          "target-arrow-color": "#facc15"
        }
      }
    ],
    layout: {
      name: "cose",
      animate: true,
      animationDuration: 600
    },
    wheelSensitivity: 0.2
  });

  cy.on("tap", "node", evt => {
    if (evt.target.data("isLoopBadge")) return;
    const data = evt.target.data();
    updateDetailsPanel("Node", data);
  });

  cy.on("tap", "edge", evt => {
    const data = evt.target.data();
    updateDetailsPanel("Edge", data);
  });

  cy.on("tap", evt => {
    if (evt.target === cy) {
      updateDetailsPanel(null, null);
    }
  });

  cy.on("zoom pan", () => {
    updateLoopLabelsOverlayPosition();
    updateStatusBar();
  });
}

function groupColor(group) {
  if (!group) return "#94a3b8";
  const g = String(group).toLowerCase();
  if (g.includes("social")) return "#f97316";
  if (g.includes("economic") || g.includes("econ")) return "#22c55e";
  if (g.includes("env") || g.includes("climate")) return "#38bdf8";
  if (g.includes("policy")) return "#a855f7";
  if (g.includes("infrastructure") || g.includes("infra")) return "#eab308";
  return "#94a3b8";
}

function edgeColor(edge) {
  const theme = getTheme();
  const type = edge.data("type");
  if (type === "negative") return theme.edgeNegative;
  if (type === "positive") return theme.edgePositive;
  return theme.edgeNeutral;
}

function updateDetailsPanel(kind, data) {
  const el = document.getElementById("details-panel");
  if (!el) return;
  if (!kind || !data) {
    el.textContent = "Click a node or edge to inspect its attributes.";
    return;
  }
  const lines = [`${kind}`, "──────────────"];
  Object.keys(data).forEach(key => {
    lines.push(`${key}: ${JSON.stringify(data[key])}`);
  });
  el.textContent = lines.join("\n");
}

function setStatus(message, isError = false) {
  const el = document.getElementById("script-status");
  if (el) {
    el.textContent = message || "";
    el.className = "status-bar " + (isError ? "error" : "ok");
  }
  const msgEl = document.getElementById("status-message");
  if (msgEl) msgEl.textContent = message || "Ready";
}

function updateDocTitle(titleText) {
  currentDocTitle = titleText || "";
  const el = document.getElementById("doc-title-display");
  const fallback = document.querySelector(".header-subtitle-fallback");
  if (el) {
    if (currentDocTitle) {
      el.textContent = currentDocTitle;
      el.classList.remove("hidden");
    } else {
      el.textContent = "";
      el.classList.add("hidden");
    }
  }
  if (fallback) fallback.classList.toggle("hidden", !!currentDocTitle);
}

const LEGEND_VISIBLE_STORAGE_KEY = "nthmap-legend-visible";
let legendPanelVisible = (() => {
  try {
    const v = localStorage.getItem(LEGEND_VISIBLE_STORAGE_KEY);
    if (v === "false") return false;
    if (v === "true") return true;
  } catch (_) {}
  return true;
})();

function updateLegendPanel(legendConfig, explicitLoops = []) {
  currentLegend = legendConfig || null;
  const wrap = document.getElementById("legend-panel-wrap");
  const titleEl = document.getElementById("legend-panel-title");
  const descEl = document.getElementById("legend-panel-description");
  const listEl = document.getElementById("legend-panel-items");
  const footerLegend = document.getElementById("graph-legend-full");
  if (!currentLegend && (!explicitLoops || explicitLoops.length === 0)) {
    wrap.classList.add("hidden");
    return;
  }
  wrap.classList.toggle("hidden", !legendPanelVisible);
  if (!wrap) return;
  const baseItems = currentLegend ? currentLegend.items : [];
  const loopItems = explicitLoops.map(l => {
    const rawKind = (l.meta.kind || l.meta.type || "B").toString().toUpperCase();
    const kind = rawKind === "R" || rawKind.startsWith("REINFORC") ? "R" : "B";
    const label = l.meta.label || l.meta.description || (kind === "R" ? "Reinforcing loop" : "Balancing loop");
    return { symbol: l.name, label };
  });
  const allItems = [...baseItems];
  if (loopItems.length > 0) {
    allItems.push({ symbol: "---", label: "Loop labels (shown on diagram):" });
    allItems.push(...loopItems);
  }
  if (!currentLegend && (!explicitLoops || explicitLoops.length === 0)) {
    wrap.classList.add("hidden");
    if (footerLegend) footerLegend.innerHTML = "";
    return;
  }
  if (allItems.length > 0) {
    legendPanelVisible = true;
    try { localStorage.setItem(LEGEND_VISIBLE_STORAGE_KEY, "true"); } catch (_) {}
  }
  wrap.classList.toggle("hidden", !legendPanelVisible);
  if (titleEl) titleEl.textContent = currentLegend ? currentLegend.title : "Legend";
  if (descEl) {
    descEl.textContent = currentLegend ? currentLegend.description : "Diagram symbols and loop labels.";
    descEl.style.display = (currentLegend && currentLegend.description) || loopItems.length > 0 ? "" : "none";
  }
  if (listEl) {
    listEl.innerHTML = allItems.map(it =>
      `<li><span class="legend-symbol">${escapeHtml(it.symbol)}</span><span class="legend-meaning">${escapeHtml(it.label)}</span></li>`
    ).join("");
  }
  if (footerLegend) {
    footerLegend.innerHTML = allItems.map(it => {
      const isSep = it.symbol === "---";
      const cls = isSep ? "graph-legend-row graph-legend-heading" : "graph-legend-row";
      return `<span class="${cls}">${isSep ? "" : "<span class=\"graph-legend-symbol\">" + escapeHtml(it.symbol) + "</span> "}<span class="graph-legend-meaning">${escapeHtml(it.label)}</span></span>`;
    }).join("");
  }
  if (!currentLegend && explicitLoops.length > 0) {
    currentLegend = { title: "Legend", description: "", items: allItems };
  }
}

function toggleLegendPanelVisibility() {
  legendPanelVisible = !legendPanelVisible;
  try {
    localStorage.setItem(LEGEND_VISIBLE_STORAGE_KEY, String(legendPanelVisible));
  } catch (_) {}
  const wrap = document.getElementById("legend-panel-wrap");
  if (wrap) {
    wrap.classList.toggle("hidden", !legendPanelVisible || !currentLegend);
  }
}

function escapeHtml(s) {
  const div = document.createElement("div");
  div.textContent = s;
  return div.innerHTML;
}

function updateStatusBar() {
  if (editor) {
    const pos = editor.getCursorPosition();
    const posEl = document.getElementById("status-position");
    if (posEl) posEl.textContent = `Ln ${pos.row + 1}, Col ${pos.column + 1}`;
  }
  if (cy) {
    const z = Math.round(cy.zoom() * 100);
    const zoomEl = document.getElementById("status-zoom");
    if (zoomEl) zoomEl.textContent = z + "%";
  }
}

function clearLists() {
  const loopsList = document.getElementById("loops-list");
  const leverageList = document.getElementById("leverage-list");
  const sectionsList = document.getElementById("sections-list");
  if (loopsList) loopsList.innerHTML = "";
  if (leverageList) leverageList.innerHTML = "";
  if (sectionsList) sectionsList.innerHTML = "";
}

function updateSectionsList(sections) {
  const ul = document.getElementById("sections-list");
  if (!ul) return;
  ul.innerHTML = "";
  if (!sections || sections.length === 0) {
    const li = document.createElement("li");
    li.textContent = "No sections defined. Use section(\"Name\", [\"nodeId1\", \"nodeId2\"]) in your script.";
    li.classList.add("analysis-note");
    ul.appendChild(li);
    return;
  }
  sections.forEach(sec => {
    const li = document.createElement("li");
    li.classList.add("section-list-item");
    const title = document.createElement("strong");
    title.textContent = sec.name;
    li.appendChild(title);
    const nodesSpan = document.createElement("span");
    nodesSpan.className = "section-nodes";
    nodesSpan.textContent = " " + sec.nodeIds.join(", ");
    li.appendChild(nodesSpan);
    ul.appendChild(li);
  });
}

const GRAPH_DEFAULTS = {
  nodeFontSize: 10,
  nodeTextColor: null,
  nodeTextOutlineColor: null,
  nodeTextOutlineWidth: 2,
  nodeTextMaxWidth: 80,
  nodeBorderWidth: 1.5,
  nodeFontFamily: null,
  edgeFontSize: 9,
  edgeWidth: 2,
  edgeLineStyle: null,
  edgeArrowScale: 1,
  edgeCurveStyle: "bezier",
  edgeFontFamily: null,
  layout: "cose",
  backgroundColor: null,
  sectionPadding: 20,
  sectionBackgroundColor: "rgba(79,70,229,0.08)",
  sectionBorderColor: "rgba(79,70,229,0.5)",
  sectionBorderWidth: 1.5,
  sectionBorderStyle: "dashed",
  sectionFontFamily: null,
  sectionTextColor: null,
  showNodeLabels: true
};

let currentGraphDefaults = { ...GRAPH_DEFAULTS };

function applyGraphDefaultsToStyle(defaults) {
  currentGraphDefaults = { ...GRAPH_DEFAULTS, ...(defaults || {}) };
  const graphEl = document.getElementById("graph");
  if (graphEl) {
    if (currentGraphDefaults.backgroundColor) {
      graphEl.style.background = currentGraphDefaults.backgroundColor;
    } else {
      graphEl.style.background = "";
    }
  }
  if (!cy) return;
  const style = cy.style();
  // Graph background
  style.selector("core").style("background-color", currentGraphDefaults.backgroundColor || undefined);
  // Section containers
  style
    .selector("node[isSection]")
    .style({
      "background-color": currentGraphDefaults.sectionBackgroundColor || GRAPH_DEFAULTS.sectionBackgroundColor,
      "border-color": currentGraphDefaults.sectionBorderColor || GRAPH_DEFAULTS.sectionBorderColor,
      "border-width":
        typeof currentGraphDefaults.sectionBorderWidth === "number"
          ? currentGraphDefaults.sectionBorderWidth
          : GRAPH_DEFAULTS.sectionBorderWidth,
      "border-style": currentGraphDefaults.sectionBorderStyle || GRAPH_DEFAULTS.sectionBorderStyle,
      "padding":
        typeof currentGraphDefaults.sectionPadding === "number"
          ? currentGraphDefaults.sectionPadding
          : GRAPH_DEFAULTS.sectionPadding,
      "font-family": currentGraphDefaults.sectionFontFamily || undefined,
      "color": currentGraphDefaults.sectionTextColor || undefined
    });
  style.update();
}

function runNthmapScript(code) {
  const nodes = [];
  const edges = [];
  const explicitLoops = [];
  const sections = [];
  const defaults = { ...GRAPH_DEFAULTS };
  let docTitle = "";
  let legendConfig = null;

  function section(name, nodeIds) {
    sections.push({
      name: String(name),
      nodeIds: (Array.isArray(nodeIds) ? nodeIds : [nodeIds]).map(x => String(x))
    });
  }

  function title(t) {
    docTitle = t != null ? String(t) : "";
  }

  function legend(config) {
    if (config == null) return;
    if (typeof config === "string") {
      legendConfig = { title: config, description: "", items: [] };
      return;
    }
    legendConfig = {
      title: config.title != null ? String(config.title) : "Legend",
      description: config.description != null ? String(config.description) : "",
      items: Array.isArray(config.items) ? config.items.map(it => ({
        symbol: it.symbol != null ? String(it.symbol) : "",
        label: it.label != null ? String(it.label) : ""
      })) : []
    };
  }

  function option(key, value) {
    if (typeof key === "object" && key !== null) {
      Object.assign(defaults, key);
    } else if (key != null) {
      defaults[key] = value;
    }
    return defaults;
  }

  function node(id, options = {}) {
    const o = options;
    nodes.push({
      id: String(id),
      label: o.label != null ? o.label : String(id),
      group: o.group ?? null,
      shape: o.shape ?? "ellipse",
      size: o.size ?? 36,
      color: o.color ?? null,
      borderColor: o.borderColor ?? null,
      borderWidth: o.borderWidth ?? defaults.nodeBorderWidth,
      kind: o.kind ?? o.type ?? null,
      fontSize: o.fontSize ?? o.font ?? defaults.nodeFontSize,
      fontFamily: o.fontFamily ?? defaults.nodeFontFamily,
      textColor: o.textColor ?? o.color ?? defaults.nodeTextColor,
      textOutlineColor: o.textOutlineColor ?? defaults.nodeTextOutlineColor,
      textOutlineWidth: o.textOutlineWidth ?? defaults.nodeTextOutlineWidth,
      textMaxWidth: o.textMaxWidth ?? defaults.nodeTextMaxWidth,
      padding: o.padding ?? null,
      labelOffsetX: typeof o.labelOffsetX === "number" ? o.labelOffsetX : (o.labelOffset && typeof o.labelOffset.x === "number" ? o.labelOffset.x : null),
      labelOffsetY: typeof o.labelOffsetY === "number" ? o.labelOffsetY : (o.labelOffset && typeof o.labelOffset.y === "number" ? o.labelOffset.y : null)
    });
  }

  function edge(fromId, toId, options = {}) {
    const o = options;
    const label = o.label ?? o.sign ?? "+";
    const type =
      o.type ??
      (label === "-" ? "negative" : label === "+" ? "positive" : "neutral");
    edges.push({
      id: `${fromId}->${toId}@${edges.length}`,
      source: String(fromId),
      target: String(toId),
      label,
      type,
      description: o.description ?? null,
      weight: typeof o.weight === "number" ? o.weight : 1,
      width: o.width ?? defaults.edgeWidth,
      fontSize: o.fontSize ?? o.font ?? defaults.edgeFontSize,
      color: o.color ?? null,
      lineStyle: o.lineStyle ?? o.dashed ?? (type === "negative" ? "dashed" : "solid") ?? defaults.edgeLineStyle,
      arrowScale: o.arrowScale ?? defaults.edgeArrowScale,
      curveStyle: o.curveStyle ?? defaults.edgeCurveStyle,
      textColor: o.textColor ?? null,
      fontFamily: o.fontFamily ?? defaults.edgeFontFamily
    });
  }

  function loop(name, nodeSequence, options = {}) {
    explicitLoops.push({
      name: String(name),
      nodeSequence: nodeSequence.map(x => String(x)),
      meta: options || {}
    });
  }

  const fn = new Function("node", "edge", "loop", "option", "title", "legend", "section", `"use strict";\n${code}\n`);
  fn(node, edge, loop, option, title, legend, section);

  return { nodes, edges, explicitLoops, sections, defaults, docTitle, legend: legendConfig };
}

function validateGraph(nodes, edges) {
  const warnings = [];
  const nodeIds = new Set();
  nodes.forEach(n => {
    if (nodeIds.has(n.id)) warnings.push(`Duplicate node id: ${n.id}`);
    nodeIds.add(n.id);
  });
  const orphanEdges = edges.filter(e => !nodeIds.has(e.source) || !nodeIds.has(e.target));
  orphanEdges.forEach(e => {
    if (!nodeIds.has(e.source)) warnings.push(`Edge references missing source node: ${e.source}`);
    if (!nodeIds.has(e.target)) warnings.push(`Edge references missing target node: ${e.target}`);
  });
  return { warnings, filteredEdges: edges.filter(e => nodeIds.has(e.source) && nodeIds.has(e.target)) };
}

function buildGraphElements(nodes, edges, sections = []) {
  const { warnings, filteredEdges } = validateGraph(nodes, edges);
  const nodeIds = new Set(nodes.map(n => n.id));
  const elements = [];

  const nodeToSection = new Map();
  sections.forEach(sec => {
    sec.nodeIds.forEach(nid => {
      if (nodeIds.has(nid)) nodeToSection.set(nid, sec.name);
    });
  });

  const sectionIdByName = new Map();
  sections.forEach((sec, idx) => {
    const sid = "section-" + idx;
    sectionIdByName.set(sec.name, sid);
    elements.push({
      group: "nodes",
      data: {
        id: sid,
        label: sec.name,
        parent: null,
        isSection: true
      }
    });
  });

  nodes.forEach(n => {
    const parentName = nodeToSection.get(n.id);
    const parentId = parentName ? sectionIdByName.get(parentName) : null;
    elements.push({
      group: "nodes",
      data: {
        ...n,
        parent: parentId || undefined
      }
    });
  });

  filteredEdges.forEach(e => {
    elements.push({
      group: "edges",
      data: e
    });
  });

  return { elements, nodes, edges: filteredEdges, warnings, sections };
}

function detectCycles(nodes, edges, maxDepth = 8) {
  const adj = new Map();
  edges.forEach(e => {
    if (!adj.has(e.source)) adj.set(e.source, []);
    adj.get(e.source).push(e);
  });

  const cycles = [];
  const blocked = new Set();
  const stack = [];

  function dfs(start, v, depth) {
    blocked.add(v);
    stack.push(v);

    const outgoing = adj.get(v) || [];
    for (const edge of outgoing) {
      const w = edge.target;
      if (w === start && stack.length >= 2) {
        cycles.push(stack.slice().concat(start));
      } else if (!blocked.has(w) && depth < maxDepth) {
        dfs(start, w, depth + 1);
      }
    }

    stack.pop();
    blocked.delete(v);
  }

  nodes.forEach(node => {
    dfs(node.id, node.id, 1);
  });

  const canonical = new Set();
  const simpleCycles = [];

  cycles.forEach(path => {
    const cycle = path.slice(0, -1);
    if (cycle.length < 2) return;
    const minId = cycle.reduce((a, b) => (a < b ? a : b));
    while (cycle[0] !== minId) {
      cycle.push(cycle.shift());
    }
    const key = cycle.join("->");
    if (!canonical.has(key)) {
      canonical.add(key);
      simpleCycles.push(cycle);
    }
  });

  return simpleCycles;
}

function classifyLoop(nodes, edges, cycle) {
  let negativeEdges = 0;
  for (let i = 0; i < cycle.length; i++) {
    const from = cycle[i];
    const to = cycle[(i + 1) % cycle.length];
    const edge = edges.find(e => e.source === from && e.target === to);
    if (edge && edge.type === "negative") {
      negativeEdges++;
    }
  }
  const kind = negativeEdges % 2 === 0 ? "R" : "B";
  return { kind, negativeEdges };
}

const LOOP_BADGE_EDGE_OFFSET = 0.5;

function nodeAbsolutePosition(node) {
  let x = 0, y = 0;
  let n = node;
  while (n && n.length) {
    const p = n.position();
    x += p.x;
    y += p.y;
    const parentId = n.data("parent");
    n = parentId ? cy.getElementById(parentId) : null;
  }
  return { x, y };
}

/** Nudge node labels away from nearby nodes to reduce overlap (called after layout). Capped so labels stay visible. */
function applyLabelOverlapOffsets() {
  if (!cy || currentGraphDefaults.showNodeLabels === false) return;
  const contentNodes = cy.nodes().filter(n => !n.data("isSection") && !n.data("isLoopBadge"));
  const overlapThreshold = 85;
  const nudge = 8;
  const maxOffset = 24;

  contentNodes.forEach(node => {
    const pos = node.position();
    let dx = 0;
    let dy = 0;

    contentNodes.forEach(other => {
      if (other.id() === node.id()) return;
      const opos = other.position();
      const dist = Math.sqrt(Math.pow(opos.x - pos.x, 2) + Math.pow(opos.y - pos.y, 2));
      if (dist < overlapThreshold && dist > 1) {
        const nx = (pos.x - opos.x) / dist;
        const ny = (pos.y - opos.y) / dist;
        dx += nx * nudge;
        dy += ny * nudge;
      }
    });

    if (dx !== 0 || dy !== 0) {
      const cap = v => Math.max(-maxOffset, Math.min(maxOffset, Math.round(v)));
      node.data("labelOffsetX", cap((node.data("labelOffsetX") || 0) + dx));
      node.data("labelOffsetY", cap((node.data("labelOffsetY") || 0) + dy));
    }
  });

  cy.style().update();
}

/** Update HTML overlay loop badge positions (called on pan/zoom). */
function updateLoopLabelsOverlayPosition() {
  if (!cy || !lastAllLoopsForLabels.length) return;
  const overlay = document.getElementById("loop-labels-overlay");
  if (!overlay) return;
  const badges = overlay.querySelectorAll(".loop-label-badge");
  lastAllLoopsForLabels.forEach((loop, i) => {
    if (!badges[i]) return;
    const L = loop.nodes.length;
    const edgeIdx = i % L;
    const fromId = loop.nodes[edgeIdx];
    const toId = loop.nodes[(edgeIdx + 1) % L];
    const fromNode = cy.getElementById(fromId);
    const toNode = cy.getElementById(toId);
    if (!fromNode.length) return;
    const r1 = fromNode.renderedPosition();
    const r2 = toNode.length ? toNode.renderedPosition() : r1;
    const nudge = 6;
    let midX = (r1.x + r2.x) / 2 + (i % 5) * nudge - nudge * 2;
    let midY = (r1.y + r2.y) / 2 + (i % 3) * nudge - nudge;
    badges[i].style.left = midX + "px";
    badges[i].style.top = midY + "px";
  });
}

function addLoopLabelsOnGraph(allLoops) {
  if (!cy || !allLoops || allLoops.length === 0) return;
  const overlay = document.getElementById("loop-labels-overlay");
  if (!overlay) return;
  overlay.innerHTML = "";
  lastAllLoopsForLabels = allLoops;

  allLoops.forEach((loop, idx) => {
    const L = loop.nodes.length;
    const edgeIdx = idx % L;
    const fromId = loop.nodes[edgeIdx];
    const toId = loop.nodes[(edgeIdx + 1) % L];
    const fromNode = cy.getElementById(fromId);
    const toNode = cy.getElementById(toId);
    if (!fromNode.length) return;
    const r1 = fromNode.renderedPosition();
    const r2 = toNode.length ? toNode.renderedPosition() : r1;
    let midX = (r1.x + r2.x) / 2;
    let midY = (r1.y + r2.y) / 2;
    const nudge = 6;
    midX += (idx % 5) * nudge - nudge * 2;
    midY += (idx % 3) * nudge - nudge;

    const badge = document.createElement("div");
    badge.className = "loop-label-badge " + (loop.kind === "R" ? "reinforcing" : "balancing");
    badge.textContent = loop.id;
    badge.style.left = midX + "px";
    badge.style.top = midY + "px";
    overlay.appendChild(badge);
  });
}

/** Return loop label positions in model (graph) coordinates for export. */
function getLoopLabelPositionsForExport() {
  if (!cy || !lastAllLoopsForLabels.length) return [];
  const out = [];
  lastAllLoopsForLabels.forEach((loop, idx) => {
    const L = loop.nodes.length;
    const edgeIdx = idx % L;
    const fromId = loop.nodes[edgeIdx];
    const toId = loop.nodes[(edgeIdx + 1) % L];
    const fromNode = cy.getElementById(fromId);
    const toNode = cy.getElementById(toId);
    if (!fromNode.length) return;
    const p1 = nodeAbsolutePosition(fromNode);
    const p2 = toNode.length ? nodeAbsolutePosition(toNode) : p1;
    out.push({
      id: loop.id,
      kind: loop.kind || "R",
      x: (p1.x + p2.x) / 2,
      y: (p1.y + p2.y) / 2
    });
  });
  return out;
}

function applyLoopStyling(autoLoops, edges) {
  if (!cy) return;
  cy.edges().forEach(e => {
    e.removeData("loopKind");
  });

  autoLoops.forEach(loop => {
    for (let i = 0; i < loop.nodes.length; i++) {
      const from = loop.nodes[i];
      const to = loop.nodes[(i + 1) % loop.nodes.length];
      const edge = cy.edges().filter(ed => ed.data("source") === from && ed.data("target") === to).first();
      if (edge) {
        edge.data("loopKind", loop.kind);
      }
    }
  });
}

function loopKey(nodes) {
  return nodes.join("->");
}

function updateLoopsList(autoLoops, explicitLoops) {
  const ul = document.getElementById("loops-list");
  if (!ul) return;
  ul.innerHTML = "";

  const all = [];
  let idx = 1;
  autoLoops.forEach(loop => {
    const key = loopKey(loop.nodes);
    all.push({
      id: `L${idx++}`,
      nodes: loop.nodes,
      kind: loop.kind,
      source: "auto",
      key,
      label: loopLabelsMap.get(key) || null
    });
  });

  explicitLoops.forEach(loop => {
    const nodes = loop.nodeSequence;
    const key = loopKey(nodes);
    const scriptLabel = loop.meta.label || loop.meta.description || null;
    const rawKind = (loop.meta.kind || loop.meta.type || "B").toString().toUpperCase();
    const kind = rawKind === "R" || rawKind.startsWith("REINFORC") ? "R" : "B";
    all.push({
      id: loop.name,
      nodes,
      kind,
      source: "script",
      key,
      label: scriptLabel || loopLabelsMap.get(key) || null
    });
  });

  all.forEach(loop => {
    const li = document.createElement("li");
    li.classList.add("loop-list-item");

    const tag = document.createElement("span");
    tag.classList.add("loop-tag", "loop-tag-" + (loop.kind === "B" ? "b" : "r"));
    tag.textContent = loop.kind === "B" ? "B" : "R";
    li.appendChild(tag);

    const text = document.createElement("span");
    text.classList.add("loop-path");
    text.textContent = `${loop.id}: ${loop.nodes.join(" → ")} (${loop.source})`;
    li.appendChild(text);

    const labelWrap = document.createElement("div");
    labelWrap.classList.add("loop-label-wrap");
    const labelInput = document.createElement("input");
    labelInput.type = "text";
    labelInput.classList.add("loop-label-input");
    labelInput.placeholder = "Add label for this loop…";
    labelInput.value = loop.label || "";
    labelInput.setAttribute("aria-label", "Label for feedback loop");
    labelInput.addEventListener("change", () => {
      const val = labelInput.value.trim();
      if (val) loopLabelsMap.set(loop.key, val);
      else loopLabelsMap.delete(loop.key);
    });
    labelInput.addEventListener("blur", () => {
      const val = labelInput.value.trim();
      if (val) loopLabelsMap.set(loop.key, val);
      else loopLabelsMap.delete(loop.key);
    });
    labelWrap.appendChild(labelInput);
    li.appendChild(labelWrap);

    li.addEventListener("mouseenter", () => {
      if (!cy) return;
      cy.elements().removeClass("highlighted");
      for (let i = 0; i < loop.nodes.length; i++) {
        const from = loop.nodes[i];
        const to = loop.nodes[(i + 1) % loop.nodes.length];
        const edge = cy.edges().filter(e => e.data("source") === from && e.data("target") === to).first();
        if (edge) edge.addClass("highlighted");
      }
    });

    li.addEventListener("mouseleave", () => {
      if (!cy) return;
      cy.elements().removeClass("highlighted");
    });

    ul.appendChild(li);
  });
}

function computeLeveragePoints(nodes, edges, topN = 5) {
  const degree = new Map();
  nodes.forEach(n => degree.set(n.id, 0));
  edges.forEach(e => {
    degree.set(e.source, (degree.get(e.source) || 0) + 1);
    degree.set(e.target, (degree.get(e.target) || 0) + 1);
  });
  const arr = nodes.map(n => ({
    id: n.id,
    label: n.label,
    group: n.group,
    degree: degree.get(n.id) || 0
  }));
  arr.sort((a, b) => b.degree - a.degree);
  return arr.slice(0, topN);
}

function updateLeverageList(leveragePoints) {
  const ul = document.getElementById("leverage-list");
  if (!ul) return;
  ul.innerHTML = "";
  leveragePoints.forEach(lp => {
    const li = document.createElement("li");
    li.textContent = `${lp.label} (deg = ${lp.degree})`;
    ul.appendChild(li);
  });
}

function getGraphFromScript(code) {
  const spec = runNthmapScript(code || "");
  const built = buildGraphElements(spec.nodes, spec.edges);
  return {
    nodes: built.nodes,
    edges: built.edges,
    elements: built.elements,
    warnings: built.warnings,
    explicitLoops: spec.explicitLoops,
    defaults: spec.defaults,
    docTitle: spec.docTitle,
    legend: spec.legend
  };
}

function graphToScript(nodes, edges, explicitLoops = []) {
  const lines = ["// nthmap – generated from import", ""];
  nodes.forEach(n => {
    const opts = [];
    if (n.label && n.label !== n.id) opts.push(`label: ${JSON.stringify(n.label)}`);
    if (n.group) opts.push(`group: ${JSON.stringify(n.group)}`);
    if (n.shape && n.shape !== "ellipse") opts.push(`shape: ${JSON.stringify(n.shape)}`);
    if (n.size && n.size !== 36) opts.push(`size: ${n.size}`);
    if (n.color) opts.push(`color: ${JSON.stringify(n.color)}`);
    lines.push(`node(${JSON.stringify(n.id)}, { ${opts.join(", ")} });`);
  });
  lines.push("");
  edges.forEach(e => {
    const opts = [];
    if (e.label) opts.push(`label: ${JSON.stringify(e.label)}`);
    if (e.type) opts.push(`type: ${JSON.stringify(e.type)}`);
    if (e.description) opts.push(`description: ${JSON.stringify(e.description)}`);
    lines.push(`edge(${JSON.stringify(e.source)}, ${JSON.stringify(e.target)}, { ${opts.join(", ")} });`);
  });
  explicitLoops.forEach(l => {
    const opts = [`type: ${JSON.stringify(l.meta.type || l.meta.kind || "B")}`];
    if (l.meta.label) opts.push(`label: ${JSON.stringify(l.meta.label)}`);
    lines.push(`loop(${JSON.stringify(l.name)}, [${l.nodeSequence.join(", ")}], { ${opts.join(", ")} });`);
  });
  return lines.join("\n");
}

function exportJSON() {
  try {
    const { nodes, edges } = getGraphFromScript(getScript());
    const json = JSON.stringify({ nodes, edges }, null, 2);
    const blob = new Blob([json], { type: "application/json;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = "nthmap-graph.json";
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 0);
    setStatus("Exported JSON.");
  } catch (err) {
    setStatus(err.message || "Export failed", true);
  }
}

function escapeCsvCell(val) {
  const s = String(val == null ? "" : val);
  if (/[",\r\n]/.test(s)) return `"${s.replace(/"/g, '""')}"`;
  return s;
}

function exportNodesCSV() {
  try {
    const { nodes } = getGraphFromScript(getScript());
    const header = "id,label,group,shape,size,color";
    const rows = nodes.map(n => [n.id, n.label, n.group || "", n.shape || "", n.size || "", n.color || ""].map(escapeCsvCell).join(","));
    const csv = [header, ...rows].join("\r\n");
    const blob = new Blob([csv], { type: "text/csv;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = "nthmap-nodes.csv";
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 0);
    setStatus("Exported nodes CSV.");
  } catch (err) {
    setStatus(err.message || "Export failed", true);
  }
}

function exportEdgesCSV() {
  try {
    const { edges } = getGraphFromScript(getScript());
    const header = "source,target,label,type,description";
    const rows = edges.map(e => [e.source, e.target, e.label || "", e.type || "", e.description || ""].map(escapeCsvCell).join(","));
    const csv = [header, ...rows].join("\r\n");
    const blob = new Blob([csv], { type: "text/csv;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = "nthmap-edges.csv";
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 0);
    setStatus("Exported edges CSV.");
  } catch (err) {
    setStatus(err.message || "Export failed", true);
  }
}

function parseCSV(text) {
  const rows = [];
  let row = [];
  let cell = "";
  let inQuotes = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (inQuotes) {
      if (c === '"') {
        if (text[i + 1] === '"') {
          cell += '"';
          i++;
        } else inQuotes = false;
      } else cell += c;
    } else {
      if (c === '"') inQuotes = true;
      else if (c === ",") {
        row.push(cell);
        cell = "";
      } else if (c === "\r" || c === "\n") {
        row.push(cell);
        cell = "";
        if (row.some(x => x.length)) rows.push(row);
        row = [];
        if (c === "\r" && text[i + 1] === "\n") i++;
      } else cell += c;
    }
  }
  row.push(cell);
  if (row.some(x => x.length)) rows.push(row);
  return rows;
}

function importJSON(file) {
  const reader = new FileReader();
  reader.onload = () => {
    try {
      const data = JSON.parse(reader.result);
      const nodes = Array.isArray(data.nodes) ? data.nodes : [];
      const edges = Array.isArray(data.edges) ? data.edges : [];
      const script = graphToScript(nodes, edges, []);
      setScript(script);
      setStatus(`Imported ${nodes.length} nodes, ${edges.length} edges. Click Run ▶ to render.`);
      run();
    } catch (err) {
      setStatus(err.message || "Invalid JSON", true);
    }
  };
  reader.readAsText(file, "UTF-8");
}

function importCSV(file) {
  const reader = new FileReader();
  reader.onload = () => {
    try {
      const rows = parseCSV(reader.result);
      if (rows.length < 2) {
        setStatus("CSV must have a header row and at least one data row.", true);
        return;
      }
      const header = rows[0].map(h => String(h).trim().toLowerCase());
      const isNodes = header.includes("id") && header.includes("label");
      const isEdges = header.includes("source") && header.includes("target");
      if (isNodes) {
        const nodes = [];
        for (let i = 1; i < rows.length; i++) {
          const row = rows[i];
          const get = (name) => {
            const idx = header.indexOf(name);
            return idx >= 0 && row[idx] !== undefined ? String(row[idx]).trim() : "";
          };
          nodes.push({
            id: get("id") || String(i),
            label: get("label") || get("id") || String(i),
            group: get("group") || null,
            shape: get("shape") || "ellipse",
            size: parseInt(get("size"), 10) || 36,
            color: get("color") || null
          });
        }
        setScript(graphToScript(nodes, [], []));
        setStatus(`Imported ${nodes.length} nodes from CSV. Click Run ▶ to render.`);
      } else if (isEdges) {
        const edgeIds = new Set();
        const edges = [];
        for (let i = 1; i < rows.length; i++) {
          const row = rows[i];
          const get = (name) => {
            const idx = header.indexOf(name);
            return idx >= 0 && row[idx] !== undefined ? String(row[idx]).trim() : "";
          };
          const source = get("source");
          const target = get("target");
          if (!source || !target) continue;
          edgeIds.add(source);
          edgeIds.add(target);
          const label = get("label") || "+";
          const type = get("type") || (label === "-" ? "negative" : "positive");
          edges.push({ source, target, label, type, description: get("description") || null });
        }
        const nodes = Array.from(edgeIds).map(id => ({ id, label: id, group: null, shape: "ellipse", size: 36, color: null }));
        setScript(graphToScript(nodes, edges, []));
        setStatus(`Imported ${nodes.length} nodes, ${edges.length} edges from CSV. Click Run ▶ to render.`);
      } else {
        setStatus("CSV must have either (id, label) for nodes or (source, target) for edges.", true);
        return;
      }
      run();
    } catch (err) {
      setStatus(err.message || "Invalid CSV", true);
    }
  };
  reader.readAsText(file, "UTF-8");
}

function getExportScale() {
  const sel = document.getElementById("export-scale-select");
  return (sel && parseInt(sel.value, 10)) || 1;
}

function getIncludeLegendInExport() {
  const cb = document.getElementById("export-include-legend");
  return cb && cb.checked;
}

/** Fit graph to view then capture the graph area (including overlay labels) as PNG. */
function quickExport() {
  if (!cy) {
    setStatus("Quick export: run the script first.", true);
    return;
  }
  cy.fit(undefined, 20);
  updateLoopLabelsOverlayPosition();
  setTimeout(() => {
    const wrapper = document.querySelector(".graph-wrapper");
    if (!wrapper) {
      setStatus("Quick export: graph area not found.", true);
      return;
    }
    if (typeof html2canvas === "undefined") {
      setStatus("Quick export: html2canvas not loaded. Refresh the page.", true);
      return;
    }
    html2canvas(wrapper, { useCORS: true, logging: false, scale: 2 }).then(canvas => {
      const a = document.createElement("a");
      a.href = canvas.toDataURL("image/png");
      a.download = "nthmap-quick-export.png";
      a.click();
      setStatus("Quick export saved.");
    }).catch(err => {
      setStatus("Quick export failed: " + (err.message || "unknown"), true);
    });
  }, 200);
}

function exportPng() {
  if (!cy) return;
  const theme = getTheme();
  const scale = getExportScale();
  const includeLegend = getIncludeLegendInExport();
  const loopLabels = getLoopLabelPositionsForExport();
  const needComposite = loopLabels.length > 0 || (includeLegend && (currentLegend || currentDocTitle));

  if (!needComposite) {
    const pngData = cy.png({ full: true, bg: theme.exportBg, scale: scale });
    const a = document.createElement("a");
    a.href = pngData;
    a.download = "nthmap-graph.png";
    setTimeout(() => a.click(), 0);
    return;
  }

  const pngData = cy.png({ full: true, bg: theme.exportBg, scale: scale });
  const bbox = cy.elements().boundingBox();
  const canvas = document.createElement("canvas");
  const img = new Image();

  function downloadPng(href) {
    const a = document.createElement("a");
    a.href = href;
    a.download = "nthmap-graph.png";
    setTimeout(() => a.click(), 0);
  }

  img.onerror = () => { downloadPng(pngData); };
  img.onload = () => {
    if (!img.width || !img.height) {
      downloadPng(pngData);
      return;
    }
    canvas.width = img.width;
    canvas.height = img.height;
    const ctx = canvas.getContext("2d");
    ctx.drawImage(img, 0, 0);
    const w = bbox.w || 1;
    const h = bbox.h || 1;
    // Cytoscape full:true export fits graph with aspect ratio preserved (centered)
    const scale = Math.min(img.width / w, img.height / h);
    const offsetX = (img.width - w * scale) / 2;
    const offsetY = (img.height - h * scale) / 2;
    loopLabels.forEach(({ id, kind, x: modelX, y: modelY }) => {
      const px = offsetX + (modelX - bbox.x1) * scale;
      const py = offsetY + (modelY - bbox.y1) * scale;
      drawLoopLabelOnCanvas(ctx, id, kind, px, py);
    });

    if (includeLegend && (currentLegend || currentDocTitle)) {
      const pad = 20;
      const legendH = 120;
      const totalH = canvas.height + (currentDocTitle ? 36 : 0) + (currentLegend ? legendH : 0) + pad * 2;
      const out = document.createElement("canvas");
      out.width = canvas.width + pad * 2;
      out.height = totalH;
      const outCtx = out.getContext("2d");
      outCtx.fillStyle = theme.exportBg;
      outCtx.fillRect(0, 0, out.width, out.height);
      outCtx.drawImage(canvas, pad, pad, canvas.width, canvas.height);
      let y = pad + canvas.height + 16;
      outCtx.fillStyle = theme.nodeText || "#1f2937";
      outCtx.font = "16px system-ui, sans-serif";
      if (currentDocTitle) {
        outCtx.fillText(currentDocTitle, pad, y);
        y += 28;
      }
      if (currentLegend) {
        outCtx.font = "bold 12px system-ui, sans-serif";
        outCtx.fillText(currentLegend.title, pad, y);
        y += 18;
        outCtx.font = "11px system-ui, sans-serif";
        outCtx.fillStyle = "#64748b";
        if (currentLegend.description) {
          const lines = currentLegend.description.match(/.{1,60}(\s|$)/g) || [currentLegend.description];
          lines.forEach(line => { outCtx.fillText(line.trim(), pad, y); y += 14; });
          y += 4;
        }
        currentLegend.items.forEach(it => {
          outCtx.fillStyle = theme.edgePositive || "#22c55e";
          outCtx.fillText(it.symbol, pad, y);
          outCtx.fillStyle = "#64748b";
          outCtx.fillText(it.label, pad + 28, y);
          y += 16;
        });
      }
      downloadPng(out.toDataURL("image/png"));
    } else {
      downloadPng(canvas.toDataURL("image/png"));
    }
  };
  img.src = pngData;
}

function drawLoopLabelOnCanvas(ctx, id, kind, px, py) {
  const isR = kind === "R";
  const bg = isR ? "rgba(34,197,94,0.95)" : "rgba(249,115,22,0.95)";
  const border = isR ? "#22c55e" : "#f97316";
  ctx.font = "bold 12px Inter, system-ui, sans-serif";
  const text = String(id);
  const m = ctx.measureText(text);
  const tw = m.width;
  const th = 16;
  const pad = 10;
  const r = 8;
  const x = px - (tw / 2 + pad);
  const y = py - (th / 2 + 4);
  const w = tw + pad * 2;
  const h = th + 8;
  ctx.fillStyle = bg;
  ctx.strokeStyle = border;
  ctx.lineWidth = 2;
  roundRect(ctx, x, y, w, h, r);
  ctx.fill();
  ctx.stroke();
  ctx.fillStyle = "#fff";
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.fillText(text, px, py);
}

function roundRect(ctx, x, y, w, h, r) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.lineTo(x + w - r, y);
  ctx.quadraticCurveTo(x + w, y, x + w, y + r);
  ctx.lineTo(x + w, y + h - r);
  ctx.quadraticCurveTo(x + w, y + h, x + w - r, y + h);
  ctx.lineTo(x + r, y + h);
  ctx.quadraticCurveTo(x, y + h, x, y + h - r);
  ctx.lineTo(x, y + r);
  ctx.quadraticCurveTo(x, y, x + r, y);
  ctx.closePath();
}

function exportSvg() {
  if (!cy) return;
  const theme = getTheme();
  let svgData = cy.svg({ full: true, bg: theme.exportBg });
  const loopLabels = getLoopLabelPositionsForExport();
  if (loopLabels.length) {
    const labelGroup = loopLabels.map(({ id, kind, x, y }) => {
      const isR = kind === "R";
      const fill = isR ? "#22c55e" : "#f97316";
      const text = String(id);
      const pad = 10;
      const r = 8;
      const w = text.length * 7 + pad * 2;
      const h = 24;
      const rx = x - w / 2;
      const ry = y - h / 2;
      return `<rect x="${rx}" y="${ry}" width="${w}" height="${h}" rx="${r}" fill="${fill}" opacity="0.95" stroke="${fill}" stroke-width="2"/><text x="${x}" y="${y}" text-anchor="middle" dominant-baseline="central" fill="#fff" font-size="12" font-weight="bold" font-family="Inter, system-ui, sans-serif">${escapeXml(text)}</text>`;
    }).join("");
    const insert = `<g id="loop-labels">${labelGroup}</g>`;
    svgData = svgData.replace("</svg>", insert + "</svg>");
  }
  const blob = new Blob([svgData], { type: "image/svg+xml;charset=utf-8" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = "nthmap-graph.svg";
  setTimeout(() => a.click(), 0);
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

function escapeXml(s) {
  return String(s)
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

function loadExampleScript() {
  const example = `// nthmap example: Clean water access system
// title() and legend() describe the diagram for exports and reports

title("Clean Water Access – Causal Loop Diagram");
legend({
  title: "Legend",
  description: "Factors and relationships affecting community water access and investment.",
  items: [
    { symbol: "+", label: "Reinforcing (same direction)" },
    { symbol: "−", label: "Balancing (opposite direction)" },
    { symbol: "R", label: "Reinforcing feedback loop" },
    { symbol: "B", label: "Balancing feedback loop" }
  ]
});

option({ nodeFontSize: 11, edgeFontSize: 10 });

section("Core", [1, 2, 3]);
section("Health & Economy", [4, 5]);
section("Environment", [6]);

node(1, { label: "Access to Clean Water", group: "core", shape: "ellipse", size: 42, fontSize: 12 });
node(2, { label: "Community Concern", group: "social", shape: "round-rectangle" });
node(3, { label: "Infrastructure Investment", group: "infrastructure", shape: "hexagon" });
node(4, { label: "Waterborne Diseases", group: "health", shape: "diamond", fontSize: 10 });
node(5, { label: "Economic Productivity", group: "economic" });
node(6, { label: "Climate Change Stress", group: "environmental" });

edge(3, 1, { label: "+", type: "positive", description: "More investment improves access", fontSize: 11 });
edge(1, 2, { label: "+", type: "positive" });
edge(2, 3, { label: "+", type: "positive" });

edge(1, 4, { label: "-", type: "negative", description: "Better access lowers disease" });
edge(4, 5, { label: "-", type: "negative" });
edge(5, 3, { label: "+", type: "positive" });

edge(6, 1, { label: "-", type: "negative" });
edge(6, 3, { label: "-", type: "negative" });

loop("B1", [1, 4, 5, 3], { type: "B", label: "Water access balancing loop" });`;

  setScript(example);
}

function run() {
  clearLists();
  setStatus("Running…");

  try {
    const spec = runNthmapScript(getScript());
    const built = buildGraphElements(spec.nodes, spec.edges, spec.sections || []);
    const { elements, nodes, edges, warnings } = built;

    updateDocTitle(spec.docTitle);
    updateLegendPanel(spec.legend, spec.explicitLoops || []);
    updateSectionsList(spec.sections || []);

    createCytoscapeInstance();
    if (!cy) {
      setStatus("Unable to initialize graph engine", true);
      return;
    }

    // Apply visual defaults (background, section styling, fonts)
    applyGraphDefaultsToStyle(spec.defaults);

    cy.add(elements);
    const layoutName = (spec.defaults && spec.defaults.layout) || document.getElementById("layout-select")?.value || "cose";
    const layoutSelect = document.getElementById("layout-select");
    if (layoutSelect && layoutSelect.value !== layoutName) layoutSelect.value = layoutName;

    const positions = spec.defaults && spec.defaults.positions && typeof spec.defaults.positions === "object" ? spec.defaults.positions : null;
    const hasSections = (spec.sections || []).length > 0;
    let internalLayoutName = layoutName || "cose";
    let layoutOpts;

    if (positions && Object.keys(positions).length > 0) {
      // Apply saved positions immediately so they stick (preset layout can mis-handle compounds otherwise)
      cy.nodes().forEach(n => {
        if (n.data("isLoopBadge")) return;
        const p = positions[n.id()];
        if (p && typeof p.x === "number" && typeof p.y === "number") {
          n.position({ x: p.x, y: p.y });
        }
      });
      layoutOpts = { name: "preset", animate: false };
    } else {
      layoutOpts = { name: internalLayoutName, animate: true, animationDuration: 700 };
      // Compact layout variant: map to cose with tighter spacing
      if (internalLayoutName === "compact") {
        internalLayoutName = "cose";
        layoutOpts.name = "cose";
        layoutOpts.idealEdgeLength = 60;
        layoutOpts.nodeRepulsion = 1500;
        layoutOpts.gravity = 1;
        layoutOpts.padding = 10;
      }
      if (hasSections && layoutOpts.padding == null) {
        const secPad = typeof spec.defaults?.sectionPadding === "number" ? spec.defaults.sectionPadding : GRAPH_DEFAULTS.sectionPadding;
        layoutOpts.padding = secPad + 10;
      }
    }

    const layout = cy.layout(layoutOpts);

    const cycles = detectCycles(nodes, edges);
    const autoLoops = cycles.map(nodesSeq => {
      const info = classifyLoop(nodes, edges, nodesSeq);
      return {
        kind: info.kind,
        nodes: nodesSeq,
        negativeEdges: info.negativeEdges
      };
    });

    const allLoopsForLabels = [];
    const explicitKeys = new Set();
    (spec.explicitLoops || []).forEach(loop => {
      const rawKind = (loop.meta.kind || loop.meta.type || "B").toString().toUpperCase();
      const kind = rawKind === "R" || rawKind.startsWith("REINFORC") ? "R" : "B";
      allLoopsForLabels.push({
        id: loop.name,
        nodes: loop.nodeSequence,
        kind
      });
      explicitKeys.add(loopKey(loop.nodeSequence));
    });
    let autoIdx = 1;
    autoLoops.forEach(loop => {
      if (!explicitKeys.has(loopKey(loop.nodes))) {
        allLoopsForLabels.push({ id: "L" + autoIdx++, nodes: loop.nodes, kind: loop.kind });
      }
    });

    applyLoopStyling(autoLoops, edges);
    updateLoopsList(autoLoops, spec.explicitLoops);

    lastAllLoopsForLabels = allLoopsForLabels;
    layout.run();
    layout.promiseOn("layoutstop").then(() => {
      addLoopLabelsOnGraph(lastAllLoopsForLabels);
      applyLabelOverlapOffsets();
      updateStatusBar();
    });

    const leveragePoints = computeLeveragePoints(nodes, edges);
    updateLeverageList(leveragePoints);

    let statusMsg = `OK – ${nodes.length} nodes, ${edges.length} edges, ${autoLoops.length} auto loops`;
    if (warnings && warnings.length > 0) statusMsg += ` (${warnings.length} warning${warnings.length !== 1 ? "s" : ""})`;
    setStatus(statusMsg);
    if (warnings && warnings.length > 0) {
      const statusEl = document.getElementById("script-status");
      if (statusEl) statusEl.title = warnings.join("\n");
    }
    updateStatusBar();
  } catch (err) {
    console.error(err);
    setStatus(String(err.message || err), true);
  }
}

function copyLayoutToClipboard() {
  if (!cy) return;
  const positions = {};
  cy.nodes().forEach(n => {
    if (n.data("isLoopBadge")) return;
    const p = n.position();
    positions[n.id()] = { x: Math.round(p.x * 10) / 10, y: Math.round(p.y * 10) / 10 };
  });
  const text = "positions: " + JSON.stringify(positions, null, 2);
  if (navigator.clipboard && navigator.clipboard.writeText) {
    navigator.clipboard.writeText(text).then(() => setStatus("Layout positions copied. Paste into option({ ... }) to lock layout.")).catch(() => setStatus("Could not copy to clipboard.", true));
  } else {
    setStatus("Copy not available.", true);
  }
}

function applyLayout(name) {
  if (!cy) return;
  cy.nodes().filter(n => n.data("isLoopBadge")).remove();
  let layoutName = name || "cose";
  const hasSections = cy.nodes("[isSection]").length > 0;
  let internalLayoutName = layoutName;
  const layoutOpts = { name: internalLayoutName, animate: true, animationDuration: 500 };

  if (internalLayoutName === "compact") {
    internalLayoutName = "cose";
    layoutOpts.name = "cose";
    layoutOpts.idealEdgeLength = 60;
    layoutOpts.nodeRepulsion = 1500;
    layoutOpts.gravity = 1;
    layoutOpts.padding = 10;
  }

  if (hasSections && layoutOpts.padding == null) {
    const secPad =
      typeof currentGraphDefaults.sectionPadding === "number"
        ? currentGraphDefaults.sectionPadding
        : GRAPH_DEFAULTS.sectionPadding;
    layoutOpts.padding = secPad + 10;
  }

  const layout = cy.layout(layoutOpts);
  layout.run();
  layout.promiseOn("layoutstop").then(() => {
    addLoopLabelsOnGraph(lastAllLoopsForLabels);
    updateStatusBar();
  });
  updateStatusBar();
}

const COMMANDS = [
  { id: "run", label: "Run script", shortcut: "F5", fn: run },
  { id: "save", label: "Save script", shortcut: "Ctrl+S", fn: saveScript },
  { id: "save-project", label: "Save project", fn: saveProject },
  { id: "quick-export", label: "Quick export (fit + screenshot)", fn: quickExport },
  { id: "export-png", label: "Export PNG", fn: exportPng },
  { id: "export-svg", label: "Export SVG", fn: exportSvg },
  { id: "export-json", label: "Export JSON", fn: exportJSON },
  { id: "example", label: "Load example", fn: () => { loadExampleScript(); run(); } },
  { id: "find", label: "Find in script", shortcut: "Ctrl+F", fn: openFind },
  { id: "shortcuts", label: "Keyboard shortcuts", shortcut: "?", fn: openShortcutsModal },
  { id: "print", label: "Print view", fn: printView },
  { id: "undo", label: "Undo", shortcut: "Ctrl+Z", fn: editorUndo },
  { id: "redo", label: "Redo", shortcut: "Ctrl+Y", fn: editorRedo },
  { id: "theme-dark", label: "Theme: Dark science", fn: () => applyTheme("dark-science") },
  { id: "theme-paper", label: "Theme: Paper-ready", fn: () => applyTheme("paper-ready") },
  { id: "theme-presentation", label: "Theme: Presentation", fn: () => applyTheme("presentation") },
  { id: "layout-cose", label: "Layout: Force (Cose)", fn: () => applyLayout("cose") },
  { id: "layout-circle", label: "Layout: Circle", fn: () => applyLayout("circle") },
  { id: "layout-grid", label: "Layout: Grid", fn: () => applyLayout("grid") },
  { id: "layout-compact", label: "Layout: Compact (tight)", fn: () => applyLayout("compact") },
  { id: "zoom-in", label: "Zoom in", fn: () => { if (cy) cy.zoom(cy.zoom() * 1.2); updateStatusBar(); } },
  { id: "zoom-out", label: "Zoom out", fn: () => { if (cy) cy.zoom(cy.zoom() / 1.2); updateStatusBar(); } },
  { id: "fit", label: "Fit graph to view", fn: () => { if (cy) cy.fit(); updateStatusBar(); } },
  { id: "toggle-legend-panel", label: "Toggle legend panel", fn: () => toggleLegendPanelVisibility() },
  { id: "copy-layout", label: "Copy layout (positions) to clipboard", fn: copyLayoutToClipboard },
  { id: "reset-panels", label: "Reset panel layout", fn: () => { try { localStorage.removeItem(STORAGE_KEY); } catch (_) {} location.reload(); } }
];

function openCommandPalette() {
  const overlay = document.getElementById("command-palette-overlay");
  const input = document.getElementById("command-palette-input");
  const listEl = document.getElementById("command-palette-list");
  if (!overlay || !listEl) return;
  overlay.classList.add("visible");
  overlay.setAttribute("aria-hidden", "false");
  let filteredCommands = COMMANDS.slice();
  let selected = 0;

  function render() {
    listEl.innerHTML = filteredCommands.map((c, i) =>
      `<li data-index="${i}"><span>${c.label}</span>${c.shortcut ? `<kbd>${c.shortcut}</kbd>` : ""}</li>`
    ).join("");
    selected = Math.min(selected, filteredCommands.length - 1);
    if (selected < 0) selected = 0;
    listEl.querySelectorAll("li").forEach((el, i) => el.classList.toggle("selected", i === selected));
  }

  function filter() {
    const q = input.value.trim().toLowerCase();
    filteredCommands = q ? COMMANDS.filter(c => c.label.toLowerCase().includes(q)) : COMMANDS.slice();
    selected = 0;
    render();
  }

  render();
  input.value = "";
  input.focus();

  const onInput = () => filter();
  const onKey = (e) => {
    const items = listEl.querySelectorAll("li");
    if (e.key === "ArrowDown") { selected = Math.min(selected + 1, items.length - 1); listEl.querySelectorAll("li").forEach((el, i) => el.classList.toggle("selected", i === selected)); e.preventDefault(); }
    else if (e.key === "ArrowUp") { selected = Math.max(selected - 1, 0); listEl.querySelectorAll("li").forEach((el, i) => el.classList.toggle("selected", i === selected)); e.preventDefault(); }
    else if (e.key === "Enter") {
      const cmd = filteredCommands[selected];
      if (cmd) cmd.fn();
      overlay.classList.remove("visible");
      overlay.setAttribute("aria-hidden", "true");
      input.removeEventListener("input", onInput);
      input.removeEventListener("keydown", onKey);
      e.preventDefault();
    }
    else if (e.key === "Escape") { overlay.classList.remove("visible"); overlay.setAttribute("aria-hidden", "true"); input.removeEventListener("input", onInput); input.removeEventListener("keydown", onKey); e.preventDefault(); }
  };
  input.addEventListener("input", onInput);
  input.addEventListener("keydown", onKey);

  listEl.addEventListener("click", (e) => {
    const li = e.target.closest("li");
    if (li) {
      const cmd = filteredCommands[parseInt(li.dataset.index, 10)];
      if (cmd) cmd.fn();
    }
    overlay.classList.remove("visible");
    overlay.setAttribute("aria-hidden", "true");
  });
}

function openFind() {
  const overlay = document.getElementById("find-overlay");
  const input = document.getElementById("find-input");
  if (!overlay || !input) return;
  overlay.classList.add("visible");
  input.value = "";
  input.focus();
}

function closeFind() {
  const overlay = document.getElementById("find-overlay");
  if (overlay) overlay.classList.remove("visible");
}

function findInScript(forward) {
  if (!editor) return;
  const q = document.getElementById("find-input")?.value;
  if (!q) return;
  const session = editor.session;
  const pos = editor.getCursorPosition();
  const range = forward ? session.find(q, pos, { wrap: true }) : session.find(q, { row: pos.row, column: pos.column - 1 }, { wrap: true, backwards: true });
  if (range) editor.selection.setSelectionRange(range);
}

function saveScript() {
  const blob = new Blob([getScript()], { type: "text/plain;charset=utf-8" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = "nthmap-script.js";
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 0);
  setStatus("Script saved.");
}

function openScriptFile(file) {
  const reader = new FileReader();
  reader.onload = () => { setScript(reader.result); setStatus("Script loaded. Press Run ▶ to render."); run(); };
  reader.readAsText(file, "UTF-8");
}

function saveProject() {
  const project = {
    version: 1,
    script: getScript(),
    docTitle: currentDocTitle,
    legend: currentLegend,
    theme: currentThemeId,
    loopLabels: Array.from(loopLabelsMap.entries())
  };
  const blob = new Blob([JSON.stringify(project, null, 2)], { type: "application/json;charset=utf-8" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = "nthmap-project.json";
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 0);
  setStatus("Project saved.");
}

function loadProjectFile(file) {
  const reader = new FileReader();
  reader.onload = () => {
    try {
      const project = JSON.parse(reader.result);
      if (project.script != null) setScript(project.script);
      if (project.theme != null) applyTheme(project.theme);
      loopLabelsMap.clear();
      if (Array.isArray(project.loopLabels)) project.loopLabels.forEach(([k, v]) => loopLabelsMap.set(k, v));
      currentDocTitle = project.docTitle || "";
      currentLegend = project.legend || null;
      run();
      updateDocTitle(currentDocTitle);
      updateLegendPanel(currentLegend);
      setStatus("Project loaded.");
    } catch (err) {
      setStatus(err.message || "Invalid project file", true);
    }
  };
  reader.readAsText(file, "UTF-8");
}

const SHORTCUTS_LIST = [
  ["Run script", "F5", "Ctrl+Enter"],
  ["Save script", "Ctrl+S", ""],
  ["Command palette", "Ctrl+Shift+P", ""],
  ["Find in script", "Ctrl+F", ""],
  ["Keyboard shortcuts", "?", ""],
  ["Undo", "Ctrl+Z", ""],
  ["Redo", "Ctrl+Y", "Ctrl+Shift+Z"],
  ["Print view", "(from Command palette)", ""]
];

function openShortcutsModal() {
  const overlay = document.getElementById("shortcuts-modal-overlay");
  const table = document.getElementById("shortcuts-table");
  if (!overlay || !table) return;
  table.innerHTML = "<thead><tr><th>Command</th><th>Shortcut</th></tr></thead><tbody>" +
    SHORTCUTS_LIST.map(([cmd, a, b]) => `<tr><td>${escapeHtml(cmd)}</td><td>${[a, b].filter(Boolean).map(s => `<kbd>${escapeHtml(s)}</kbd>`).join(" ") || "—"}</td></tr>`).join("") +
    "</tbody>";
  overlay.classList.add("visible");
  overlay.setAttribute("aria-hidden", "false");
}

function closeShortcutsModal() {
  const overlay = document.getElementById("shortcuts-modal-overlay");
  if (overlay) {
    overlay.classList.remove("visible");
    overlay.setAttribute("aria-hidden", "true");
  }
}

function printView() {
  if (!cy) return;
  const theme = getTheme();
  const scale = 2;
  const pngData = cy.png({ full: true, bg: theme.exportBg, scale });
  const win = window.open("", "_blank");
  if (!win) { setStatus("Allow popups to print.", true); return; }
  win.document.write(`
<!DOCTYPE html><html><head><title>${escapeHtml(currentDocTitle || "nthmap Graph")}</title>
<style>body{font-family:system-ui,sans-serif;margin:20px;background:#fff;color:#1f2937;}
h1{margin:0 0 12px;font-size:18px;}
.legend{font-size:12px;color:#64748b;margin-top:12px;max-width:560px;}
img{max-width:100%;height:auto;display:block;}
</style></head><body>
${currentDocTitle ? `<h1>${escapeHtml(currentDocTitle)}</h1>` : ""}
<img src="${pngData}" alt="Graph" />
${currentLegend ? `<div class="legend"><strong>${escapeHtml(currentLegend.title)}</strong><br/>${escapeHtml(currentLegend.description)}<ul>${currentLegend.items.map(i => `<li>${escapeHtml(i.symbol)} – ${escapeHtml(i.label)}</li>`).join("")}</ul></div>` : ""}
</body></html>`);
  win.document.close();
  win.focus();
  setTimeout(() => { win.print(); win.close(); }, 250);
}

function editorUndo() {
  if (!editor) return;
  editor.focus();
  const um = editor.getSession().getUndoManager();
  if (um) um.undo();
}

function editorRedo() {
  if (!editor) return;
  editor.focus();
  const um = editor.getSession().getUndoManager();
  if (um) um.redo();
}

// =========================
// MODULAR PANEL SYSTEM – drag, minimize, snap
// =========================
const PANEL_IDS = ["editor", "graph", "analysis"];
const SLOTS = ["a", "b", "c"];
const STORAGE_KEY = "nthmap-panel-layout";

function getPanelLayout() {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (raw) {
      const data = JSON.parse(raw);
      if (Array.isArray(data.order) && Array.isArray(data.minimized)) return data;
    }
  } catch (_) {}
  return { order: [...PANEL_IDS], minimized: [] };
}

function savePanelLayout(order, minimized) {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify({ order, minimized }));
  } catch (_) {}
}

function initPanelSystem() {
  const main = document.getElementById("app-main-grid");
  const dock = document.getElementById("panel-dock");
  if (!main || !dock) return;

  let layout = getPanelLayout();
  let panelOrder = layout.order.filter(id => PANEL_IDS.includes(id));
  const missing = PANEL_IDS.filter(id => !panelOrder.includes(id));
  panelOrder = [...panelOrder, ...missing];
  let minimized = new Set(layout.minimized.filter(id => PANEL_IDS.includes(id)));

  function getPanelsInGrid() {
    return panelOrder.filter(id => !minimized.has(id));
  }

  function applyGridLayout() {
    const expanded = getPanelsInGrid();
    main.classList.remove("layout-2-cols", "layout-1-col");
    if (expanded.length === 2) main.classList.add("layout-2-cols");
    else if (expanded.length === 1) main.classList.add("layout-1-col");

    expanded.forEach((id, i) => {
      const panel = main.querySelector(`[data-panel-id="${id}"]`);
      if (panel) panel.dataset.gridSlot = SLOTS[i];
    });
    requestAnimationFrame(() => { if (cy) cy.resize(); });
  }

  function moveMinimizedToDock() {
    minimized.forEach(id => {
      const panel = main.querySelector(`[data-panel-id="${id}"]`);
      if (panel && panel.parentElement === main) {
        panel.classList.add("panel-minimized");
        const btn = panel.querySelector(".panel-minimize-btn");
        if (btn) { btn.classList.add("panel-restore-btn"); btn.title = "Restore panel"; }
        dock.appendChild(panel);
      }
    });
  }

  function restorePanel(id) {
    if (!minimized.has(id)) return;
    minimized.delete(id);
    const panel = dock.querySelector(`[data-panel-id="${id}"]`);
    if (panel) {
      panel.classList.remove("panel-minimized");
      const btn = panel.querySelector(".panel-minimize-btn");
      if (btn) { btn.classList.remove("panel-restore-btn"); btn.title = "Minimize panel"; }
      main.appendChild(panel);
    }
    applyGridLayout();
    savePanelLayout(panelOrder, [...minimized]);
  }

  function minimizePanel(id) {
    if (minimized.has(id)) return;
    const panel = main.querySelector(`[data-panel-id="${id}"]`);
    if (!panel) return;
    minimized.add(id);
    panel.classList.add("panel-minimized");
    const btn = panel.querySelector(".panel-minimize-btn");
    if (btn) { btn.classList.add("panel-restore-btn"); btn.title = "Restore panel"; }
    dock.appendChild(panel);
    applyGridLayout();
    savePanelLayout(panelOrder, [...minimized]);
  }

  function toggleMinimize(id) {
    if (minimized.has(id)) restorePanel(id);
    else minimizePanel(id);
  }

  // Minimize buttons
  main.querySelectorAll(".panel").forEach(panel => {
    const id = panel.dataset.panelId;
    if (!id) return;
    const btn = panel.querySelector(".panel-minimize-btn");
    if (btn) {
      btn.addEventListener("click", (e) => { e.stopPropagation(); toggleMinimize(id); });
    }
  });

  dock.addEventListener("click", (e) => {
    const panel = e.target.closest(".panel[data-panel-id]");
    if (!panel) return;
    const id = panel.dataset.panelId;
    if (e.target.closest(".panel-minimize-btn")) { e.stopPropagation(); restorePanel(id); return; }
    if (e.target.closest(".panel-drag-handle")) return;
    restorePanel(id);
  });

  // Drag to reorder
  let dragState = null;
  let ghost = null;

  function getPanelTitle(panel) {
    const h2 = panel.querySelector(".panel-header h2");
    return h2 ? h2.textContent : panel.dataset.panelId || "Panel";
  }

  function createGhost(panel) {
    const g = document.createElement("div");
    g.className = "panel-drag-ghost";
    g.textContent = getPanelTitle(panel);
    document.body.appendChild(g);
    return g;
  }

  function findDropTarget(panel, x, y) {
    const expanded = main.querySelectorAll(".panel:not(.panel-minimized)");
    for (const p of expanded) {
      if (p === panel) continue;
      const r = p.getBoundingClientRect();
      const snapMargin = 16;
      if (x >= r.left - snapMargin && x <= r.right + snapMargin &&
          y >= r.top - snapMargin && y <= r.bottom + snapMargin) {
        return p;
      }
    }
    return null;
  }

  main.addEventListener("mousedown", (e) => {
    const handle = e.target.closest(".panel-drag-handle");
    if (!handle) return;
    const panel = handle.closest(".panel");
    if (!panel || minimized.has(panel.dataset.panelId)) return;
    e.preventDefault();
    dragState = { panel, startX: e.clientX, startY: e.clientY };
    ghost = createGhost(panel);
    ghost.style.left = e.clientX + "px";
    ghost.style.top = e.clientY + "px";
  });

  document.addEventListener("mousemove", (e) => {
    if (!dragState || !ghost) return;
    ghost.style.left = e.clientX + "px";
    ghost.style.top = e.clientY + "px";
    const target = findDropTarget(dragState.panel, e.clientX, e.clientY);
    main.querySelectorAll(".panel").forEach(p => p.classList.remove("panel-drop-target"));
    if (target) target.classList.add("panel-drop-target");
  });

  document.addEventListener("mouseup", () => {
    if (!dragState || !ghost) return;
    const target = main.querySelector(".panel.panel-drop-target");
    if (target && target !== dragState.panel) {
      const idA = dragState.panel.dataset.panelId;
      const idB = target.dataset.panelId;
      const iA = panelOrder.indexOf(idA);
      const iB = panelOrder.indexOf(idB);
      if (iA >= 0 && iB >= 0) {
        [panelOrder[iA], panelOrder[iB]] = [panelOrder[iB], panelOrder[iA]];
        applyGridLayout();
        savePanelLayout(panelOrder, [...minimized]);
      }
    }
    main.querySelectorAll(".panel").forEach(p => p.classList.remove("panel-drop-target"));
    ghost.remove();
    ghost = null;
    dragState = null;
  });

  // Initial layout – move minimized first, then assign slots to expanded
  moveMinimizedToDock();
  applyGridLayout();
}

window.addEventListener("DOMContentLoaded", () => {
  initEditor();
  initPanelSystem();
  applyTheme(currentThemeId);
  createCytoscapeInstance();

  const btnRun = document.getElementById("btn-run");
  const btnExample = document.getElementById("btn-load-example");
  const btnQuickExport = document.getElementById("btn-quick-export");
  const btnPng = document.getElementById("btn-export-png");
  const btnSvg = document.getElementById("btn-export-svg");
  const btnExportJson = document.getElementById("btn-export-json");
  const btnExportNodesCsv = document.getElementById("btn-export-nodes-csv");
  const btnExportEdgesCsv = document.getElementById("btn-export-edges-csv");
  const btnImportJson = document.getElementById("btn-import-json");
  const btnImportCsv = document.getElementById("btn-import-csv");
  const importJsonInput = document.getElementById("import-json-input");
  const importCsvInput = document.getElementById("import-csv-input");
  const themeSelect = document.getElementById("theme-select");
  const btnToggleLegendPanel = document.getElementById("btn-toggle-legend-panel");

  if (btnRun) btnRun.addEventListener("click", run);
  if (btnExample) btnExample.addEventListener("click", () => {
    loadExampleScript();
    setStatus("Example loaded. Click Run ▶ to generate the graph.");
  });
  if (btnQuickExport) btnQuickExport.addEventListener("click", quickExport);
  if (btnPng) btnPng.addEventListener("click", exportPng);
  if (btnSvg) btnSvg.addEventListener("click", exportSvg);
  if (btnExportJson) btnExportJson.addEventListener("click", exportJSON);
  if (btnExportNodesCsv) btnExportNodesCsv.addEventListener("click", exportNodesCSV);
  if (btnExportEdgesCsv) btnExportEdgesCsv.addEventListener("click", exportEdgesCSV);
  if (btnToggleLegendPanel) btnToggleLegendPanel.addEventListener("click", () => toggleLegendPanelVisibility());
  const btnCopyLayout = document.getElementById("btn-copy-layout");
  if (btnCopyLayout) btnCopyLayout.addEventListener("click", copyLayoutToClipboard);

  if (btnImportJson && importJsonInput) {
    btnImportJson.addEventListener("click", () => importJsonInput.click());
    importJsonInput.addEventListener("change", (e) => {
      const file = e.target.files && e.target.files[0];
      if (file) {
        importJSON(file);
        e.target.value = "";
      }
    });
  }
  if (btnImportCsv && importCsvInput) {
    btnImportCsv.addEventListener("click", () => importCsvInput.click());
    importCsvInput.addEventListener("change", (e) => {
      const file = e.target.files && e.target.files[0];
      if (file) {
        importCSV(file);
        e.target.value = "";
      }
    });
  }

  if (themeSelect) themeSelect.addEventListener("change", (e) => applyTheme(e.target.value));

  const layoutSelect = document.getElementById("layout-select");
  if (layoutSelect) layoutSelect.addEventListener("change", (e) => applyLayout(e.target.value));

  const btnZoomIn = document.getElementById("btn-zoom-in");
  const btnZoomOut = document.getElementById("btn-zoom-out");
  const btnFit = document.getElementById("btn-fit");
  if (btnZoomIn) btnZoomIn.addEventListener("click", () => { if (cy) cy.zoom(cy.zoom() * 1.2); updateStatusBar(); });
  if (btnZoomOut) btnZoomOut.addEventListener("click", () => { if (cy) cy.zoom(cy.zoom() / 1.2); updateStatusBar(); });
  if (btnFit) btnFit.addEventListener("click", () => { if (cy) cy.fit(); updateStatusBar(); });

  const btnCommandPalette = document.getElementById("btn-command-palette");
  if (btnCommandPalette) btnCommandPalette.addEventListener("click", openCommandPalette);

  const commandPaletteOverlay = document.getElementById("command-palette-overlay");
  if (commandPaletteOverlay) commandPaletteOverlay.addEventListener("click", (e) => { if (e.target === commandPaletteOverlay) { commandPaletteOverlay.classList.remove("visible"); commandPaletteOverlay.setAttribute("aria-hidden", "true"); } });

  const findInput = document.getElementById("find-input");
  const findPrev = document.getElementById("find-prev");
  const findNext = document.getElementById("find-next");
  const findClose = document.getElementById("find-close");
  if (findPrev) findPrev.addEventListener("click", () => findInScript(false));
  if (findNext) findNext.addEventListener("click", () => findInScript(true));
  if (findClose) findClose.addEventListener("click", closeFind);

  const btnSaveScript = document.getElementById("btn-save-script");
  const btnOpenScript = document.getElementById("btn-open-script");
  const openScriptInput = document.getElementById("open-script-input");
  if (btnSaveScript) btnSaveScript.addEventListener("click", saveScript);
  if (btnOpenScript && openScriptInput) {
    btnOpenScript.addEventListener("click", () => openScriptInput.click());
    openScriptInput.addEventListener("change", (e) => { const f = e.target.files && e.target.files[0]; if (f) { openScriptFile(f); e.target.value = ""; } });
  }

  document.getElementById("shortcuts-modal-close")?.addEventListener("click", closeShortcutsModal);
  document.getElementById("shortcuts-modal-overlay")?.addEventListener("click", (e) => {
    if (e.target.id === "shortcuts-modal-overlay") closeShortcutsModal();
  });

  const loadProjectInput = document.getElementById("load-project-input");
  const btnLoadProject = document.getElementById("btn-load-project");
  if (btnLoadProject && loadProjectInput) {
    btnLoadProject.addEventListener("click", () => loadProjectInput.click());
    loadProjectInput.addEventListener("change", (e) => {
      const f = e.target.files && e.target.files[0];
      if (f) { loadProjectFile(f); e.target.value = ""; }
    });
  }
  document.getElementById("btn-save-project")?.addEventListener("click", saveProject);

  document.addEventListener("keydown", (e) => {
    const target = e.target;
    const paletteOrFindFocused = target.closest(".command-palette-input, .find-input");
    if (e.ctrlKey && e.key === "s") { e.preventDefault(); saveScript(); return; }
    if (e.ctrlKey && e.shiftKey && e.key === "P") { e.preventDefault(); openCommandPalette(); return; }
    if (e.ctrlKey && e.key === "f") { e.preventDefault(); openFind(); return; }
    if (e.key === "F5") { e.preventDefault(); run(); return; }
    if (e.ctrlKey && e.key === "Enter") { e.preventDefault(); run(); return; }
    if (e.key === "?" && !paletteOrFindFocused) { e.preventDefault(); openShortcutsModal(); return; }
    if (e.ctrlKey && e.key === "z" && !paletteOrFindFocused) {
      e.preventDefault();
      editorUndo();
      return;
    }
    if ((e.ctrlKey && e.key === "y" || e.ctrlKey && e.shiftKey && e.key === "Z") && !paletteOrFindFocused) {
      e.preventDefault();
      editorRedo();
      return;
    }
  });

  loadExampleScript();
  setStatus("Ready. Edit the script and press Run ▶ (F5).");
  updateStatusBar();
});

