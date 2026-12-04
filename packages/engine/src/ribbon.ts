import { pathAt, type PathConfig } from "./path";
import { project, type ProjectionConfig } from "./projection";

const NS = "http://www.w3.org/2000/svg";
let uid = 0;

export interface Ribbon {
  svg: SVGSVGElement;
  /** Rebuild the single ribbon <path> (and debug overlay if on) from the current path/projection. */
  update(path: PathConfig, proj: ProjectionConfig): void;
  setDebug(on: boolean): void;
  destroy(): void;
}

function el<K extends keyof SVGElementTagNameMap>(tag: K, attrs: Record<string, string>): SVGElementTagNameMap[K] {
  const node = document.createElementNS(NS, tag);
  for (const k in attrs) node.setAttribute(k, attrs[k] as string);
  return node;
}

export function createRibbon(samples: number): Ribbon {
  const gid = `belt-grad-${++uid}`;
  const svg = el("svg", { class: "belt-ribbon", "aria-hidden": "true", focusable: "false" });
  svg.style.cssText = "position:absolute;left:0;top:0;width:100%;height:100%;overflow:hidden;pointer-events:none";

  const defs = el("defs", {});
  const grad = el("linearGradient", { id: gid, x1: "0", y1: "1", x2: "0", y2: "0" });
  grad.append(
    el("stop", { offset: "0", "stop-color": "#3b82f6", "stop-opacity": "0.95" }),
    el("stop", { offset: "1", "stop-color": "#a78bfa", "stop-opacity": "0.55" }),
  );
  defs.append(grad);

  const body = el("path", { fill: `url(#${gid})`, stroke: "rgba(255,255,255,0.35)", "stroke-width": "1" });
  const dbg = el("g", { display: "none" });
  const center = el("path", { fill: "none", stroke: "#ff3b30", "stroke-width": "2" });
  const dots = el("path", { fill: "none", stroke: "#ffd60a", "stroke-width": "7", "stroke-linecap": "round" });
  dbg.append(center, dots);
  svg.append(defs, body, dbg);

  let debug = false;
  let lastD = "";

  const f = (n: number) => n.toFixed(1);

  return {
    svg,
    update(path, proj) {
      const left: string[] = [];
      const right: string[] = [];
      let c = "";
      let d = "";
      for (let i = 0; i <= samples; i++) {
        const q = pathAt(i / samples, path);
        const hw = q.width / 2;
        const l = project([q.p[0] - q.right[0] * hw, q.p[1] - q.right[1] * hw, q.p[2] - q.right[2] * hw], proj);
        const r = project([q.p[0] + q.right[0] * hw, q.p[1] + q.right[1] * hw, q.p[2] + q.right[2] * hw], proj);
        if (!l || !r) continue;
        left.push(`${f(l.x)} ${f(l.y)}`);
        right.push(`${f(r.x)} ${f(r.y)}`);
        if (debug) {
          const m = project(q.p, proj);
          if (m) {
            c += `${c ? "L" : "M"}${f(m.x)} ${f(m.y)}`;
            d += `M${f(m.x)} ${f(m.y)}h0`;
          }
        }
      }
      let out = "";
      if (left.length > 1) out = `M${left.join("L")}L${right.reverse().join("L")}Z`;
      if (out !== lastD) {
        body.setAttribute("d", out);
        lastD = out;
      }
      if (debug) {
        center.setAttribute("d", c);
        dots.setAttribute("d", d);
      }
    },
    setDebug(on) {
      debug = on;
      dbg.setAttribute("display", on ? "inline" : "none");
    },
    destroy() {
      svg.remove();
    },
  };
}
