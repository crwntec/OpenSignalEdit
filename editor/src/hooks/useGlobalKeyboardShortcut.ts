import { useCallback, useEffect } from "react";

type ShortcutHandler = (e: KeyboardEvent) => boolean;

type Shortcut = {
  keys: string[];
  ctrl?: boolean;
  shift?: boolean;
  handler: ShortcutHandler;
  when?: () => boolean;
  priority?: number;
};

const useGlobalKeyboardShortcut = (shortcuts: Shortcut[], enabled: boolean) => {
  const handleKeydown = useCallback(
    (e: KeyboardEvent) => {
      if (!enabled) return;
      // Ignore if typing in input fields (Disabled for now because interfering with text input)
    //   if (
    //     e.target instanceof HTMLInputElement ||
    //     e.target instanceof HTMLTextAreaElement
    //   ) {
    //     return;
    //   }

      // Sort by priority (higher priority = processed first)
      const sortedShortcuts = [...shortcuts].sort(
        (a, b) => (b.priority || 0) - (a.priority || 0),
      );

      for (const shortcut of sortedShortcuts) {
        // Check if the key matches
        if (!shortcut.keys.includes(e.key)) continue;

        // Check modifier keys (undefined means don't care)
        const ctrlMatch =
          shortcut.ctrl === undefined || shortcut.ctrl === e.ctrlKey;
        const shiftMatch =
          shortcut.shift === undefined || shortcut.shift === e.shiftKey;

        if (!ctrlMatch || !shiftMatch) continue;

        // Check conditional execution
        if (shortcut.when && !shortcut.when()) continue;

        // Execute handler - if it returns true, stop processing other shortcuts
        const handled = shortcut.handler(e);
        if (handled) {
          e.preventDefault();
          return;
        }
      }
    },
    [enabled, shortcuts],
  );

  useEffect(() => {
    window.addEventListener("keydown", handleKeydown);
    return () => {
      window.removeEventListener("keydown", handleKeydown);
    };
  }, [handleKeydown]);
};

export default useGlobalKeyboardShortcut;
