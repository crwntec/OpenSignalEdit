import { useSyncExternalStore } from "react";
import type { IconName } from "../../icons";

// Tile names come from the loaded sprite sheet (built from the game's system_de.dat by the desktop
// host), not from a list bundled into the app.
let spriteNames: IconName[] = [];
const listeners = new Set<() => void>();
export function setSpriteNames(names: string[]) {
  spriteNames = names as IconName[];
  listeners.forEach((l) => l());
}
const subscribe = (l: () => void) => {
  listeners.add(l);
  return () => { listeners.delete(l); };
};
export const useSpriteNames = () => useSyncExternalStore(subscribe, () => spriteNames);

export interface SpriteCategory {
  id: string;
  name: string;
  icon?: string;
  sprites: IconName[];
  subcategories?: SpriteCategory[];
}

const extractMainCategory = (iconName: IconName): string =>
  iconName.split("_")[0];
const extractSubCategory = (iconName: IconName): string =>
  iconName.split("_")[1];

const prettifyCategoryName = (name: string): string => name;

export function categorizeSprites(iconNames: IconName[]): SpriteCategory[] {
  const mainCategories = new Map<string, Map<string, IconName[]>>();
  iconNames.forEach((iconName) => {
    const mainCat = extractMainCategory(iconName);
    const subCat = extractSubCategory(iconName);
    if (!mainCategories.has(mainCat)) {
      mainCategories.set(mainCat, new Map());
    }
    const subCategories = mainCategories.get(mainCat)!;
    if (!subCategories.has(subCat)) {
      subCategories.set(subCat, []);
    }
    subCategories.get(subCat)!.push(iconName as IconName);
  });
  const categories: SpriteCategory[] = [];
  mainCategories.forEach((subCats, mainCatId) => {
    const subcategories: SpriteCategory[] = [];
    let totalSprites: IconName[] = [];
    subCats.forEach((sprites, subCatId) => {
      totalSprites = totalSprites.concat(sprites);
      if (subCats.size > 1) {
        subcategories.push({
          id: `${mainCatId}_${subCatId}`,
          name: prettifyCategoryName(subCatId),
          sprites: sprites,
        });
      }
    });
    subcategories.sort((a, b) => b.sprites.length - a.sprites.length);

    categories.push({
      id: mainCatId,
      name: prettifyCategoryName(mainCatId),
      sprites: totalSprites.sort(),
      subcategories: subcategories.length > 0 ? subcategories : undefined,
    });
  });
  return categories.sort((a, b) => b.sprites.length - a.sprites.length);
}
