import React from 'react';
import { ChevronRight } from 'lucide-react';
import { AnimatePresence, motion, useReducedMotion } from 'motion/react';
import {
  type NavCategory,
  type NavCategoryId,
  matchesNavQuery,
  normalizeNavSection,
} from '../../lib/navigationConfig';
import type { NavSection } from '../../types/study';

interface CategoryNavAccordionProps {
  categories: NavCategory[];
  expandedIds: Set<NavCategoryId>;
  activeSection: NavSection;
  query: string;
  onToggleCategory: (categoryId: NavCategoryId) => void;
  onNavigate: (section: NavSection) => void;
  dueFlashcardsCount?: number;
  variant: 'sidebar' | 'drawer';
}

export function CategoryNavAccordion({
  categories,
  expandedIds,
  activeSection,
  query,
  onToggleCategory,
  onNavigate,
  dueFlashcardsCount = 0,
  variant,
}: CategoryNavAccordionProps) {
  const prefersReducedMotion = useReducedMotion();
  const normalizedActive = normalizeNavSection(activeSection);
  const trimmedQuery = query.trim();
  const isSearching = trimmedQuery.length > 0;
  const isDrawer = variant === 'drawer';

  const visibleGroups = categories
    .map((category) => ({
      category,
      items: isSearching
        ? category.items.filter((item) => matchesNavQuery(item, category, trimmedQuery))
        : category.items,
    }))
    .filter((group) => group.items.length > 0);

  if (visibleGroups.length === 0) {
    return (
      <div className="px-3 py-6 text-center text-xs text-[var(--text-dim)]">
        No matching categories or tools for &ldquo;{trimmedQuery}&rdquo;.
      </div>
    );
  }

  return (
    <div className={isDrawer ? 'space-y-1.5' : 'space-y-1'}>
      {visibleGroups.map(({ category, items }) => {
        const CategoryIcon = category.icon;
        const hasActiveChild = category.items.some((item) => item.id === normalizedActive);
        const isExpanded = isSearching || expandedIds.has(category.id);

        return (
          <div key={category.id} className="select-none">
            <button
              type="button"
              aria-expanded={isExpanded}
              onClick={() => {
                // Single-item categories still expand/collapse cleanly, OR jump directly when clicked?
                // Always toggle expand/collapse on the category header so dropdown behavior is uniform.
                onToggleCategory(category.id);
              }}
              className={`group relative w-full flex items-center gap-2.5 rounded-[6px] text-left transition-colors duration-150 ${
                isDrawer ? 'min-h-[44px] px-3 text-[13px]' : 'h-[34px] px-2.5 text-[12.5px]'
              } ${
                hasActiveChild
                  ? 'bg-[var(--accent-subtle)] text-[var(--text)] font-medium'
                  : 'text-[var(--text-muted)] hover:text-[var(--text)] hover:bg-[var(--card-hover)] font-medium'
              }`}
            >
              {hasActiveChild && (
                <span
                  aria-hidden="true"
                  className="absolute left-0 top-1.5 bottom-1.5 w-[2px] rounded-full bg-[var(--accent)]"
                />
              )}
              <CategoryIcon
                className={`w-4 h-4 shrink-0 ${
                  hasActiveChild ? 'text-[var(--accent)]' : 'text-[var(--text-muted)] group-hover:text-[var(--text)]'
                }`}
                strokeWidth={1.6}
              />
              <span className="flex-1 truncate">{category.label}</span>
              <span className="font-mono text-[10px] tabular-nums text-[var(--text-dim)] shrink-0">
                {items.length}
              </span>
              <ChevronRight
                className={`w-3.5 h-3.5 shrink-0 text-[var(--text-dim)] transition-transform duration-150 ${
                  isExpanded ? 'rotate-90 text-[var(--text-muted)]' : ''
                }`}
                strokeWidth={1.75}
              />
            </button>

            <AnimatePresence initial={false}>
              {isExpanded && (
                <motion.div
                  key={`${category.id}-panel`}
                  initial={prefersReducedMotion ? { opacity: 1 } : { height: 0, opacity: 0 }}
                  animate={prefersReducedMotion ? { opacity: 1 } : { height: 'auto', opacity: 1 }}
                  exit={prefersReducedMotion ? { opacity: 0 } : { height: 0, opacity: 0 }}
                  transition={{ duration: 0.16, ease: [0.22, 1, 0.36, 1] }}
                  className="overflow-hidden"
                >
                  <div
                    className={`mt-0.5 ml-3 pl-2.5 border-l border-[var(--border)] space-y-0.5 ${
                      isDrawer ? 'pb-1.5' : 'pb-1'
                    }`}
                  >
                    {items.map((item) => {
                      const ItemIcon = item.icon;
                      const active = normalizedActive === item.id;
                      return (
                        <button
                          key={item.id}
                          type="button"
                          aria-current={active ? 'page' : undefined}
                          onClick={() => onNavigate(item.id)}
                          className={`relative w-full flex items-center gap-2 rounded-[6px] text-left transition-colors duration-150 ${
                            isDrawer
                              ? 'min-h-[42px] px-3 text-[13px]'
                              : 'h-[31px] px-2 text-[12.5px]'
                          } ${
                            active
                              ? 'bg-[var(--card-hover)] text-[var(--text)] font-medium'
                              : 'text-[var(--text-muted)] hover:text-[var(--text)] hover:bg-[var(--card)]'
                          }`}
                        >
                          {active && (
                            <span
                              aria-hidden="true"
                              className="w-1.5 h-1.5 rounded-full bg-[var(--accent)] shrink-0"
                            />
                          )}
                          <ItemIcon
                            className={`w-3.5 h-3.5 shrink-0 ${
                              active ? 'text-[var(--accent)]' : 'text-[var(--text-dim)]'
                            }`}
                            strokeWidth={1.6}
                          />
                          <span className="flex-1 truncate">{item.label}</span>
                          {item.id === 'flashcards' && dueFlashcardsCount > 0 && (
                            <span className="ml-auto font-mono text-[10px] tabular-nums px-1.5 py-0.5 rounded bg-[var(--accent-subtle)] text-[var(--accent)] leading-none">
                              {dueFlashcardsCount}
                            </span>
                          )}
                        </button>
                      );
                    })}
                  </div>
                </motion.div>
              )}
            </AnimatePresence>
          </div>
        );
      })}
    </div>
  );
}
