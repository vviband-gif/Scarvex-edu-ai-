import React, { useMemo, useState } from 'react';
import { Keyboard, Search, X } from 'lucide-react';
import { AnimatePresence, motion } from 'motion/react';
import { SHORTCUT_GROUPS, type ShortcutGroup } from '../lib/keyboardShortcuts';

interface KeyboardShortcutsModalProps {
  open: boolean;
  onClose: () => void;
}

export function KeyboardShortcutsModal({ open, onClose }: KeyboardShortcutsModalProps) {
  const [query, setQuery] = useState('');
  const [activeTab, setActiveTab] = useState<'all' | ShortcutGroup['id']>('all');

  const filteredGroups = useMemo(() => {
    const q = query.trim().toLowerCase();
    return SHORTCUT_GROUPS.filter((g) => activeTab === 'all' || g.id === activeTab)
      .map((g) => ({
        ...g,
        items: g.items.filter(
          (item) =>
            !q ||
            item.description.toLowerCase().includes(q) ||
            item.keys.some((k) => k.toLowerCase().includes(q)) ||
            g.title.toLowerCase().includes(q),
        ),
      }))
      .filter((g) => g.items.length > 0);
  }, [query, activeTab]);

  return (
    <AnimatePresence>
      {open && (
        <div
          className="fixed inset-0 z-[60] flex items-center justify-center p-4"
          role="dialog"
          aria-modal="true"
          aria-label="Keyboard Shortcuts"
        >
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            onClick={onClose}
            className="absolute inset-0 bg-black/80"
          />
          <motion.div
            initial={{ opacity: 0, scale: 0.95, y: 8 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={{ opacity: 0, scale: 0.96, y: 6 }}
            transition={{ duration: 0.16 }}
            className="relative z-10 w-full max-w-2xl max-h-[85dvh] rounded-2xl border border-[#292929] bg-[#111111] text-[#FFFFFF] shadow-2xl flex flex-col overflow-hidden"
          >
            <div className="px-5 py-4 border-b border-[#292929] flex items-center justify-between gap-3 shrink-0">
              <div className="flex items-center gap-2.5">
                <span className="w-8 h-8 rounded-xl border border-[#292929] bg-[#181818] flex items-center justify-center">
                  <Keyboard className="w-4 h-4 text-[#FFFFFF]" />
                </span>
                <div>
                  <h2 className="font-display text-sm font-semibold text-[#FFFFFF]">
                    Global Keyboard Navigation Shortcuts
                  </h2>
                  <p className="text-[11px] text-[#A1A1AA]">
                    Shortcuts automatically pause whenever a text input is focused.
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={onClose}
                aria-label="Close keyboard shortcuts"
                className="w-8 h-8 rounded-xl border border-[#292929] bg-[#181818] hover:border-[#FFFFFF] flex items-center justify-center text-[#A1A1AA] hover:text-[#FFFFFF] transition-all active:scale-[0.96]"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="px-5 py-3 border-b border-[#292929] bg-[#111111] flex flex-col sm:flex-row sm:items-center gap-2.5 shrink-0">
              <div className="relative flex-1">
                <Search className="w-3.5 h-3.5 text-[#71717A] absolute left-3 top-2.5" />
                <input
                  autoFocus
                  value={query}
                  onChange={(e) => setQuery(e.target.value)}
                  placeholder="Filter shortcuts (e.g. Space, Flashcards, Quiz, Arrow)..."
                  className="w-full rounded-xl border border-[#292929] bg-[#181818] pl-8 pr-3 py-1.5 text-xs text-[#FFFFFF] placeholder:text-[#71717A] focus:outline-none focus:border-[#FFFFFF]"
                />
              </div>
              <div className="flex items-center gap-1 overflow-x-auto">
                {(
                  [
                    ['all', 'All'],
                    ['global', 'Global'],
                    ['flashcards', 'Flashcards'],
                    ['quizzes', 'Quizzes'],
                    ['chords', 'Go-To'],
                  ] as const
                ).map(([id, label]) => (
                  <button
                    key={id}
                    type="button"
                    onClick={() => setActiveTab(id)}
                    className={`px-2.5 py-1 rounded-lg text-[11px] font-medium border whitespace-nowrap transition-all active:scale-[0.97] ${
                      activeTab === id
                        ? 'bg-[#FFFFFF] text-[#000000] border-[#FFFFFF]'
                        : 'bg-[#181818] text-[#A1A1AA] border-[#292929] hover:border-[#52525B] hover:text-[#FFFFFF]'
                    }`}
                  >
                    {label}
                  </button>
                ))}
              </div>
            </div>

            <div className="flex-1 overflow-y-auto p-5 space-y-5 bg-[#000000]">
              {filteredGroups.map((group) => (
                <section key={group.id} className="space-y-2">
                  <div>
                    <h3 className="text-xs font-semibold text-[#FFFFFF] font-display">
                      {group.title}
                    </h3>
                    <p className="text-[11px] text-[#71717A]">{group.subtitle}</p>
                  </div>
                  <div className="divide-y divide-[#292929] rounded-2xl border border-[#292929] bg-[#181818]">
                    {group.items.map((item, idx) => (
                      <div
                        key={idx}
                        className="px-3.5 py-2.5 flex items-center justify-between gap-4 text-xs"
                      >
                        <span className="text-[#A1A1AA]">{item.description}</span>
                        <span className="flex items-center gap-1 shrink-0">
                          {item.keys.map((k, kIdx) => (
                            <React.Fragment key={`${k}-${kIdx}`}>
                              {kIdx > 0 && group.id === 'chords' && (
                                <span className="text-[10px] font-mono text-[#71717A]">then</span>
                              )}
                              <kbd className="px-2 py-0.5 rounded-md border border-[#292929] bg-[#111111] font-mono text-[11px] text-[#FFFFFF] whitespace-nowrap">
                                {k}
                              </kbd>
                            </React.Fragment>
                          ))}
                        </span>
                      </div>
                    ))}
                  </div>
                </section>
              ))}
              {filteredGroups.length === 0 && (
                <p className="text-xs text-[#71717A] text-center py-8">
                  No matching shortcuts found for &ldquo;{query}&rdquo;.
                </p>
              )}
            </div>

            <div className="px-5 py-3 border-t border-[#292929] bg-[#111111] flex items-center justify-between text-[11px] font-mono text-[#71717A] shrink-0">
              <span>Press ? or Ctrl+/ anywhere to toggle</span>
              <span>ESC to close</span>
            </div>
          </motion.div>
        </div>
      )}
    </AnimatePresence>
  );
}
