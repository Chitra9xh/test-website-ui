import type { BeltHandle, Tier } from "@belt/engine";
import { initHeader } from "./header";
import { mountBelt } from "./mount-belt";

const root = document.getElementById("belt-root") as HTMLElement;
const hud = document.getElementById("hud") as HTMLElement;
const debugBtn = document.getElementById("debug") as HTMLButtonElement;
const tierBtns = Array.from(document.querySelectorAll<HTMLButtonElement>("[data-tier]"));

const debugOn = new URLSearchParams(location.search).has("debug");

let last = "";
let lastTier = "";
const { belt } = mountBelt(root, {
  debug: debugOn,
  onFrame(f) {
    let text = `progress ${f.progress.toFixed(2)} · active ${f.activeId ?? "-"} · tier ${f.tier}`;
    // Dev readout: average cost of all layer update() calls per frame (only measured while debug is on).
    if (debug) text += ` · layers ${belt.getTiming().avgMs.toFixed(1)} ms`;
    if (text !== last) {
      hud.textContent = text;
      last = text;
    }
    if (f.tier !== lastTier) {
      lastTier = f.tier;
      for (const b of tierBtns) b.setAttribute("aria-pressed", String(b.dataset.tier === f.tier));
    }
  },
});
initHeader();

// Test hook for the e2e specs (scrollToItem).
(window as unknown as { belt?: BeltHandle }).belt = belt;

for (const b of tierBtns) b.addEventListener("click", () => belt.setTier(b.dataset.tier as Tier));

let debug = debugOn;
const syncDebug = () => {
  belt.setDebug(debug);
  debugBtn.setAttribute("aria-pressed", String(debug));
};
syncDebug();
debugBtn.addEventListener("click", () => {
  debug = !debug;
  syncDebug();
});
