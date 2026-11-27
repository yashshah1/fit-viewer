"use client";

import { useEffect, useRef } from "react";

/**
 * Page-wide single-key shortcuts. Keys typed into form fields and keys combined with
 * Ctrl/Cmd/Alt are left alone so browser shortcuts and typing keep working.
 */
export function useGlobalShortcuts(handlers: Record<string, () => void>) {
  const handlersRef = useRef(handlers);
  useEffect(() => {
    handlersRef.current = handlers;
  });

  useEffect(() => {
    function handleKeyDown(event: KeyboardEvent) {
      if (event.ctrlKey || event.metaKey || event.altKey) return;
      const target = event.target as HTMLElement;
      if (target.closest("input, select, textarea, [contenteditable=true]")) return;
      const handler = handlersRef.current[event.key];
      if (!handler) return;
      event.preventDefault();
      handler();
    }
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, []);
}
