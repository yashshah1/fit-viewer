"use client";

import { useEffect, useRef } from "react";

/**
 * Page-wide single-key shortcuts. Keys typed into form fields and keys combined with
 * Ctrl/Cmd/Alt are left alone so browser shortcuts and typing keep working, and so is
 * Space on a button or a table row, which already does something there.
 */
export function useGlobalShortcuts(handlers: Record<string, () => void>) {
  const handlersRef = useRef(handlers);
  useEffect(() => {
    handlersRef.current = handlers;
  });

  useEffect(() => {
    function handleKeyDown(event: KeyboardEvent) {
      if (event.defaultPrevented || event.ctrlKey || event.metaKey || event.altKey) return;
      const target = event.target as HTMLElement;
      if (target.closest("input, select, textarea, [contenteditable=true]")) return;
      if (event.key === " " && target.closest("button, a, summary")) return;
      const handler = handlersRef.current[event.key];
      if (!handler) return;
      event.preventDefault();
      handler();
    }
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, []);
}
