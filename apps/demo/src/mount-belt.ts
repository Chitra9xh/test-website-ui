import { createBelt, createCallouts, createDecor, createGrid, createNav, createNodes, createPanels, createRuler, createTint, layoutSections, type BeltFrame, type BeltHandle } from "@belt/engine";
import { SECTIONS } from "./content";

export interface MountOptions {
  debug?: boolean;
  /** Called every frame after the panels have updated. */
  onFrame?(frame: BeltFrame): void;
}

/** Builds the demo belt (panels, ruler, callouts, nav) inside `root`. Shared by the vanilla and React demos. */
export function mountBelt(root: HTMLElement, opts: MountOptions = {}): { belt: BeltHandle; destroy(): void } {
  const layout = layoutSections(SECTIONS);
  const panels = createPanels(layout);
  const nav = createNav(layout);

  const belt = createBelt(root, {
    items: panels.items,
    billboard: {},
    fade: [0.62, 0.88],
    ribbonTint: createTint(layout),
    layers: [createGrid(), createDecor(layout), createNodes(layout), nav, createRuler(layout), createCallouts(layout)],
    scrollScreens: 9,
    debug: !!opts.debug,
  });

  const detach = nav.attach(belt, root);
  const unsub = belt.subscribe((f) => {
    panels.onFrame(f);
    opts.onFrame?.(f);
  });

  return {
    belt,
    destroy() {
      unsub();
      detach();
      belt.destroy();
      panels.destroy();
    },
  };
}
