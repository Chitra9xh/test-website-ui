export type Tier = "high" | "mid" | "low" | "static";

/** Phase 1 stub: always "high". Full detection (cores, memory, reduced motion, frame sample) lands in Phase 5. */
export function detectTier(): Tier {
  return "high";
}

export interface TierController {
  get(): Tier;
  set(tier: Tier): void;
  subscribe(cb: (tier: Tier) => void): () => void;
}

/** Single source of truth for the tier; every module reads it from here. */
export function createTierController(initial: Tier = detectTier()): TierController {
  let current = initial;
  const subs = new Set<(tier: Tier) => void>();
  return {
    get: () => current,
    set(tier) {
      if (tier === current) return;
      current = tier;
      subs.forEach((cb) => cb(tier));
    },
    subscribe(cb) {
      subs.add(cb);
      return () => subs.delete(cb);
    },
  };
}
