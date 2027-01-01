"use client";

import { useLayoutEffect, useState } from "react";

/** Matches Tailwind default `md` screen. */
export const MD_BREAKPOINT_PX = 768;
/** Matches Tailwind default `lg` screen. */
export const LG_BREAKPOINT_PX = 1024;

function useIsWiderThan(minimum: number) {
  const [isWider, setIsWider] = useState(() => typeof window !== "undefined" && window.innerWidth >= minimum);

  useLayoutEffect(() => {
    const sync = () => setIsWider(window.innerWidth >= minimum);
    sync();
    window.addEventListener("resize", sync);
    return () => window.removeEventListener("resize", sync);
  }, [minimum]);

  return isWider;
}

/** True when viewport is at least Tailwind's `md` breakpoint. */
export const useIsMdUp = () => useIsWiderThan(MD_BREAKPOINT_PX);

/** True when there is room for a wide table beside the menu. */
export const useIsLgUp = () => useIsWiderThan(LG_BREAKPOINT_PX);
