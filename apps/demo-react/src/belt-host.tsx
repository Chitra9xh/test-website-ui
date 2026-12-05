import { useEffect, useRef } from "react";
import { mountBelt } from "../../demo/src/mount-belt";

/** Hosts the vanilla engine in a ref. React owns the <main>; the engine owns everything inside it. */
export function BeltHost() {
  const ref = useRef<HTMLElement>(null);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const mounted = mountBelt(el);
    return () => mounted.destroy();
  }, []);
  return <main id="belt-root" ref={ref} tabIndex={-1} />;
}
