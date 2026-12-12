import { hasMinBoardRole, screenToWorld, type ToolType } from '@openboard/shared';
import {
  AppWindow,
  ArrowUpRight,
  Frame,
  Globe,
  Hand,
  ImagePlus,
  LayoutGrid,
  MessageSquare,
  MousePointer2,
  PenTool,
  Shapes,
  SmilePlus,
  StickyNote,
  Type,
  Zap,
} from 'lucide-react';
import React, { useState } from 'react';
import { useBoardDocumentStore } from '../../store/boardDocumentStore';
import { useCanvasStore } from '../../store/canvasStore';
import { useCollaborationStore } from '../../store/collaborationStore';
import { useToastStore } from '../../store/toastStore';
import { OPENBOARD_NEWTAB_URL } from '../../utils/browserTabs';
import { isElectronDesktop } from '../../utils/desktopBridge';
import {
  createBrowserObject,
  createDesktopAppObject,
} from '../../utils/formatFactories';
import { FormatsMenuPopover } from './FormatsMenuPopover';
import { StickersPopover } from './StickersPopover';

export interface ToolDefinition {
  id: ToolType;
  label: string;
  shortcut: string;
  upcoming?: boolean;
  description: string;
  icon: React.ComponentType<{ className?: string }>;
}

export const CANVAS_TOOLS: readonly ToolDefinition[] = [
  {
    id: 'select',
    label: 'Select',
    shortcut: 'V',
    description: 'Select, marquee, move, resize & rotate objects',
    icon: MousePointer2,
  },
  {
    id: 'hand',
    label: 'Hand / Pan',
    shortcut: 'H',
    description: 'Drag anywhere to pan the infinite canvas',
    icon: Hand,
  },
  {
    id: 'sticky',
    label: 'Sticky Note',
    shortcut: 'N',
    description: 'Click canvas to place colorful editable sticky notes',
    icon: StickyNote,
  },
  {
    id: 'text',
    label: 'Text',
    shortcut: 'T',
    description: 'Click canvas to add formatted rich text blocks',
    icon: Type,
  },
  {
    id: 'shape',
    label: 'Shape',
    shortcut: 'S',
    description: 'Draw rectangles, circles, triangles, diamonds, polygons & arrows',
    icon: Shapes,
  },
  {
    id: 'connector',
    label: 'Connector',
    shortcut: 'L',
    description: 'Drag to connect objects with straight, elbow, or curved arrows',
    icon: ArrowUpRight,
  },
  {
    id: 'freehand',
    label: 'Freehand Pen',
    shortcut: 'D',
    description: 'Draw with pen, highlighter, or stroke eraser',
    icon: PenTool,
  },
  {
    id: 'image',
    label: 'Upload Image',
    shortcut: 'I',
    description: 'Upload, drag-and-drop, or paste images onto the board',
    icon: ImagePlus,
  },
  {
    id: 'frame',
    label: 'Frame',
    shortcut: 'F',
    description: 'Group areas into presentation slides & navigable frames',
    icon: Frame,
  },
  {
    id: 'comment',
    label: 'Comment',
    shortcut: 'C',
    description: 'Click anywhere on canvas to pin threaded comments & reactions',
    icon: MessageSquare,
  },
];

export const LeftToolbar: React.FC = () => {
  const activeTool = useCanvasStore((s) => s.activeTool);
  const isSpacePressed = useCanvasStore((s) => s.isSpacePressed);
  const setActiveTool = useCanvasStore((s) => s.setActiveTool);
  const viewport = useCanvasStore((s) => s.viewport);
  const stageSize = useCanvasStore((s) => s.stageSize);
  const settings = useCanvasStore((s) => s.settings);
  const addObject = useBoardDocumentStore((s) => s.addObject);
  const pushToast = useToastStore((s) => s.pushToast);
  const effectiveRole = useCollaborationStore((s) => s.effectiveRole);
  const canEdit = hasMinBoardRole(effectiveRole, 'EDITOR');
  const [activePopover, setActivePopover] = useState<
    'none' | 'formats' | 'stickers'
  >('none');

  const desktopMode = isElectronDesktop();

  const getUsableCenterWorld = () => {
    const leftInset = 76;
    const rightInset = settings.showPropertiesPanel ? 304 : 24;
    const usableCenterX =
      leftInset + Math.max(160, stageSize.width - leftInset - rightInset) / 2;
    const usableCenterY = Math.max(200, stageSize.height / 2);
    return screenToWorld({ x: usableCenterX, y: usableCenterY }, viewport);
  };

  const handleOpenNativeBrowser = () => {
    if (!canEdit) return;
    setActivePopover('none');
    const center = getUsableCenterWorld();
    const browserObj = createBrowserObject({
      x: Math.round(center.x - 430),
      y: Math.round(center.y - 300),
      chromeVariant: 'native',
      viewMode: 'live',
      title: desktopMode ? 'Native Browser 60fps' : 'Live Browser',
      url: OPENBOARD_NEWTAB_URL,
    });
    addObject(browserObj);
    setActiveTool('select');
    pushToast({
      title: desktopMode
        ? 'Native Browser 60 FPS dibuka'
        : 'Live Browser dibuka di kanvas',
      description:
        'Custom Wallpaper, Search Engine bebas, Global Bookmarks, Multi-tab & Alt+Klik foto.',
      variant: 'success',
    });
  };

  const handleOpenCanvasBrowser = () => {
    if (!canEdit) return;
    setActivePopover('none');
    const center = getUsableCenterWorld();
    const browserObj = createBrowserObject({
      x: Math.round(center.x - 380),
      y: Math.round(center.y - 280),
    });
    addObject(browserObj);
    setActiveTool('select');
    pushToast({
      title: 'Smart Web Browser dibuka di kanvas',
      description: 'Cari foto atau buka situs web lalu seret fotonya langsung ke kanvas!',
      variant: 'success',
    });
  };

  const handleOpenDesktopApp = () => {
    if (!canEdit) return;
    setActivePopover('none');
    const center = getUsableCenterWorld();
    const appObj = createDesktopAppObject({
      x: Math.round(center.x - 380),
      y: Math.round(center.y - 270),
    });
    addObject(appObj);
    setActiveTool('select');
    pushToast({
      title: 'Windows Desktop App dibuka di kanvas',
      description:
        'Pilih jendela yang terbuka atau luncurkan .exe — dukung mode Live 60 FPS & Native Sync!',
      variant: 'success',
    });
  };

  const formatsOpen = activePopover === 'formats';
  const stickersOpen = activePopover === 'stickers';

  const effectiveTool: ToolType = isSpacePressed ? 'hand' : activeTool;

  return (
    <>
      <aside
        aria-label="Canvas tools"
        className="pointer-events-auto absolute top-1/2 left-3 z-20 flex -translate-y-1/2 flex-col gap-1 rounded-2xl border border-slate-200/90 bg-white/95 p-1.5 shadow-lg shadow-slate-900/10 backdrop-blur-md dark:border-slate-700/80 dark:bg-slate-900/95 dark:shadow-black/40"
      >
        {CANVAS_TOOLS.map((tool, index) => {
          const Icon = tool.icon;
          const isActive =
            effectiveTool === tool.id && activePopover === 'none';
          const isDisabled =
            !canEdit &&
            tool.id !== 'select' &&
            tool.id !== 'hand' &&
            !(tool.id === 'comment' && hasMinBoardRole(effectiveRole, 'COMMENTER'));
          return (
            <React.Fragment key={tool.id}>
              {(index === 2 || index === 8) && (
                <div className="mx-1.5 my-0.5 h-px bg-slate-200 dark:bg-slate-700/80" />
              )}
              <button
                type="button"
                disabled={isDisabled}
                onClick={() => {
                  if (!isDisabled) {
                    setActivePopover('none');
                    setActiveTool(tool.id);
                  }
                }}
                aria-label={`${tool.label} (${tool.shortcut})`}
                aria-pressed={isActive}
                title={
                  isDisabled
                    ? `${tool.label} (Requires Editor permission)`
                    : `${tool.label} (${tool.shortcut}) — ${tool.description}`
                }
                className={`group relative flex h-9 w-9 items-center justify-center rounded-xl transition-all disabled:cursor-not-allowed disabled:opacity-35 ${
                  isActive
                    ? 'bg-indigo-600 text-white shadow-sm shadow-indigo-500/30'
                    : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900 dark:text-slate-300 dark:hover:bg-slate-800 dark:hover:text-white'
                }`}
              >
                <Icon className="h-[18px] w-[18px]" />
                {tool.upcoming && (
                  <span
                    className={`absolute right-1 bottom-1 h-1.5 w-1.5 rounded-full ${
                      isActive
                        ? 'bg-indigo-200'
                        : 'bg-slate-300 dark:bg-slate-600'
                    }`}
                  />
                )}

                {/* Hover Tooltip */}
                <span className="pointer-events-none absolute left-12 z-40 hidden items-center gap-2 rounded-lg border border-slate-200 bg-slate-900 px-2.5 py-1.5 text-[11px] font-medium whitespace-nowrap text-white shadow-lg group-hover:flex dark:border-slate-700 dark:bg-slate-800">
                  <span>{tool.label}</span>
                  <kbd className="font-mono-num rounded bg-white/15 px-1.5 py-0.5 text-[10px] text-slate-200">
                    {tool.shortcut}
                  </kbd>
                </span>
              </button>
            </React.Fragment>
          );
        })}

        <div className="mx-1.5 my-0.5 h-px bg-slate-200 dark:bg-slate-700/80" />

        {/* Stickers, Emojis, GIFs & Custom Sticker Maker */}
        <button
          type="button"
          data-testid="stickers-menu-trigger"
          disabled={!canEdit}
          onClick={() =>
            setActivePopover((cur) => (cur === 'stickers' ? 'none' : 'stickers'))
          }
          aria-label="Stickers, Emojis & GIFs"
          aria-haspopup="dialog"
          aria-expanded={stickersOpen}
          title={
            canEdit
              ? 'Stickers, Hand-Drawn Doodles, Emojis, Animated GIFs & Custom Makers'
              : 'Stickers & Doodles (Requires Editor permission)'
          }
          className={`group relative flex h-9 w-9 items-center justify-center rounded-xl transition-all disabled:cursor-not-allowed disabled:opacity-35 ${
            stickersOpen
              ? 'bg-fuchsia-600 text-white shadow-sm shadow-fuchsia-500/30'
              : 'text-fuchsia-600 hover:bg-fuchsia-50 hover:text-fuchsia-700 dark:text-fuchsia-400 dark:hover:bg-fuchsia-500/15'
          }`}
        >
          <SmilePlus className="h-[18px] w-[18px]" />
          <span className="pointer-events-none absolute left-12 z-40 hidden items-center gap-2 rounded-lg border border-slate-200 bg-slate-900 px-2.5 py-1.5 text-[11px] font-medium whitespace-nowrap text-white shadow-lg group-hover:flex dark:border-slate-700 dark:bg-slate-800">
            <span>Stickers, Doodles &amp; GIFs</span>
            <span className="rounded bg-fuchsia-500/40 px-1.5 py-0.5 text-[9px] font-bold text-fuchsia-100">
              Custom
            </span>
          </span>
        </button>

        {/* Dedicated Native 60 FPS Browser Launcher */}
        <button
          type="button"
          data-testid="launch-native-browser-btn"
          disabled={!canEdit}
          onClick={handleOpenNativeBrowser}
          aria-label={desktopMode ? 'Open Native Browser 60 FPS' : 'Open Live Browser'}
          title={
            canEdit
              ? desktopMode
                ? 'Native Browser 60 FPS — Multi-Tab, Pin ke Pinggir Layar, Mobile Mode, Alt+Klik Foto & Ad-Blocker'
                : 'Live Browser — Browser penuh bersih dengan Multi-Tab, Pin ke Pinggir Layar & Alt+Klik Foto'
              : 'Native Browser (Requires Editor permission)'
          }
          className="group relative flex h-9 w-9 items-center justify-center rounded-xl text-emerald-600 transition-all hover:bg-emerald-50 hover:text-emerald-700 disabled:cursor-not-allowed disabled:opacity-35 dark:text-emerald-400 dark:hover:bg-emerald-500/15"
        >
          <Zap className="h-[18px] w-[18px]" />
          <span className="pointer-events-none absolute left-12 z-40 hidden items-center gap-2 rounded-lg border border-slate-200 bg-slate-900 px-2.5 py-1.5 text-[11px] font-medium whitespace-nowrap text-white shadow-lg group-hover:flex dark:border-slate-700 dark:bg-slate-800">
            <span>{desktopMode ? 'Native Browser' : 'Live Browser'}</span>
            <span className="rounded bg-emerald-500/40 px-1.5 py-0.5 text-[9px] font-bold text-emerald-100">
              {desktopMode ? '60 FPS' : 'Pro'}
            </span>
          </span>
        </button>

        {/* Dedicated Windows Native Desktop App Launcher */}
        <button
          type="button"
          data-testid="launch-desktop-app-btn"
          disabled={!canEdit}
          onClick={handleOpenDesktopApp}
          aria-label="Open Windows Desktop App"
          title={
            canEdit
              ? 'Windows Desktop App — Jalankan aplikasi Windows asli (Mode Live 60 FPS & Native Synced Window)'
              : 'Windows Desktop App (Requires Editor permission)'
          }
          className="group relative flex h-9 w-9 items-center justify-center rounded-xl text-violet-600 transition-all hover:bg-violet-50 hover:text-violet-700 disabled:cursor-not-allowed disabled:opacity-35 dark:text-violet-400 dark:hover:bg-violet-500/15"
        >
          <AppWindow className="h-[18px] w-[18px]" />
          <span className="pointer-events-none absolute left-12 z-40 hidden items-center gap-2 rounded-lg border border-slate-200 bg-slate-900 px-2.5 py-1.5 text-[11px] font-medium whitespace-nowrap text-white shadow-lg group-hover:flex dark:border-slate-700 dark:bg-slate-800">
            <span>Windows Desktop App</span>
            <span className="rounded bg-violet-500/40 px-1.5 py-0.5 text-[9px] font-bold text-violet-100">
              Live + Native
            </span>
          </span>
        </button>

        {/* In-Canvas Smart Web Browser Launcher */}
        <button
          type="button"
          data-testid="launch-web-browser-btn"
          disabled={!canEdit}
          onClick={handleOpenCanvasBrowser}
          aria-label="Open Smart Web Browser"
          title={
            canEdit
              ? 'Smart Web Browser — Browsing, cari foto & drag-and-drop langsung ke kanvas'
              : 'Smart Web Browser (Requires Editor permission)'
          }
          className="group relative flex h-9 w-9 items-center justify-center rounded-xl text-sky-600 transition-all hover:bg-sky-50 hover:text-sky-700 disabled:cursor-not-allowed disabled:opacity-35 dark:text-sky-400 dark:hover:bg-sky-500/15"
        >
          <Globe className="h-[18px] w-[18px]" />
          <span className="pointer-events-none absolute left-12 z-40 hidden items-center gap-2 rounded-lg border border-slate-200 bg-slate-900 px-2.5 py-1.5 text-[11px] font-medium whitespace-nowrap text-white shadow-lg group-hover:flex dark:border-slate-700 dark:bg-slate-800">
            <span>Web Browser di Kanvas</span>
            <span className="rounded bg-sky-500/40 px-1.5 py-0.5 text-[9px] font-bold text-sky-100">
              Drag Foto
            </span>
          </span>
        </button>

        {/* Formats & Flows Launcher */}
        <button
          type="button"
          data-testid="formats-menu-trigger"
          disabled={!canEdit}
          onClick={() =>
            setActivePopover((cur) => (cur === 'formats' ? 'none' : 'formats'))
          }
          aria-label="Formats & Flows"
          aria-haspopup="menu"
          aria-expanded={formatsOpen}
          title={
            canEdit
              ? 'Formats & Flows — Add Prototype, Diagram, Table, Timeline, Kanban, Matrix, Doc, Slides, Engage, Talktrack & Flows'
              : 'Formats & Flows (Requires Editor permission)'
          }
          className={`group relative flex h-9 w-9 items-center justify-center rounded-xl transition-all disabled:cursor-not-allowed disabled:opacity-35 ${
            formatsOpen
              ? 'bg-indigo-600 text-white shadow-sm shadow-indigo-500/30'
              : 'text-indigo-600 hover:bg-indigo-50 hover:text-indigo-700 dark:text-indigo-400 dark:hover:bg-indigo-500/15'
          }`}
        >
          <LayoutGrid className="h-[18px] w-[18px]" />
          <span className="pointer-events-none absolute left-12 z-40 hidden items-center gap-2 rounded-lg border border-slate-200 bg-slate-900 px-2.5 py-1.5 text-[11px] font-medium whitespace-nowrap text-white shadow-lg group-hover:flex dark:border-slate-700 dark:bg-slate-800">
            <span>Formats &amp; Flows</span>
            <span className="rounded bg-indigo-500/40 px-1.5 py-0.5 text-[9px] font-bold text-indigo-100">
              New
            </span>
          </span>
        </button>
      </aside>

      <StickersPopover
        isOpen={stickersOpen}
        onClose={() => setActivePopover('none')}
        canEdit={canEdit}
      />

      <FormatsMenuPopover
        isOpen={formatsOpen}
        onClose={() => setActivePopover('none')}
        canEdit={canEdit}
      />
    </>
  );
};
