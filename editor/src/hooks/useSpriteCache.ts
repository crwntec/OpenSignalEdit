import { useState, useEffect, useCallback, useRef } from "react";
import type { ColorPart, SpriteAssets, SpriteCache } from "../types";
import { setSpriteNames } from "../core/files/spriteCategorizer";

const SVG_NS = "http://www.w3.org/2000/svg";
export const CACHE_SCALE = 3;
export const TILE = { x: 96.886, y: 60.999, w: 96.887, h: 61.002 };

export const overflows = (a: SpriteAssets) =>
  a.bounds.x < TILE.x - 0.01 ||
  a.bounds.y < TILE.y - 0.01 ||
  a.bounds.x + a.bounds.w > TILE.x + TILE.w + 0.01 ||
  a.bounds.y + a.bounds.h > TILE.y + TILE.h + 0.01;
export function drawSprite(
  ctx: CanvasRenderingContext2D, a: SpriteAssets, tokens: Set<string>,
  x: number, y: number, extra = 0,
) {
  const sx = (a.width + extra) / a.width;
  const sy = (a.height + extra) / a.height;
  const ox = x + (a.bounds.x - TILE.x) * sx;
  const oy = y + (a.bounds.y - TILE.y) * sy;
  const ow = a.bounds.w * sx, oh = a.bounds.h * sy;

  ctx.drawImage(a.base, ox, oy, ow, oh);
  if (tokens.size && a.parts.length) {
    ctx.save();
    ctx.translate(x, y);
    ctx.scale(sx, sy);
    ctx.translate(-TILE.x, -TILE.y);
    for (const p of a.parts) {
      if (!tokens.has(p.id)) continue;
      ctx.fillStyle = ctx.strokeStyle = p.fill;
      ctx.lineWidth = 0.5;
      ctx.fill(p.path);
      ctx.stroke(p.path);
    }
    ctx.restore();
  }
  ctx.drawImage(a.top, ox, oy, ow, oh);
}
export const useSpriteCache = (spriteHref: string) => {
  const [cache, setCache] = useState<SpriteCache>({});
  const [isLoading, setIsLoading] = useState(true);
  const svgDocRef = useRef<Document | null>(null);
  const loadingSpritesRef = useRef<Set<string>>(new Set());
  const loadedSpritesRef = useRef<Set<string>>(new Set()); // Track loaded sprites

  // Initial load - parse SVG document only
  useEffect(() => {
    if (!spriteHref) return; // source not known yet (desktop app without a game folder)
    let isMounted = true;

    const loadSVGDocument = async () => {
      console.log("🔄 Loading SVG document from:", spriteHref);

      try {
        const response = await fetch(spriteHref);
        if (!response.ok)
          throw new Error(`Fetch failed: ${response.statusText}`);

        const svgText = await response.text();
        const doc = new DOMParser().parseFromString(svgText, "image/svg+xml");

        if (doc.querySelector("parsererror")) {
          throw new Error("XML Parsing error");
        }

        if (isMounted) {
          svgDocRef.current = doc;
          loadedSpritesRef.current.clear(); // a new sheet (other game) replaces all sprites
          setCache({});
          setSpriteNames(Array.from(doc.querySelectorAll("symbol"), (s) => s.id).filter(Boolean));
          setIsLoading(false);
          console.log("✅ SVG document loaded and parsed");
        }
      } catch (e) {
        console.error("❌ SVG document load error:", e);
        setIsLoading(false);
      }
    };

    loadSVGDocument();

    return () => {
      isMounted = false;
    };
  }, [spriteHref]);

  // Lazy load individual sprites on demand
  const loadSprite = useCallback(async (spriteName: string) => {
    // Already loaded
    if (loadedSpritesRef.current.has(spriteName)) return;

    // Currently loading
    if (loadingSpritesRef.current.has(spriteName)) return;

    // No document loaded yet
    if (!svgDocRef.current) return;

    loadingSpritesRef.current.add(spriteName);

    try {
      const doc = svgDocRef.current;

      // Find sprite root
      const symbols = Array.from(doc.querySelectorAll("symbol"));
      const spriteRoots =
        symbols.length > 0
          ? symbols
          : Array.from(doc.querySelectorAll("g[id]"));

      const root = spriteRoots.find((r) => r.id === spriteName);
      if (!root) {
        console.warn(`⚠️ Sprite not found: ${spriteName}`);
        loadingSpritesRef.current.delete(spriteName);
        return;
      }
      // Determine ViewBox / Dimensions
      const viewBox = root.getAttribute("viewBox") || "0 0 97 61";
      const [x, y, vw, vh] = viewBox.split(" ").map(Number);

      const HIDE_PREFIXES = ["EDITORONLY", "HITEASY", "HITEXPERT"];
      const isBase = (el: Element) => el.id.startsWith("BASE");
      const isColor = (el: Element) => el.id.startsWith("COLORCODE");

      const buildGroup = (keep: (el: Element) => boolean) => {
        const g = document.createElementNS(SVG_NS, "g");
        const imported = document.importNode(root, true) as SVGElement;
        while (imported.firstChild) g.appendChild(imported.firstChild);
        Array.from(g.children).forEach((child) => {
          const hide =
            HIDE_PREFIXES.some((p) => child.id.startsWith(p)) || !keep(child);
          if (hide) (child as SVGElement).style.display = "none";
        });
        return g;
      };

      // Measure what is actually drawn (everything except COLORCODE)
      const measure = () => {
        const svg = document.createElementNS(SVG_NS, "svg");
        svg.setAttribute(
          "style",
          "position:absolute;width:0;height:0;visibility:hidden",
        );
        const g = buildGroup((el) => !isColor(el));
        svg.appendChild(g);
        document.body.appendChild(svg);
        try {
          return g.getBBox();
        } finally {
          svg.remove();
        }
      };
      const b = measure();
      const lo = (v: number, vb: number) =>
        v < vb - 1 ? Math.floor(v - 1) : vb;
      const hi = (v: number, vb: number) =>
        v > vb + 1 ? Math.ceil(v + 1) : vb;
      const bx = b.width ? lo(b.x, x) : x;
      const by = b.width ? lo(b.y, y) : y;
      const bounds = {
        x: bx,
        y: by,
        w: (b.width ? hi(b.x + b.width, x + vw) : x + vw) - bx,
        h: (b.width ? hi(b.y + b.height, y + vh) : y + vh) - by,
      };

      const canvas = document.createElement("canvas");
      canvas.width = Math.ceil(bounds.w * CACHE_SCALE);
      canvas.height = Math.ceil(bounds.h * CACHE_SCALE);
      const ctx = canvas.getContext("2d");
      if (!ctx) {
        loadingSpritesRef.current.delete(spriteName);
        return;
      }

      const renderLayerSet = async (keep: (el: Element) => boolean) => {
        const svg = document.createElementNS(SVG_NS, "svg");
        svg.setAttribute("width", String(canvas.width));
        svg.setAttribute("height", String(canvas.height));
        svg.setAttribute(
          "viewBox",
          `${bounds.x} ${bounds.y} ${bounds.w} ${bounds.h}`,
        );
        svg.appendChild(buildGroup(keep));

        const blob = new Blob([new XMLSerializer().serializeToString(svg)], {
          type: "image/svg+xml;charset=UTF-8",
        });
        const url = URL.createObjectURL(blob);
        ctx.clearRect(0, 0, canvas.width, canvas.height);
        await new Promise<void>((resolve) => {
          const img = new Image();
          img.onload = () => {
            ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
            URL.revokeObjectURL(url);
            resolve();
          };
          img.onerror = () => {
            URL.revokeObjectURL(url);
            resolve();
          };
          img.src = url;
        });
        return createImageBitmap(canvas);
      };

      const base = await renderLayerSet(isBase);
      const top = await renderLayerSet((el) => !isBase(el) && !isColor(el));
      const buildPath = (el: Element): Path2D | null => {
        const n = (a: string) => Number(el.getAttribute(a) ?? 0);
        const p = new Path2D();
        switch (el.localName) {
          case "polygon":
          case "polyline": {
            const v = (el.getAttribute("points") ?? "")
              .trim()
              .split(/[\s,]+/)
              .map(Number);
            if (v.length < 4 || v.some(Number.isNaN)) return null;
            p.moveTo(v[0], v[1]);
            for (let i = 2; i + 1 < v.length; i += 2) {
              p.lineTo(v[i], v[i + 1]);
            }
            p.closePath();
            return p;
          }
          case "rect":
            p.rect(n("x"), n("y"), n("width"), n("height"));
            return p;
          case "path":
            return new Path2D(el.getAttribute("d") ?? "");
          case "circle":
            p.arc(n("cx"), n("cy"), n("r"), 0, Math.PI * 2);
            return p;
          case "ellipse":
            p.ellipse(n("cx"), n("cy"), n("rx"), n("ry"), 0, 0, Math.PI * 2);
            return p;
          default:
            return null;
        }
      };
      const sigOf = (el: Element): string => {
        const src =
          el.getAttribute("points") ??
          el.getAttribute("d") ??
          ["x", "y", "width", "height", "cx", "cy", "r", "rx", "ry"]
            .map((a) => el.getAttribute(a) ?? "")
            .join(" ");
        const nums = src.match(/-?\d*\.?\d+/g) ?? [];
        const q = (n: number) => Math.round(n * 2) / 2;
        return `${el.localName}:${nums.map((n) => q(Number(n))).join(",")}`;
      };
      const resolveFill = (el: Element): string => {
        for (let e: Element | null = el; e; e = e.parentElement) {
          const f = (e as SVGElement).style?.fill || e.getAttribute("fill");
          if (f && f !== "inherit") return f;
        }
        return "#000";
      };
      let textBox: SpriteAssets["textBox"];
      const td = root.querySelector('[id^="TRACKDESCRIPTION"]');
      if (td) {
        const svg = document.createElementNS(SVG_NS, "svg");
        svg.setAttribute("style", "position:absolute;width:0;height:0;visibility:hidden");
        const g = document.importNode(td, true) as SVGGraphicsElement;
        svg.appendChild(g);
        document.body.appendChild(svg);
        try {
          const b = g.getBBox();
          if (b.width) textBox = { x: b.x, y: b.y, w: b.width, h: b.height };
        } finally {
          svg.remove();
        }
      }
      const parts: ColorPart[] = [];
      root.querySelectorAll('[id^="COLORCODE"] > [id]').forEach((e) => {
        const fill = resolveFill(e);
        if (fill === "none") return;
        const path = buildPath(e);
        if (path) parts.push({ id: e.id, fill, path, sig: sigOf(e) });
      });
      // Update cache
      setCache((prev) => ({
        ...prev,
        [spriteName]: {
          base: base,
          top: top,
          height: vh,
          width: vw,
          viewBox: { x, y, w: vw, h: vh },
          bounds: bounds,
          parts,
          textBox: textBox
        },
      }));

      // Mark as loaded
      loadedSpritesRef.current.add(spriteName);
    } catch (e) {
      console.error(`❌ Failed to load sprite ${spriteName}:`, e);
    } finally {
      loadingSpritesRef.current.delete(spriteName);
    }
  }, []); // Empty dependency array - function is stable

  return { cache, isLoading, loadSprite };
};
export function drawDescription(
  ctx: CanvasRenderingContext2D,
  a: SpriteAssets,
  text: string,
  x: number,
  y: number,
  extra = 0,
) {
  const sx = (a.width + extra) / a.width;
  const sy = (a.height + extra) / a.height;
  const box = a.textBox ?? { x: TILE.x, y: TILE.y, w: TILE.w, h: TILE.h }; // old behaviour

  const cx = x + (box.x + box.w / 2 - TILE.x) * sx;
  const cy = y + (box.y + box.h / 2 - TILE.y) * sy;
  const maxW = box.w * sx * 0.92;
  let size = Math.min(box.h * sy * 0.75, 32);

  const font = (s: number) => `${s}px "DB Serif", serif`;
  ctx.font = font(size);
  const w = ctx.measureText(text).width;
  if (w > maxW) {
    size *= maxW / w;
    ctx.font = font(size);
  }
  ctx.fillStyle = "#000000";
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.fillText(text, cx, cy);
}
