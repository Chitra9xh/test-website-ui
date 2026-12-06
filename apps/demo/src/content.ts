import type { SectionConfig } from "@belt/engine";

/**
 * The one list of section colors: flat, none of them blue. Placeholders, replace freely.
 * Titles use near-black text on these colors; keep each one light enough for that (about 4.5:1 or better).
 */
export const PALETTE = {
  design: "#ff5b2e",
  build: "#1fb58f",
  ship: "#f2c230",
} as const;

// Placeholder copy only.
export const SECTIONS: SectionConfig[] = [
  {
    id: "design",
    title: "Design",
    color: PALETTE.design,
    panels: [
      { id: "design-1", title: "Sketch the flow", text: "Rough out the shape of a page before any pixels are final.", link: { label: "Read more", href: "#design-1" }, media: "video" },
      { id: "design-2", title: "Pick a palette", text: "A small set of colors keeps every screen feeling related.", link: { label: "See palettes", href: "#design-2" }, media: "poster" },
      { id: "design-3", title: "Test on paper", text: "Quick low-fidelity checks catch problems while they are cheap.", link: { label: "Try it", href: "#design-3" }, media: "poster" },
    ],
  },
  {
    id: "build",
    title: "Build",
    color: PALETTE.build,
    panels: [
      { id: "build-1", title: "Start with a shell", text: "A bare layout first, then fill each region with real parts.", link: { label: "Read more", href: "#build-1" }, media: "poster" },
      { id: "build-2", title: "Wire the data", text: "Connect sample data early so empty states stay honest.", link: { label: "View steps", href: "#build-2" }, media: "video" },
      { id: "build-3", title: "Keep it fast", text: "Measure first, then trim only what the numbers point at.", link: { label: "Learn how", href: "#build-3" }, media: "poster" },
    ],
  },
  {
    id: "ship",
    title: "Ship",
    color: PALETTE.ship,
    panels: [
      { id: "ship-1", title: "Check the basics", text: "Keyboard, contrast and slow networks, before anything else.", link: { label: "Open checklist", href: "#ship-1" }, media: "poster" },
      { id: "ship-2", title: "Release in steps", text: "Roll out to a few people first and watch what happens.", link: { label: "Read more", href: "#ship-2" }, media: "video" },
    ],
  },
];
