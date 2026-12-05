import type { BeltHandle } from "@belt/engine";
import { initHeader } from "./header";
import { mountBelt } from "./mount-belt";

const root = document.getElementById("belt-root") as HTMLElement;
const hud = document.getElementById("hud") as HTMLElement;
const debugBtn = document.getElementById("debug") as HTMLButtonElement;

const debugOn = new URLSearchParams(location.search).has("debug");

let last = "";
const { belt } = mountBelt(root, {
  debug: debugOn,
  onFrame(f) {
    const text = `progress ${f.progress.toFixed(2)} · active ${f.activeId ?? "-"} · tier ${f.tier}`;
    if (text !== last) {
      hud.textContent = text;
      last = text;
    }
  },
});
initHeader();

// Test hook for the e2e specs (scrollToItem).
(window as unknown as { belt?: BeltHandle }).belt = belt;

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
