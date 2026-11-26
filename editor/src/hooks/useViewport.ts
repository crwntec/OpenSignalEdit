import {
  type RefObject,
  useRef,
  useState,
  useCallback,
  useEffect,
} from "react";
import type { Viewport } from "../types";
import useLocalStorageState from "./useLocalStorageState";
import { isTypingTarget } from "../core/editing/utils";

type EditorMode = "panel" | "infra" | "timetable"; // the canvas is hidden in timetable mode
type PaintAction = "toggle" | "assign";

const CLICK_THRESHOLD = 5;
export type BrushMods = { shift: boolean; alt: boolean; ctrl: boolean };
const useViewport = (
  defaultViewport: Viewport,
  containerRef: RefObject<HTMLDivElement | null>,
  onCanvasClick: (x: number, y: number) => void,
  mode: EditorMode,
  activeTrack: string | null,
  tool: "paint" | "pick",
  onPick: (x: number, y: number) => void,
  onInfraPaint: (
    clientX: number,
    clientY: number,
    trackName: string,
    action?: PaintAction,
  ) => void,
  brushing: boolean,
  onBrush: (clientX: number, clientY: number, mods: BrushMods) => void,
  onMarquee: (a: { x: number; y: number }, b: { x: number; y: number }, moved: boolean) => void,
) => {
  const [viewport, setViewport] = useLocalStorageState(
    "viewport-data",
    defaultViewport,
  );

  const [isDragging, setIsDragging] = useState(false);

  const isPanningRef = useRef(false);
  const isPaintingRef = useRef(false);
  const panelGestureRef = useRef(false);
  const spacePressedRef = useRef(false);
  const gestureMovedRef = useRef(false);
  const isBrushingRef = useRef(false);
  const brushedRef = useRef(new Set<string>());
  const lastBrushRef = useRef<{ x: number; y: number } | null>(null);

  const dragStartRef = useRef({ x: 0, y: 0 });
  const lastPosRef = useRef({ x: 0, y: 0 });

  const paintStartRef = useRef<{ x: number; y: number } | null>(null);
  const paintMovedRef = useRef(false);
  const paintedTilesRef = useRef(new Set<string>());
  const [marquee, setMarquee] = useState<{ x0: number; y0: number; x1: number; y1: number } | null>(null);
  const marqueeStartRef = useRef<{ x: number; y: number } | null>(null);
  const marqueeMovedRef = useRef(false);
  // Convert screen coordinates into a stable tile key.
  // Tile dimensions must match the dimensions used by App.tsx.
  const getTileKey = useCallback(
    (clientX: number, clientY: number) => {
      const container = containerRef.current;
      if (!container) return null;

      const rect = container.getBoundingClientRect();

      const tileX = Math.floor(
        (clientX - rect.left - viewport.x) / viewport.scale / 96.887,
      );

      const tileY = Math.floor(
        (clientY - rect.top - viewport.y) / viewport.scale / 61.002,
      );

      return `${tileX},${tileY}`;
    },
    [containerRef, viewport.x, viewport.y, viewport.scale],
  );

  const paintTileOnce = useCallback(
    (clientX: number, clientY: number, trackName: string) => {
      const key = getTileKey(clientX, clientY);

      if (key === null || paintedTilesRef.current.has(key)) {
        return;
      }

      paintedTilesRef.current.add(key);
      onInfraPaint(clientX, clientY, trackName, "assign");
    },
    [getTileKey, onInfraPaint],
  );
  type Mods = { shiftKey: boolean; altKey: boolean; ctrlKey: boolean; metaKey: boolean };

  // One stamp per tile per stroke
  const brushAt = useCallback(
    (x: number, y: number, e: Mods) => {
      const key = getTileKey(x, y);
      if (key === null || brushedRef.current.has(key)) return;
      brushedRef.current.add(key);
      onBrush(x, y, { shift: e.shiftKey, alt: e.altKey, ctrl: e.ctrlKey || e.metaKey });
    },
    [getTileKey, onBrush],
  );

  // Fast drags skip tiles, so walk the segment in half-tile steps
  const brushTo = useCallback(
    (e: React.MouseEvent<HTMLDivElement>) => {
      const last = lastBrushRef.current;
      if (last) {
        const dx = e.clientX - last.x, dy = e.clientY - last.y;
        const step = Math.max((61.002 * viewport.scale) / 2, 1);
        const n = Math.ceil(Math.hypot(dx, dy) / step);
        for (let i = 1; i < n; i++) brushAt(last.x + (dx * i) / n, last.y + (dy * i) / n, e);
      }
      brushAt(e.clientX, e.clientY, e);
      lastBrushRef.current = { x: e.clientX, y: e.clientY };
    },
    [brushAt, viewport.scale],
  );

  const endBrush = () => {
    isBrushingRef.current = false;
    lastBrushRef.current = null;
    brushedRef.current.clear();
  };

  const handleMouseDown = useCallback(
    (e: React.MouseEvent<HTMLDivElement>) => {
      gestureMovedRef.current = false;

      const shouldPan =
        e.button === 1 || (e.button === 0 && spacePressedRef.current);

      if (shouldPan) {
        e.preventDefault();

        isPanningRef.current = true;
        dragStartRef.current = {
          x: e.clientX,
          y: e.clientY,
        };
        lastPosRef.current = {
          x: e.clientX,
          y: e.clientY,
        };

        setIsDragging(true);
        return;
      }
      if (mode === "panel" && brushing && e.button === 0) {
        e.preventDefault();
        isBrushingRef.current = true;
        brushedRef.current.clear();
        lastBrushRef.current = null;
        brushTo(e);
        return;
      }
      if (mode === "panel" && e.button === 0 && e.shiftKey) {
        e.preventDefault();
        marqueeStartRef.current = { x: e.clientX, y: e.clientY };
        marqueeMovedRef.current = false;
        return;
      }
      if (
        mode === "infra" &&
        tool === "paint" &&
        !e.altKey &&
        e.button === 0 &&
        activeTrack
      ) {
        e.preventDefault();

        isPaintingRef.current = true;
        paintStartRef.current = {
          x: e.clientX,
          y: e.clientY,
        };
        dragStartRef.current = {
          x: e.clientX,
          y: e.clientY,
        };

        paintMovedRef.current = false;
        paintedTilesRef.current.clear();

        // Do not toggle immediately. Wait to determine whether
        // this gesture is a click or a drag.
        return;
      }

      // Panel mode, or infra in select mode / Alt held.
      if (e.button === 0) {
        panelGestureRef.current = true;
        dragStartRef.current = {
          x: e.clientX,
          y: e.clientY,
        };
        lastPosRef.current = {
          x: e.clientX,
          y: e.clientY,
        };
      }
    },
    [mode, brushing, tool, activeTrack, brushTo],
  );

  const handleMouseMove = useCallback(
    (e: React.MouseEvent<HTMLDivElement>) => {
      if (isBrushingRef.current) {
        brushTo(e);
        return;
      }
      if (marqueeStartRef.current) {
        const s = marqueeStartRef.current;
        if (!marqueeMovedRef.current && Math.hypot(e.clientX - s.x, e.clientY - s.y) < CLICK_THRESHOLD) return;
        marqueeMovedRef.current = true;
        const r = containerRef.current?.getBoundingClientRect();
        if (!r) return;
        setMarquee({ x0: s.x - r.left, y0: s.y - r.top, x1: e.clientX - r.left, y1: e.clientY - r.top });
        return;
      }
      if (isPaintingRef.current) {
        if (!activeTrack || !paintStartRef.current) return;

        const start = paintStartRef.current;
        const distance = Math.hypot(e.clientX - start.x, e.clientY - start.y);

        // Until the threshold is crossed, treat the gesture
        // as a potential click.
        if (!paintMovedRef.current && distance < CLICK_THRESHOLD) {
          return;
        }

        if (!paintMovedRef.current) {
          paintMovedRef.current = true;

          // A drag paints the initial tile too.
          paintTileOnce(start.x, start.y, activeTrack);
        }

        // Assign, never toggle, while dragging.
        paintTileOnce(e.clientX, e.clientY, activeTrack);
        return;
      }

      const shouldPan = isPanningRef.current || panelGestureRef.current;
      if (!shouldPan) return;

      // A panel-style gesture only starts moving the viewport once it has
      // crossed the click threshold, so a click never shifts the view.
      if (!isPanningRef.current && !gestureMovedRef.current) {
        const d = Math.hypot(
          e.clientX - dragStartRef.current.x,
          e.clientY - dragStartRef.current.y,
        );
        if (d < CLICK_THRESHOLD) return;
        gestureMovedRef.current = true;
        lastPosRef.current = { ...dragStartRef.current }; // no jump on first move
      }

      const dx = e.clientX - lastPosRef.current.x;
      const dy = e.clientY - lastPosRef.current.y;

      lastPosRef.current = {
        x: e.clientX,
        y: e.clientY,
      };

      setViewport((prev) => ({
        ...prev,
        x: prev.x + dx,
        y: prev.y + dy,
      }));

      setIsDragging(true);
    },
    [activeTrack, brushTo, containerRef, paintTileOnce, setViewport],
  );

  const finishGesture = useCallback(
    (e: React.MouseEvent<HTMLDivElement>) => {
      if (isBrushingRef.current) {
        endBrush();
        setIsDragging(false);
        return;
      }
      if (marqueeStartRef.current) {
        onMarquee(marqueeStartRef.current, { x: e.clientX, y: e.clientY }, marqueeMovedRef.current);
        marqueeStartRef.current = null;
        marqueeMovedRef.current = false;
        setMarquee(null);
        return;
      }
      if (isPaintingRef.current) {
        const start = paintStartRef.current;

        if (!paintMovedRef.current && activeTrack && start) {
          // A true click toggles the assignment exactly once.
          onInfraPaint(start.x, start.y, activeTrack, "toggle");
        }

        isPaintingRef.current = false;
        paintStartRef.current = null;
        paintMovedRef.current = false;
        paintedTilesRef.current.clear();

        setIsDragging(false);
        return;
      }

      const moveDist = Math.hypot(
        e.clientX - dragStartRef.current.x,
        e.clientY - dragStartRef.current.y,
      );

      // gestureMovedRef: if the gesture ever crossed the threshold the view
      // has already moved, so dragging back near the start is not a click.
      if (
        panelGestureRef.current &&
        !gestureMovedRef.current &&
        moveDist < CLICK_THRESHOLD
      ) {
        if (mode === "panel") onCanvasClick(e.clientX, e.clientY);
        else onPick(e.clientX, e.clientY);
      }

      isPanningRef.current = false;
      panelGestureRef.current = false;
      gestureMovedRef.current = false;
      setIsDragging(false);
    },
    [activeTrack, mode, onCanvasClick, onInfraPaint, onMarquee, onPick],
  );

  const handleMouseUp = useCallback(
    (e: React.MouseEvent<HTMLDivElement>) => {
      finishGesture(e);
    },
    [finishGesture],
  );

  const handleMouseLeave = useCallback(() => {
    // Cancel incomplete gestures when the pointer leaves.
    // This prevents stuck painting or panning states.
    isPaintingRef.current = false;
    isPanningRef.current = false;
    panelGestureRef.current = false;
    gestureMovedRef.current = false;

    paintStartRef.current = null;
    paintMovedRef.current = false;
    paintedTilesRef.current.clear();
    marqueeStartRef.current = null;
    marqueeMovedRef.current = false;
    setMarquee(null);

    setIsDragging(false);
  }, []);

  // Window-level key handling: Space can be released while focus is
  // elsewhere (e.g. the search modal), so the container must not own it.
  useEffect(() => {
    const down = (e: KeyboardEvent) => {
      if (e.code === "Space" && !isTypingTarget(e))
        spacePressedRef.current = true;
    };
    const up = (e: KeyboardEvent) => {
      if (e.code === "Space") spacePressedRef.current = false;
    };
    const reset = () => {
      spacePressedRef.current = false;
    };

    window.addEventListener("keydown", down);
    window.addEventListener("keyup", up);
    window.addEventListener("blur", reset);
    return () => {
      window.removeEventListener("keydown", down);
      window.removeEventListener("keyup", up);
      window.removeEventListener("blur", reset);
    };
  }, []);

  const handleWheel = useCallback(
    (e: React.WheelEvent<HTMLDivElement>) => {
      e.preventDefault();

      const rect = containerRef.current?.getBoundingClientRect();
      if (!rect) return;

      const mouseX = e.clientX - rect.left;
      const mouseY = e.clientY - rect.top;
      const factor = e.deltaY < 0 ? 1.1 : 1 / 1.1;

      setViewport((prev) => {
        const scale = Math.max(0.05, Math.min(5, prev.scale * factor));

        const worldX = (mouseX - prev.x) / prev.scale;
        const worldY = (mouseY - prev.y) / prev.scale;

        return {
          ...prev,
          scale,
          x: mouseX - worldX * scale,
          y: mouseY - worldY * scale,
        };
      });
    },
    [containerRef, setViewport],
  );

  useEffect(() => {
    const el = containerRef.current;
    if (!el) return;

    const update = () => {
      const { width, height } = el.getBoundingClientRect();

      setViewport((prev) =>
        prev.width === width && prev.height === height
          ? prev
          : { ...prev, width, height },
      );
    };

    update();

    const observer = new ResizeObserver(update);
    observer.observe(el);

    return () => observer.disconnect();
  }, [containerRef, setViewport]);

  return {
    viewport,
    setViewport,
    isDragging,
    marquee,
    eventHandlers: {
      onMouseDown: handleMouseDown,
      onMouseMove: handleMouseMove,
      onMouseUp: handleMouseUp,
      onMouseLeave: handleMouseLeave,
      onWheel: handleWheel,
    },
  };
};

export default useViewport;
