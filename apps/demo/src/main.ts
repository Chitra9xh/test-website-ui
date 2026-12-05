import { createBelt, createCallouts, createNav, createPanels, createRuler, createTint, layoutSections, type BeltHandle, type SectionConfig } from "@belt/engine";
import { initHeader } from "./header";

const root = document.getElementById("belt-root") as HTMLElement;
const hud = document.getElementById("hud") as HTMLElement;
const debugBtn = document.getElementById("debug") as HTMLButtonElement;

// Placeholder copy only.
const SECTIONS: SectionConfig[] = [
  {
    id: "design",
    title: "Design",
    color: "#3b82f6",
    panels: [
      { id: "design-1", title: "Sketch the flow", text: "Rough out the shape of a page before any pixels are final.", link: { label: "Read more", href: "#design-1" }, media: "video" },
      { id: "design-2", title: "Pick a palette", text: "A small set of colors keeps every screen feeling related.", link: { label: "See palettes", href: "#design-2" }, media: "poster" },
      { id: "design-3", title: "Test on paper", text: "Quick low-fidelity checks catch problems while they are cheap.", link: { label: "Try it", href: "#design-3" }, media: "poster" },
    ],
  },
  {
    id: "build",
    title: "Build",
    color: "#a855f7",
    panels: [
      { id: "build-1", title: "Start with a shell", text: "A bare layout first, then fill each region with real parts.", link: { label: "Read more", href: "#build-1" }, media: "poster" },
      { id: "build-2", title: "Wire the data", text: "Connect sample data early so empty states stay honest.", link: { label: "View steps", href: "#build-2" }, media: "video" },
      { id: "build-3", title: "Keep it fast", text: "Measure first, then trim only what the numbers point at.", link: { label: "Learn how", href: "#build-3" }, media: "poster" },
    ],
  },
  {
    id: "ship",
    title: "Ship",
    color: "#f97316",
    panels: [
      { id: "ship-1", title: "Check the basics", text: "Keyboard, contrast and slow networks, before anything else.", link: { label: "Open checklist", href: "#ship-1" }, media: "poster" },
      { id: "ship-2", title: "Release in steps", text: "Roll out to a few people first and watch what happens.", link: { label: "Read more", href: "#ship-2" }, media: "video" },
    ],
  },
];

const layout = layoutSections(SECTIONS);
const panels = createPanels(layout);
const nav = createNav(layout);
const debugOn = new URLSearchParams(location.search).has("debug");

const belt = createBelt(root, {
  items: panels.items,
  billboard: {},
  fade: [0.62, 0.88],
  ribbonTint: createTint(layout),
  layers: [nav, createRuler(layout), createCallouts(layout)],
  scrollScreens: 9,
  debug: debugOn,
});

nav.attach(belt, root);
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

let last = "";
belt.subscribe((f) => {
  panels.onFrame(f);
  const text = `progress ${f.progress.toFixed(2)} · active ${f.activeId ?? "-"} · tier ${f.tier}`;
  if (text !== last) {
    hud.textContent = text;
    last = text;
  }
});
