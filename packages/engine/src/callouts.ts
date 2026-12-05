import type { BeltContext, BeltLayer } from "./index";
import type { BeltLayout } from "./sections";

const NS = "http://www.w3.org/2000/svg";
const INK = "rgba(255,255,255,0.85)";
const DIM = "rgba(255,255,255,0.6)";

export interface CalloutOptions {
  /** Floating label text by panel id. Default "REF 01", "REF 02", ... in layout order. */
  labels?: Record<string, string>;
}

function svgEl<K extends keyof SVGElementTagNameMap>(tag: K, attrs: Record<string, string>): SVGElementTagNameMap[K] {
  const node = document.createElementNS(NS, tag);
  for (const k in attrs) node.setAttribute(k, attrs[k] as string);
  return node;
}

const LEAD = "M0 0L22 -22H70";
const LABEL_W = 64;
const LABEL_H = 20;

/**
 * Callout for the focused panel: corner marks on its four projected corners, tiny axis labels
 * (y(t), z(t), Δx), and a leader line from the top-right corner to a floating label.
 * The shapes are static SVG; the layer only moves them with `transform`.
 */
export function createCallouts(layout: BeltLayout, opts: CalloutOptions = {}): BeltLayer {
  const labels: Record<string, string> = {};
  let n = 0;
  for (const e of layout.entries) {
    if (e.kind !== "panel") continue;
    n++;
    labels[e.id] = opts.labels?.[e.id] ?? `REF ${String(n).padStart(2, "0")}`;
  }

  const svg = svgEl("svg", { class: "belt-callouts", "aria-hidden": "true", focusable: "false" });
  svg.style.cssText = "position:absolute;left:0;top:0;width:100%;height:100%;overflow:hidden;pointer-events:none";
  const root = svgEl("g", { class: "belt-callout", visibility: "hidden" });

  // Corner marks, in quad order tl, tr, br, bl. Each is a bracket pointing into the panel.
  const brackets = ["M0 9V0H9", "M-9 0H0V9", "M0 -9V0H-9", "M9 0H0V-9"];
  const axis: ({ text: string; x: number; y: number; anchor: string } | null)[] = [
    { text: "y(t)", x: -4, y: -4, anchor: "end" },
    null,
    { text: "\u0394x", x: 4, y: 13, anchor: "start" },
    { text: "z(t)", x: -4, y: 13, anchor: "end" },
  ];
  const corners = brackets.map((d, i) => {
    const g = svgEl("g", {});
    g.append(svgEl("path", { d, fill: "none", stroke: INK, "stroke-width": "1.5" }));
    const a = axis[i];
    if (a) {
      const t = svgEl("text", { x: String(a.x), y: String(a.y), "text-anchor": a.anchor, "font-size": "8", fill: DIM });
      t.textContent = a.text;
      g.append(t);
    }
    root.append(g);
    return g;
  });

  // Leader line and floating label hang off the top-right corner.
  const lead = svgEl("g", {});
  const leader = svgEl("path", { d: LEAD, fill: "none", stroke: INK, "stroke-width": "1" });
  const dot = svgEl("circle", { cx: "0", cy: "0", r: "2", fill: INK });
  const box = svgEl("g", {});
  box.append(svgEl("rect", { x: "0", y: String(-LABEL_H / 2), width: String(LABEL_W), height: String(LABEL_H), rx: "3", fill: "rgba(10,14,32,0.85)", stroke: INK, "stroke-width": "1" }));
  const labelText = svgEl("text", { x: "8", y: "4", "font-size": "10", "font-weight": "700", "letter-spacing": "1", fill: INK });
  box.append(labelText);
  lead.append(leader, dot, box);
  root.append(lead);
  svg.append(root);

  let shown = false;
  let activeId = "";
  let dir = 0;
  const marks: string[] = ["", "", "", ""];
  let leadT = "";

  const hide = () => {
    if (!shown) return;
    shown = false;
    root.setAttribute("visibility", "hidden");
  };

  return {
    el: svg,
    above: true,
    update(ctx: BeltContext) {
      const id = ctx.frame.activeId;
      const q = id && labels[id] !== undefined ? ctx.quads[id] : undefined;
      if (!id || !q || !ctx.frame.anchors[id]?.visible) {
        hide();
        return;
      }
      if (!shown) {
        shown = true;
        root.setAttribute("visibility", "visible");
      }
      if (id !== activeId) {
        activeId = id;
        labelText.textContent = labels[id] ?? "";
      }
      for (let i = 0; i < 4; i++) {
        const t = `translate(${q[i * 2]!.toFixed(1)} ${q[i * 2 + 1]!.toFixed(1)})`;
        if (t !== marks[i]) {
          marks[i] = t;
          corners[i]!.setAttribute("transform", t);
        }
      }
      // Leader goes right unless the label would leave the stage; flip only when that changes.
      const nextDir = q[2]! + LABEL_W + 80 > ctx.W ? -1 : 1;
      if (nextDir !== dir) {
        dir = nextDir;
        leader.setAttribute("transform", dir < 0 ? "scale(-1 1)" : "");
        box.setAttribute("transform", `translate(${dir < 0 ? -70 - LABEL_W : 70} -22)`);
      }
      const lt = `translate(${q[2]!.toFixed(1)} ${q[3]!.toFixed(1)})`;
      if (lt !== leadT) {
        leadT = lt;
        lead.setAttribute("transform", lt);
      }
    },
  };
}
