import { Keyboard, X } from 'lucide-react';
import React, { useEffect, useRef } from 'react';

interface ShortcutsHelpModalProps {
  isOpen: boolean;
  onClose: () => void;
}

const SHORTCUT_GROUPS = [
  {
    title: 'Tools',
    items: [
      { keys: 'V', label: 'Select & marquee' },
      { keys: 'H / Space', label: 'Hand / pan canvas' },
      { keys: 'N', label: 'Sticky note' },
      { keys: 'T', label: 'Rich text box' },
      { keys: 'S', label: 'Shape' },
      { keys: 'L', label: 'Smart connector' },
      { keys: 'D', label: 'Freehand pen / highlighter / eraser' },
      { keys: 'I', label: 'Upload image' },
      { keys: 'F', label: 'Frame' },
      { keys: 'C', label: 'Pin comment thread' },
    ],
  },
  {
    title: 'Editing & Layers',
    items: [
      { keys: 'Ctrl + Z', label: 'Undo' },
      { keys: 'Ctrl + Shift + Z', label: 'Redo' },
      { keys: 'Ctrl + C / X / V', label: 'Copy, cut, paste' },
      { keys: 'Ctrl + D', label: 'Duplicate selection' },
      { keys: 'Ctrl + G', label: 'Group selection' },
      { keys: 'Ctrl + Shift + G', label: 'Ungroup selection' },
      { keys: '[ / ]', label: 'Send backward / bring forward' },
      { keys: 'Arrow / Shift+Arrow', label: 'Nudge selected objects' },
      { keys: 'Del / Backspace', label: 'Delete selection' },
    ],
  },
  {
    title: 'View & Workshop',
    items: [
      { keys: 'Ctrl + + / -', label: 'Zoom in / zoom out' },
      { keys: 'Ctrl + 0', label: 'Reset zoom to 100%' },
      { keys: 'Shift + 1', label: 'Fit all board objects in view' },
      { keys: 'Ctrl + F', label: 'Search within board' },
      { keys: 'G / Shift + G', label: 'Cycle grid style / toggle snap' },
      { keys: 'M / P', label: 'Toggle minimap / properties panel' },
      { keys: '?', label: 'Open keyboard shortcuts help' },
      { keys: 'Esc', label: 'Clear selection / exit presentation' },
    ],
  },
] as const;

export const ShortcutsHelpModal: React.FC<ShortcutsHelpModalProps> = ({
  isOpen,
  onClose,
}) => {
  const closeBtnRef = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    if (!isOpen) return;
    closeBtnRef.current?.focus();
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        onClose();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [isOpen, onClose]);

  if (!isOpen) return null;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="shortcuts-modal-title"
      onClick={onClose}
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/55 p-4 backdrop-blur-xs"
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-3xl overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-2xl dark:border-slate-700 dark:bg-slate-900"
      >
        <div className="flex items-center justify-between border-b border-slate-100 px-5 py-3.5 dark:border-slate-800">
          <div className="flex items-center gap-2">
            <Keyboard className="h-4 w-4 text-indigo-500" />
            <h2
              id="shortcuts-modal-title"
              className="text-sm font-bold text-slate-900 dark:text-slate-100"
            >
              Keyboard Shortcuts &amp; Accessibility
            </h2>
          </div>
          <button
            ref={closeBtnRef}
            type="button"
            onClick={onClose}
            aria-label="Close shortcuts dialog"
            className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-700 dark:hover:bg-slate-800 dark:hover:text-slate-200"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="grid max-h-[70vh] grid-cols-1 gap-5 overflow-y-auto p-5 md:grid-cols-3">
          {SHORTCUT_GROUPS.map((group) => (
            <section key={group.title} className="space-y-2">
              <h3 className="text-[11px] font-bold tracking-wider text-indigo-600 uppercase dark:text-indigo-400">
                {group.title}
              </h3>
              <ul className="space-y-1.5">
                {group.items.map((item) => (
                  <li
                    key={item.keys}
                    className="flex items-center justify-between gap-2 text-xs"
                  >
                    <span className="text-slate-600 dark:text-slate-300">
                      {item.label}
                    </span>
                    <kbd className="font-mono-num shrink-0 rounded-md border border-slate-200 bg-slate-50 px-1.5 py-0.5 text-[10px] font-semibold text-slate-700 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200">
                      {item.keys}
                    </kbd>
                  </li>
                ))}
              </ul>
            </section>
          ))}
        </div>
      </div>
    </div>
  );
};
