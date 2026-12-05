import { describe, expect, it } from "vitest";
import { buildNodeGraph, NODE_REGION } from "./nodes";

describe("buildNodeGraph", () => {
  const g = buildNodeGraph(30, 7, 5);

  it("makes the requested number of nodes with exactly one hub", () => {
    expect(g.nodes).toHaveLength(30);
    expect(g.nodes.filter((n) => n.hub)).toHaveLength(1);
    expect(g.nodes[g.hub]!.hub).toBe(true);
  });

  it("keeps every node inside the region near the top of the stage", () => {
    const { x0, x1, y0, y1 } = NODE_REGION;
    for (const n of g.nodes) {
      expect(n.x).toBeGreaterThanOrEqual(x0);
      expect(n.x).toBeLessThanOrEqual(x1);
      expect(n.y).toBeGreaterThanOrEqual(y0);
      expect(n.y).toBeLessThanOrEqual(y1);
    }
  });

  it("has unique valid edges, no self loops, and no isolated node", () => {
    const seen = new Set<string>();
    const degree = new Array<number>(30).fill(0);
    for (const [a, b] of g.edges) {
      expect(a).toBeLessThan(b);
      expect(b).toBeLessThan(30);
      const key = `${a}-${b}`;
      expect(seen.has(key)).toBe(false);
      seen.add(key);
      degree[a]!++;
      degree[b]!++;
    }
    expect(Math.min(...degree)).toBeGreaterThanOrEqual(1);
    expect(degree[g.hub]!).toBeGreaterThanOrEqual(4);
  });

  it("is deterministic for a seed and differs between seeds", () => {
    expect(buildNodeGraph(30, 7, 5)).toEqual(g);
    expect(buildNodeGraph(30, 8, 5).nodes[0]!.x).not.toBe(g.nodes[0]!.x);
  });

  it("puts thumbnails on some nodes but never on the hub", () => {
    const thumbs = g.nodes.filter((n) => n.thumb);
    expect(thumbs.length).toBeGreaterThan(0);
    expect(thumbs.every((n) => !n.hub)).toBe(true);
  });
});
