import React, { useEffect, useMemo, useRef } from "react";
import type { SpriteCache } from "../../types";
import { drawSprite } from "../../hooks/useSpriteCache";

interface SpritePreviewProps {
  sprite: string;
  colorcode?: string;
  spriteCache: SpriteCache;
  size?: number; // canvas width in pixels
}

export const SpritePreview: React.FC<SpritePreviewProps> = ({
  sprite,
  colorcode,
  spriteCache,
  size = 64,
}) => {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const assets = spriteCache[sprite];

  // Canvas matches the sprite's aspect ratio instead of being square
  const height = assets ? Math.round((size * assets.height) / assets.width) : size;

  const tokens = useMemo(
    () =>
      new Set(
        (colorcode ?? "")
          .split(";")
          .map((s) => s.trim())
          .filter(Boolean),
      ),
    [colorcode],
  );

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas || !assets) return;

    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    const dpr = window.devicePixelRatio || 1;
    canvas.width = Math.round(size * dpr);
    canvas.height = Math.round(height * dpr);

    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.clearRect(0, 0, canvas.width, canvas.height);

    // Scale world units (assets.width x assets.height) to the canvas
    const s = (size * dpr) / assets.width;
    ctx.setTransform(s, 0, 0, s, 0, 0);
    ctx.imageSmoothingQuality = "high";

    drawSprite(ctx, assets, tokens, 0, 0);
  }, [assets, tokens, size, height]);

  return (
    <canvas
      ref={canvasRef}
      style={{ width: size, height }}
      className="shrink-0"
    />
  );
};
