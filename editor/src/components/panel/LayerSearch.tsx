import { useState, useEffect, useRef, useMemo } from "react";
import { SpritePreview } from "./SpritePreview";
import type { SpriteCache } from "../../types";
import { type IconName } from "../../icons";
import {
  categorizeSprites,
  useSpriteNames,
  type SpriteCategory,
} from "../../core/files/spriteCategorizer";
import useGlobalKeyboardShortcut from "../../hooks/useGlobalKeyboardShortcut";

interface LayerSearchProps {
  isOpen: boolean;
  onClose: () => void;
  onSelectSprite: (sprite: IconName) => void;
  spriteCache: SpriteCache;
  loadSprite: (sprite: IconName) => Promise<void>;
}

type ViewMode =
  | "categories"
  | "search"
  | "category-detail"
  | "subcategory-detail";

const ITEM_HEIGHT = 70;
const VISIBLE_ITEMS = 5;

export const LayerSearch: React.FC<LayerSearchProps> = ({
  isOpen,
  onClose,
  onSelectSprite,
  spriteCache,
  loadSprite,
}) => {
  const [query, setQuery] = useState("");
  const [selectedIndex, setSelectedIndex] = useState(0);
  const [scrollTop, setScrollTop] = useState(0);
  const [viewMode, setViewMode] = useState<ViewMode>("categories");
  const [selectedCategory, setSelectedCategory] =
    useState<SpriteCategory | null>(null);
  const [selectedSubcategory, setSelectedSubcategory] =
    useState<SpriteCategory | null>(null);
  const [breadcrumb, setBreadcrumb] = useState<string[]>([]);

  const inputRef = useRef<HTMLInputElement>(null);
  const listRef = useRef<HTMLDivElement>(null);

  const spriteNames = useSpriteNames();
  const categories = useMemo(() => categorizeSprites(spriteNames), [spriteNames]);

  // Determine what to display based on view mode
  const displayItems = useMemo(() => {
    if (query.trim()) {
      // Search mode - search within current context
      const lowerQuery = query.toLowerCase();
      if (selectedSubcategory) {
        // Search within subcategory
        return selectedSubcategory.sprites.filter((sprite) =>
          sprite.toLowerCase().includes(lowerQuery),
        );
      } else if (selectedCategory) {
        // Search within category
        return selectedCategory.sprites.filter((sprite) =>
          sprite.toLowerCase().includes(lowerQuery),
        );
      } else {
        // Global search
        return categories
          .flatMap((cat) => cat.sprites)
          .filter((sprite) => sprite.toLowerCase().includes(lowerQuery));
      }
    } else if (selectedSubcategory) {
      // Subcategory detail mode
      return selectedSubcategory.sprites;
    } else if (selectedCategory) {
      // Category detail mode - but don't show sprites if there are subcategories
      if (
        selectedCategory.subcategories &&
        selectedCategory.subcategories.length > 0
      ) {
        return [];
      }
      return selectedCategory.sprites;
    } else {
      // Categories list mode
      return [];
    }
  }, [query, selectedCategory, selectedSubcategory, categories]);

  // Calculate visible range for virtual scrolling
  const { startIndex, endIndex, offsetY } = useMemo(() => {
    const start = Math.max(0, Math.floor(scrollTop / ITEM_HEIGHT) - 2);
    const end = Math.min(displayItems.length, start + VISIBLE_ITEMS + 4);
    const offset = start * ITEM_HEIGHT;
    return { startIndex: start, endIndex: end, offsetY: offset };
  }, [scrollTop, displayItems.length]);

  const visibleSprites = useMemo(
    () => displayItems.slice(startIndex, endIndex),
    [displayItems, startIndex, endIndex],
  );

  // Reset and focus when opened
  useEffect(() => {
    if (isOpen) {
      setTimeout(() => {
        setQuery("");
        setSelectedIndex(0);
        setScrollTop(0);
        setViewMode("categories");
        setSelectedCategory(null);
        setSelectedSubcategory(null);
        setBreadcrumb([]);
        inputRef.current?.focus();
      }, 0);
    }
  }, [isOpen]);

  // Load visible sprites
  useEffect(() => {
    if (!isOpen) return;
    visibleSprites.forEach((sprite) => {
      loadSprite(sprite as IconName);
    });
  }, [visibleSprites, isOpen, loadSprite]);

  // Auto-select first result when filtering
  useEffect(() => {
    setTimeout(() => {
      setSelectedIndex(0);
      setScrollTop(0);
      if (listRef.current) {
        listRef.current.scrollTop = 0;
      }
    }, 0);
  }, [query, selectedCategory, selectedSubcategory]);

  useGlobalKeyboardShortcut(
    [
      {
        keys: ["Escape"],
        handler: () => {
          if (selectedSubcategory) {
            // Go back to category (showing subcategories)
            setSelectedSubcategory(null);
            setBreadcrumb([selectedCategory!.name]);
            setViewMode("category-detail");
          } else if (selectedCategory) {
            // Go back to categories
            setSelectedCategory(null);
            setBreadcrumb([]);
            setViewMode("categories");
          } else {
            onClose();
          }
          return true;
        },
      },
      {
        keys: ["ArrowDown"],
        handler: (e) => {
          e.preventDefault();
          if (viewMode === "categories") {
            setSelectedIndex((prev) =>
              Math.min(prev + 1, categories.length - 1),
            );
          } else if (
            selectedCategory &&
            !selectedSubcategory &&
            selectedCategory.subcategories
          ) {
            // Navigating subcategories
            setSelectedIndex((prev) =>
              Math.min(prev + 1, selectedCategory.subcategories!.length - 1),
            );
          } else {
            setSelectedIndex((prev) =>
              Math.min(prev + 1, displayItems.length - 1),
            );
          }
          return true;
        },
      },
      {
        keys: ["ArrowUp"],
        handler: (e) => {
          e.preventDefault();
          setSelectedIndex((prev) => Math.max(prev - 1, 0));
          return true;
        },
      },
      {
        keys: ["Enter"],
        handler: (e) => {
          e.preventDefault();
          if (query) {
            // Handle global search
            if (displayItems[selectedIndex]) {
              onSelectSprite(displayItems[selectedIndex] as IconName);
              onClose();
            }
            return true;
          }
          if (viewMode === "categories") {
            // Opening a main category
            const category = categories[selectedIndex];
            if (category) {
              setSelectedCategory(category);
              setBreadcrumb([category.name]);
              setViewMode("category-detail");
              setSelectedIndex(0);
            }
          } else if (
            selectedCategory &&
            !selectedSubcategory &&
            selectedCategory.subcategories
          ) {
            // Opening a subcategory
            const subcategory = selectedCategory.subcategories[selectedIndex];
            if (subcategory) {
              setSelectedSubcategory(subcategory);
              setViewMode("subcategory-detail");
              setBreadcrumb([selectedCategory.name, subcategory.name]);
              setSelectedIndex(0);
            }
          } else if (displayItems[selectedIndex]) {
            // Selecting a sprite
            onSelectSprite(displayItems[selectedIndex] as IconName);
            onClose();
          }
          return true;
        },
      },
      {
        keys: ["Backspace"],
        when: () => !query,
        handler: (e) => {
          if (!query) {
            e.preventDefault();
            if (selectedSubcategory) {
              // Go back to category (showing subcategories)
              setSelectedSubcategory(null);
              setBreadcrumb([selectedCategory!.name]);
              setViewMode("category-detail");
            } else if (selectedCategory) {
              // Go back to categories
              setSelectedCategory(null);
              setBreadcrumb([]);
              setViewMode("categories");
            }
          }
          return true;
        },
      },
    ],
    isOpen,
  ); // Only active when LayerSearch is open
  const handleScroll = (e: React.UIEvent<HTMLDivElement>) => {
    setScrollTop(e.currentTarget.scrollTop);
  };

  const handleCategoryClick = (category: SpriteCategory) => {
    setSelectedCategory(category);
    setBreadcrumb([category.name]);
    setViewMode("category-detail");
    setSelectedIndex(0);
  };

  const handleSubcategoryClick = (subcategory: SpriteCategory) => {
    setSelectedSubcategory(subcategory);
    setBreadcrumb([selectedCategory!.name, subcategory.name]);
    setViewMode("subcategory-detail");
    setSelectedIndex(0);
  };

  const handleBackToCategories = () => {
    setSelectedCategory(null);
    setSelectedSubcategory(null);
    setBreadcrumb([]);
    setViewMode("categories");
    setQuery("");
  };

  const handleBackToCategory = () => {
    setSelectedSubcategory(null);
    setBreadcrumb([selectedCategory!.name]);
    setViewMode(
      selectedCategory!.subcategories!.length > 0
        ? "category-detail"
        : "categories",
    );
    setQuery("");
  };

  if (!isOpen) return null;

  const totalHeight = displayItems.length * ITEM_HEIGHT;

  return (
    <>
      {/* Backdrop */}
      <div
        className="fixed inset-0 bg-black/40 backdrop-blur-sm z-30 animate-fade-in"
        onClick={onClose}
      />

      {/* Search Dialog */}
      <div className="fixed inset-0 z-40 flex items-start justify-center pt-[15vh] pointer-events-none">
        <div
          className="bg-white rounded-xl shadow-2xl w-full max-w-2xl pointer-events-auto animate-slide-up overflow-hidden border border-gray-200"
          style={{
            animation: "slideUp 0.2s cubic-bezier(0.16, 1, 0.3, 1)",
          }}
        >
          {/* Breadcrumb / Header */}
          {breadcrumb.length > 0 && (
            <div className="px-4 py-2 bg-blue-50 border-b border-blue-200 flex items-center gap-2">
              <button
                onClick={handleBackToCategories}
                className="text-blue-600 hover:text-blue-800 flex items-center gap-1 text-sm font-semibold"
              >
                <svg
                  width="16"
                  height="16"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="2"
                >
                  <path d="M10 6L6 10L10 14" />
                </svg>
                All Categories
              </button>
              <span className="text-blue-400">/</span>
              {breadcrumb.length === 1 ? (
                <span className="text-blue-900 font-semibold text-sm">
                  {breadcrumb[0]}
                </span>
              ) : (
                <>
                  <button
                    onClick={handleBackToCategory}
                    className="text-blue-600 hover:text-blue-800 text-sm font-semibold"
                  >
                    {breadcrumb[0]}
                  </button>
                  <span className="text-blue-400">/</span>
                  <span className="text-blue-900 font-semibold text-sm">
                    {breadcrumb[1]}
                  </span>
                </>
              )}
            </div>
          )}

          {/* Search Input */}
          <div className="p-4 border-b border-gray-200 bg-gradient-to-r from-gray-50 to-white">
            <div className="relative">
              <div className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-400">
                <svg
                  width="20"
                  height="20"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="2"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                >
                  <circle cx="9" cy="9" r="7" />
                  <path d="M14 14l5 5" />
                </svg>
              </div>
              <input
                ref={inputRef}
                type="text"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder={
                  selectedSubcategory
                    ? `Search in ${selectedSubcategory.name}...`
                    : selectedCategory
                      ? `Search in ${selectedCategory.name}...`
                      : "Search sprites or browse categories..."
                }
                className="w-full pl-11 pr-4 py-3 text-base border-2 border-gray-200 rounded-lg focus:border-blue-500 focus:ring-4 focus:ring-blue-100 outline-none transition-all font-medium"
              />
              {query && (
                <button
                  onClick={() => setQuery("")}
                  className="absolute right-3 top-1/2 -translate-y-1/2 text-gray-400 hover:text-gray-600 transition-colors"
                >
                  <svg
                    width="16"
                    height="16"
                    fill="none"
                    stroke="currentColor"
                    strokeWidth="2"
                  >
                    <path d="M4 4l8 8M12 4l-8 8" />
                  </svg>
                </button>
              )}
            </div>
          </div>

          {/* Results List */}
          <div
            ref={listRef}
            className="max-h-96 overflow-y-auto overscroll-contain"
            onScroll={handleScroll}
          >
            {/* Categories View */}
            {viewMode === "categories" && !query && (
              <div className="p-2">
                {categories.map((category, idx) => (
                  <button
                    key={category.id}
                    onClick={() => handleCategoryClick(category)}
                    onMouseEnter={() => setSelectedIndex(idx)}
                    className={`w-full flex items-center justify-between gap-4 p-4 rounded-lg text-left transition-all mb-2 ${
                      idx === selectedIndex
                        ? "bg-blue-50 border-2 border-blue-500 shadow-sm"
                        : "border-2 border-transparent hover:bg-gray-50"
                    }`}
                  >
                    <div className="flex items-center gap-4 flex-1">
                      <div
                        className={`w-12 h-12 rounded-lg flex items-center justify-center shrink-0 transition-all ${
                          idx === selectedIndex
                            ? "bg-blue-500 text-white"
                            : "bg-gray-100 text-gray-600"
                        }`}
                      >
                        <svg
                          width="24"
                          height="24"
                          fill="none"
                          stroke="currentColor"
                          strokeWidth="2"
                        >
                          <path d="M3 7h18M3 12h18M3 17h18" />
                        </svg>
                      </div>
                      <div className="flex-1 min-w-0">
                        <div
                          className={`font-semibold truncate transition-colors ${
                            idx === selectedIndex
                              ? "text-blue-900"
                              : "text-gray-800"
                          }`}
                        >
                          {category.name}
                        </div>
                        <div className="text-xs text-gray-500 mt-0.5">
                          {category.sprites.length} sprites
                          {category.subcategories &&
                            ` • ${category.subcategories.length} subcategories`}
                        </div>
                      </div>
                    </div>
                    <svg
                      width="20"
                      height="20"
                      fill="none"
                      stroke="currentColor"
                      strokeWidth="2"
                      className={
                        idx === selectedIndex
                          ? "text-blue-600"
                          : "text-gray-400"
                      }
                    >
                      <path d="M9 6l6 6-6 6" />
                    </svg>
                  </button>
                ))}
              </div>
            )}

            {/* Subcategories View */}
            {viewMode === "category-detail" &&
              !query &&
              selectedCategory &&
              selectedCategory.subcategories &&
              selectedCategory.subcategories.length > 0 && (
                <div className="p-2">
                  {selectedCategory.subcategories.map((subcategory, idx) => (
                    <button
                      key={subcategory.id}
                      onClick={() => handleSubcategoryClick(subcategory)}
                      onMouseEnter={() => setSelectedIndex(idx)}
                      className={`w-full flex items-center justify-between gap-4 p-4 rounded-lg text-left transition-all mb-2 ${
                        idx === selectedIndex
                          ? "bg-blue-50 border-2 border-blue-500 shadow-sm"
                          : "border-2 border-transparent hover:bg-gray-50"
                      }`}
                    >
                      <div className="flex items-center gap-4 flex-1">
                        <div
                          className={`w-12 h-12 rounded-lg flex items-center justify-center shrink-0 transition-all ${
                            idx === selectedIndex
                              ? "bg-blue-500 text-white"
                              : "bg-gray-100 text-gray-600"
                          }`}
                        >
                          <svg
                            width="24"
                            height="24"
                            fill="none"
                            stroke="currentColor"
                            strokeWidth="2"
                          >
                            <path d="M3 9h18M3 15h18" />
                          </svg>
                        </div>
                        <div className="flex-1 min-w-0">
                          <div
                            className={`font-semibold truncate transition-colors ${
                              idx === selectedIndex
                                ? "text-blue-900"
                                : "text-gray-800"
                            }`}
                          >
                            {subcategory.name}
                          </div>
                          <div className="text-xs text-gray-500 mt-0.5">
                            {subcategory.sprites.length} sprites
                          </div>
                        </div>
                      </div>
                      <svg
                        width="20"
                        height="20"
                        fill="none"
                        stroke="currentColor"
                        strokeWidth="2"
                        className={
                          idx === selectedIndex
                            ? "text-blue-600"
                            : "text-gray-400"
                        }
                      >
                        <path d="M9 6l6 6-6 6" />
                      </svg>
                    </button>
                  ))}
                </div>
              )}

            {/* Sprite Results (Search or Subcategory Detail) */}
            {(query || viewMode === "subcategory-detail") &&
              displayItems.length > 0 && (
                <div style={{ height: totalHeight, position: "relative" }}>
                  <div
                    style={{
                      transform: `translateY(${offsetY}px)`,
                      position: "absolute",
                      width: "100%",
                    }}
                    className="p-2"
                  >
                    {visibleSprites.map((sprite, idx) => {
                      const index = startIndex + idx;
                      return (
                        <button
                          key={sprite}
                          onClick={() => {
                            onSelectSprite(sprite as IconName);
                            onClose();
                          }}
                          onMouseEnter={() => setSelectedIndex(index)}
                          className={`w-full flex items-center gap-4 p-3 rounded-lg text-left transition-all mb-2 ${
                            index === selectedIndex
                              ? "bg-blue-50 border-2 border-blue-500 shadow-sm"
                              : "border-2 border-transparent hover:bg-gray-50"
                          }`}
                          style={{ height: ITEM_HEIGHT - 8 }}
                        >
                          <div
                            className={`w-14 h-14 rounded-lg border-2 flex items-center justify-center shrink-0 transition-all ${
                              index === selectedIndex
                                ? "border-blue-300 bg-white shadow-md scale-105"
                                : "border-gray-200 bg-gray-50"
                            }`}
                          >
                            {sprite === "empty" ? (
                              <div className="w-full h-full bg-gradient-to-br from-gray-100 to-gray-200 rounded" />
                            ) : (
                              <SpritePreview
                                sprite={sprite}
                                spriteCache={spriteCache}
                                size={48}
                              />
                            )}
                          </div>
                          <div className="flex-1 min-w-0">
                            <div
                              className={`font-mono font-semibold truncate transition-colors ${
                                index === selectedIndex
                                  ? "text-blue-900"
                                  : "text-gray-800"
                              }`}
                            >
                              {sprite}
                            </div>
                            <div className="text-xs text-gray-500 mt-0.5">
                              Layer sprite
                            </div>
                          </div>
                          {index === selectedIndex && (
                            <div className="text-blue-600 font-bold text-xs bg-blue-100 px-2 py-1 rounded">
                              ↵
                            </div>
                          )}
                        </button>
                      );
                    })}
                  </div>
                </div>
              )}

            {/* Empty State */}
            {(query || viewMode === "category-detail") &&
              displayItems.length === 0 && (
                <div className="p-12 text-center">
                  <div className="text-gray-400 mb-2">
                    <svg
                      className="w-12 h-12 mx-auto opacity-50"
                      fill="none"
                      stroke="currentColor"
                      strokeWidth="2"
                    >
                      <circle cx="24" cy="24" r="20" />
                      <path d="M24 16v8M24 32h.01" />
                    </svg>
                  </div>
                  <p className="text-gray-600 font-medium">No sprites found</p>
                  <p className="text-sm text-gray-400 mt-1">
                    Try a different search term
                  </p>
                </div>
              )}
          </div>

          {/* Footer */}
          <div className="px-4 py-2.5 bg-gray-50 border-t border-gray-200 flex items-center justify-between text-xs">
            <div className="flex items-center gap-3 text-gray-500">
              <span className="flex items-center gap-1.5">
                <kbd className="px-1.5 py-0.5 bg-white border border-gray-300 rounded font-mono font-semibold shadow-sm">
                  ↑↓
                </kbd>
                Navigate
              </span>
              <span className="flex items-center gap-1.5">
                <kbd className="px-1.5 py-0.5 bg-white border border-gray-300 rounded font-mono font-semibold shadow-sm">
                  ↵
                </kbd>
                {viewMode === "categories" ? "Open" : "Select"}
              </span>
              <span className="flex items-center gap-1.5">
                <kbd className="px-1.5 py-0.5 bg-white border border-gray-300 rounded font-mono font-semibold shadow-sm">
                  Esc
                </kbd>
                {selectedSubcategory
                  ? "Back to Category"
                  : selectedCategory
                    ? "Back"
                    : "Close"}
              </span>
            </div>
            <div className="text-gray-400">
              {viewMode === "categories"
                ? `${categories.length} categories`
                : selectedCategory &&
                    !selectedSubcategory &&
                    selectedCategory.subcategories &&
                    selectedCategory.subcategories.length > 0
                  ? `${selectedCategory.subcategories.length} subcategories`
                  : `${displayItems.length} ${displayItems.length === 1 ? "sprite" : "sprites"}`}
            </div>
          </div>
        </div>
      </div>

      <style>{`
        @keyframes slideUp {
          from {
            opacity: 0;
            transform: translateY(20px);
          }
          to {
            opacity: 1;
            transform: translateY(0);
          }
        }

        @keyframes fade-in {
          from {
            opacity: 0;
          }
          to {
            opacity: 1;
          }
        }

        .animate-slide-up {
          animation: slideUp 0.2s cubic-bezier(0.16, 1, 0.3, 1);
        }

        .animate-fade-in {
          animation: fade-in 0.15s ease-out;
        }
      `}</style>
    </>
  );
};
