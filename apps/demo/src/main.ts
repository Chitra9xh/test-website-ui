import { createBelt } from "@belt/engine";

const root = document.getElementById("belt-root") as HTMLElement;
const hud = document.getElementById("hud") as HTMLElement;
const debugBtn = document.getElementById("debug") as HTMLButtonElement;

const items = Array.from({ length: 12 }, (_, i) => {
  const el = document.createElement("div");
  el.className = "box";
  el.textContent = String(i + 1);
  el.style.background = `hsl(${(i * 30) % 360} 70% 50%)`;
  return { id: `box-${i + 1}`, el };
});

const belt = createBelt(root, { items, debug: new URLSearchParams(location.search).has("debug") });

let debug = new URLSearchParams(location.search).has("debug");
const syncDebug = () => {
  belt.setDebug(debug);
  debugBtn.setAttribute("aria-pressed", String(debug));
};
syncDebug();
debugBtn.addEventListener("click", () => {
  debug = !debug;
  syncDebug();
});

let last = "";
belt.subscribe((f) => {
  const text = `progress ${f.progress.toFixed(2)} · active ${f.activeId ?? "-"} · tier ${f.tier}`;
  if (text !== last) {
    hud.textContent = text;
    last = text;
  }
});
