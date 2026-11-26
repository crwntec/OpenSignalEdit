import type { EntityKind, EntityRef, Tile } from "../../types";
import { spriteInfo, type SpriteInfo } from "./spriteInfo";

export const KIND_OF_ROLE: Record<string, EntityKind | undefined> = {
  signal: "signal",
  combined: "signal",
  distant: "distant",
  end: "end",
  switch: "switch",
  // traincover: "..."  <- add once you know how it exports
};

export type Slot = {
  sprite: string;
  info: SpriteInfo;
  kind: EntityKind;
  index: number;      // n-th slot of this kind on the tile
  both: boolean;      // came from a *_both sprite
  ref?: EntityRef;
};

export function tileSlots(tile: Tile): Slot[] {
  const refs = tile.infra.entities ?? [];
  const seen: Partial<Record<EntityKind, number>> = {};
  const slots: Slot[] = [];
  for (const layer of tile.layers) {
    const infos = spriteInfo(layer.sprite);
    for (const info of infos) {
      const kind = KIND_OF_ROLE[info.role];
      if (!kind) continue;
      const index = (seen[kind] = (seen[kind] ?? -1) + 1);
      slots.push({
        sprite: layer.sprite,
        info,
        kind,
        index,
        both: infos.length > 1,
        ref: refs.filter((r) => r.kind === kind)[index],
      });
    }
  }
  return slots;
}
