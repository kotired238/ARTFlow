import { useEffect, useRef } from "react";

export interface ShortcutHandlers {
  /** Plain-key shortcuts (J/K/E/C) are active only when this is true. */
  enabled: boolean;
  /** Cmd/Ctrl+K is active only when this is true. */
  paletteEnabled: boolean;
  onNext: () => void;
  onPrev: () => void;
  onEdit: () => void;
  onCreate: () => void;
  onTogglePalette: () => void;
}

export function isTypingTarget(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) return false;
  return (
    target.isContentEditable ||
    target.tagName === "INPUT" ||
    target.tagName === "TEXTAREA" ||
    target.tagName === "SELECT"
  );
}

/** Global keyboard shortcuts: J/K select, E edit, C create, Cmd/Ctrl+K palette. */
export function useShortcuts(handlers: ShortcutHandlers): void {
  const ref = useRef(handlers);
  ref.current = handlers;

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const h = ref.current;
      if ((e.metaKey || e.ctrlKey) && !e.altKey && !e.shiftKey && e.key.toLowerCase() === "k") {
        if (!h.paletteEnabled) return;
        e.preventDefault();
        h.onTogglePalette();
        return;
      }
      if (!h.enabled || e.defaultPrevented || e.metaKey || e.ctrlKey || e.altKey) return;
      if (isTypingTarget(e.target)) return;
      const action = { j: h.onNext, k: h.onPrev, e: h.onEdit, c: h.onCreate }[e.key.toLowerCase()];
      if (!action || e.shiftKey) return;
      e.preventDefault();
      action();
    };
    document.addEventListener("keydown", onKeyDown);
    return () => document.removeEventListener("keydown", onKeyDown);
  }, []);
}

/** Next/previous id in `order`, clamped; with nothing selected J picks the first, K the last. */
export function step(order: number[], current: number | null, delta: 1 | -1): number | null {
  if (order.length === 0) return null;
  const index = current === null ? -1 : order.indexOf(current);
  if (index === -1) return delta === 1 ? order[0]! : order[order.length - 1]!;
  return order[Math.min(order.length - 1, Math.max(0, index + delta))]!;
}
