"use client";

import { useLayoutEffect, useState } from "react";

/**
 * The element's content size, kept current as the pane is resized. A callback ref, so the observer
 * moves to the new element when the chart swaps its placeholder for the real thing.
 */
export function useElementSize<T extends HTMLElement>() {
  const [element, setElement] = useState<T | null>(null);
  const [size, setSize] = useState({ width: 0, height: 0 });
  useLayoutEffect(() => {
    if (!element) return;
    const observer = new ResizeObserver(([entry]) =>
      setSize({ width: Math.floor(entry.contentRect.width), height: Math.floor(entry.contentRect.height) }),
    );
    observer.observe(element);
    return () => observer.disconnect();
  }, [element]);
  return { ref: setElement, element, ...size };
}
