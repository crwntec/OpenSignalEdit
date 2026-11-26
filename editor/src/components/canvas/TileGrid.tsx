import { memo, useRef, useEffect, useCallback, useMemo } from "react";
import type {
  Panel,
  Viewport,
  SpriteCache,
  LayerState,
  EntityRef,
  SpriteAssets,
} from "../../types";
import { drawDescription, drawSprite, overflows } from "../../hooks/useSpriteCache";
import { LoaderCircle } from "lucide-react";
import { trackHue } from "../../core/infra/trackNames";

const TILE_W = 96.887;
const TILE_H = 61.002;
const OVERDRAW_BUFFER = 1;

interface TileGridProps {
  panel: Panel;
  enableInfraOverlay: boolean;
  /** Outlines every tile of the picked track / entity (infra mode). */
  highlight?: { track?: string; entity?: EntityRef };
  spriteCache: SpriteCache;
  viewport: Viewport;
  loadSprite: (spriteName: string) => Promise<void>;
  isLoading: boolean;
}

interface VisibleTile {
  x: number;
  y: number;
  layers: LayerState[];
}
const addTokens = (set: Set<string>, cc?: string) =>
  cc
    ?.split(";")
    .map((s) => s.trim())
    .filter(Boolean)
    .forEach((t) => set.add(t));

const TileGrid: React.FC<TileGridProps> = memo(
  ({
    panel,
    enableInfraOverlay,
    highlight,
    spriteCache,
    viewport,
    loadSprite,
    isLoading,
  }) => {
    const canvasRef = useRef<HTMLCanvasElement>(null);

    const getVisibleTiles = useCallback(
      (panel: Panel, viewport: Viewport): VisibleTile[] => {
        const visibleTiles: VisibleTile[] = [];

        const startX = Math.floor(-viewport.x / (TILE_W * viewport.scale));
        const startY = Math.floor(-viewport.y / (TILE_H * viewport.scale));

        const endX =
          startX + Math.ceil(viewport.width / (TILE_W * viewport.scale)) + 1;
        const endY =
          startY + Math.ceil(viewport.height / (TILE_H * viewport.scale)) + 1;

        const boundedStartX = Math.max(0, startX - OVERDRAW_BUFFER);
        const boundedStartY = Math.max(0, startY - OVERDRAW_BUFFER);
        const boundedEndX = Math.min(panel.width, endX + 1);
        const boundedEndY = Math.min(panel.height, endY + 1);

        for (let y = boundedStartY; y < boundedEndY; y++) {
          for (let x = boundedStartX; x < boundedEndX; x++) {
            const tile = panel.tiles[y]?.[x];
            if (tile) {
              visibleTiles.push({ x, y, layers: tile.layers });
            }
          }
        }

        return visibleTiles;
      },
      [],
    );

    const visibleTiles = useMemo(
      () => getVisibleTiles(panel, viewport),
      [panel, viewport, getVisibleTiles],
    );

    useEffect(() => {
      if (isLoading) return;

      const spritesToLoad = new Set<string>();

      visibleTiles.forEach(({ layers }) => {
        layers.forEach(({ sprite }) => spritesToLoad.add(sprite));
      });

      spritesToLoad.forEach((sprite) => {
        void loadSprite(sprite);
      });
    }, [visibleTiles, loadSprite, isLoading]);

    useEffect(() => {
      const canvas = canvasRef.current;
      if (!canvas) return;

      const ctx = canvas.getContext("2d", { alpha: false });
      if (!ctx) return;

      const dpr = window.devicePixelRatio || 1;

      canvas.width = Math.round(viewport.width * dpr);
      canvas.height = Math.round(viewport.height * dpr);
      canvas.style.width = `${viewport.width}px`;
      canvas.style.height = `${viewport.height}px`;

      ctx.setTransform(1, 0, 0, 1, 0, 0);
      ctx.fillStyle = "#f3f4f6";
      ctx.fillRect(0, 0, canvas.width, canvas.height);

      ctx.setTransform(
        dpr * viewport.scale,
        0,
        0,
        dpr * viewport.scale,
        dpr * viewport.x,
        dpr * viewport.y,
      );

      ctx.imageSmoothingEnabled = true;
      ctx.imageSmoothingQuality = "high";

      const deferred: {
        a: SpriteAssets;
        tokens: Set<string>;
        x: number;
        y: number;
      }[] = [];
      const labels: { a: SpriteAssets; text: string; x: number; y: number }[] = [];

      visibleTiles.forEach(({ x, y, layers }) => {
        const tx = x * TILE_W,
          ty = y * TILE_H;
        const tile = panel.tiles[y]?.[x];

        // Draw grid
        ctx.strokeStyle = tile?.selected ? "#3b82f6" : "#000000";
        ctx.lineWidth = tile?.selected
          ? 2 / viewport.scale
          : 0.1 / viewport.scale;
        ctx.strokeRect(tx, ty, TILE_W, TILE_H);

        const running = new Set<string>();
        layers.forEach(({ sprite, colorcode, trackDescription }) => {
          const assets = spriteCache[sprite];
          if (!assets) return;
          addTokens(running, colorcode);

          if (overflows(assets)) {
            ctx.save();
            ctx.beginPath();
            ctx.rect(tx, ty, TILE_W, TILE_H);
            ctx.clip();
            drawSprite(ctx, assets, running, tx, ty, 0.2);
            ctx.restore();
            deferred.push({
              a: assets,
              tokens: new Set(running),
              x: tx,
              y: ty,
            });
          } else {
            drawSprite(ctx, assets, running, tx, ty, 0.2);
          }
          if (trackDescription) labels.push({ a: assets, text: trackDescription, x: tx, y: ty });
          });
        // Infrastructure ownership overlay: draw on every assigned tile.
        const trackKey = tile?.infra?.track;

        if (trackKey && enableInfraOverlay) {
          const hue = trackHue(trackKey);

          ctx.fillStyle = `hsla(${hue}, 75%, 50%, 0.4)`;
          ctx.fillRect(tx, ty, TILE_W, TILE_H);
        }

        // Selection highlight sits above the infrastructure overlay.
        if (tile?.selected) {
          ctx.fillStyle = "rgba(59, 130, 246, 0.3)";
          ctx.fillRect(tx, ty, TILE_W, TILE_H);
        }

        // Picked track / entity outline sits on top of everything.
        if (highlight) {
          const entity = highlight.entity;
          const hit =
            (highlight.track && tile?.infra?.track === highlight.track) ||
            (entity &&
              tile?.infra?.entities?.some(
                (r) => r.kind === entity.kind && r.key === entity.key,
              ));
          if (hit) {
            ctx.strokeStyle = "#f59e0b";
            ctx.lineWidth = 3 / viewport.scale;
            ctx.strokeRect(tx, ty, TILE_W, TILE_H);
          }
        }
      });
      for (const d of deferred) {
        const outside = new Path2D();
        outside.rect(d.x - TILE_W * 3, d.y - TILE_H * 3, TILE_W * 7, TILE_H * 7);
        outside.rect(d.x, d.y, TILE_W, TILE_H);
        ctx.save();
        ctx.clip(outside, "evenodd");
        drawSprite(ctx, d.a, d.tokens, d.x, d.y, 0.2);
        ctx.restore();
      }
      for (const l of labels) drawDescription(ctx, l.a, l.text, l.x, l.y, 0.2);
    }, [
      panel,
      viewport,
      spriteCache,
      visibleTiles,
      enableInfraOverlay,
      highlight,
    ]);

    return isLoading ? (
      <div className="flex h-full w-full items-center justify-center">
        <LoaderCircle size={64} />
      </div>
    ) : (
      <canvas ref={canvasRef} style={{ display: "block" }} />
    );
  },
);

TileGrid.displayName = "TileGrid";

export default TileGrid;
