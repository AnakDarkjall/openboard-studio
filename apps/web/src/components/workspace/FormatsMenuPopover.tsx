import { getObjectsBounds, screenToWorld, type BoardObject } from '@openboard/shared';
import {
  AppWindow,
  CalendarRange,
  Film,
  FileText,
  GitBranch,
  Globe,
  Grid2x2,
  Kanban,
  Presentation,
  Smartphone,
  Sparkles,
  Table2,
  Video,
  Workflow,
} from 'lucide-react';
import React, { useEffect, useRef } from 'react';
import { useAuthStore } from '../../store/authStore';
import { useBoardDocumentStore } from '../../store/boardDocumentStore';
import { useCanvasStore } from '../../store/canvasStore';
import { useToastStore } from '../../store/toastStore';
import {
  createBrowserObject,
  createDesktopAppObject,
  createDocObject,
  createEngageActivityObject,
  createFlowNodeObject,
  createKanbanObject,
  createMatrixObject,
  createPrototypeObject,
  createQuickDiagramObjects,
  createSlideDeckObjects,
  createStarterAiFlowObjects,
  createTableObject,
  createTalktrackObject,
  createTimelineObject,
  createVideoObject,
} from '../../utils/formatFactories';

interface FormatsMenuPopoverProps {
  isOpen: boolean;
  onClose: () => void;
  canEdit: boolean;
}

type FormatActionId =
  | 'prototype'
  | 'diagram'
  | 'table'
  | 'timeline'
  | 'kanban'
  | 'matrix'
  | 'doc'
  | 'slides'
  | 'engage'
  | 'talktrack'
  | 'browser'
  | 'video'
  | 'desktop_app'
  | 'flows'
  | 'flow_step';

interface FormatItem {
  id: FormatActionId;
  label: string;
  description: string;
  icon: React.ComponentType<{ className?: string }>;
  colorClass: string;
  badge?: string;
}

const FORMAT_ITEMS: readonly FormatItem[] = [
  {
    id: 'prototype',
    label: 'Prototype',
    description: 'Clickable mobile & desktop wireframes',
    icon: Smartphone,
    colorClass: 'text-pink-600 dark:text-pink-400',
  },
  {
    id: 'diagram',
    label: 'Diagram',
    description: 'Editable decision flowchart & arrows',
    icon: GitBranch,
    colorClass: 'text-orange-600 dark:text-orange-400',
  },
  {
    id: 'table',
    label: 'Table',
    description: 'Structured table synced with Kanban & Timeline',
    icon: Table2,
    colorClass: 'text-emerald-600 dark:text-emerald-400',
  },
  {
    id: 'timeline',
    label: 'Timeline',
    description: 'Interactive Gantt roadmap synced with Table',
    icon: CalendarRange,
    colorClass: 'text-violet-600 dark:text-violet-400',
  },
  {
    id: 'kanban',
    label: 'Kanban',
    description: '4-column sprint board synced with Table',
    icon: Kanban,
    colorClass: 'text-sky-600 dark:text-sky-400',
  },
  {
    id: 'matrix',
    label: 'Matrix',
    description: 'Impact×Effort, SWOT, Eisenhower & 3×3 grids',
    icon: Grid2x2,
    colorClass: 'text-amber-600 dark:text-amber-400',
  },
  {
    id: 'doc',
    label: 'Doc',
    description: 'Collaborative Markdown doc with checklists',
    icon: FileText,
    colorClass: 'text-indigo-600 dark:text-indigo-400',
  },
  {
    id: 'slides',
    label: 'Slides',
    description: '3 linked 16:9 frames for Presentation Mode',
    icon: Presentation,
    colorClass: 'text-rose-600 dark:text-rose-400',
  },
  {
    id: 'engage',
    label: 'Engage activities',
    description: 'Live Poll, Spinner Wheel & Quick Quiz',
    icon: Sparkles,
    colorClass: 'text-fuchsia-600 dark:text-fuchsia-400',
  },
  {
    id: 'talktrack',
    label: 'Talktrack',
    description: 'Async audio & camera walkthroughs',
    icon: Video,
    colorClass: 'text-cyan-600 dark:text-cyan-400',
  },
  {
    id: 'browser',
    label: 'Web Browser',
    description: 'In-canvas web browsing, photo search & drag-drop',
    icon: Globe,
    colorClass: 'text-sky-600 dark:text-sky-400',
  },
  {
    id: 'video',
    label: 'Video Reference',
    description: 'Putar .mp4/YouTube, loop, tandai momen & ambil frame',
    icon: Film,
    colorClass: 'text-rose-600 dark:text-rose-400',
    badge: 'New',
  },
  {
    id: 'desktop_app',
    label: 'Windows Desktop App',
    description: 'Jalankan aplikasi Windows (Live 60fps + Native Sync)',
    icon: AppWindow,
    colorClass: 'text-violet-600 dark:text-violet-400',
    badge: 'Pro',
  },
];

let insertStaggerCounter = 0;

export const FormatsMenuPopover: React.FC<FormatsMenuPopoverProps> = ({
  isOpen,
  onClose,
  canEdit,
}) => {
  const popoverRef = useRef<HTMLDivElement | null>(null);
  const addObject = useBoardDocumentStore((s) => s.addObject);
  const addObjects = useBoardDocumentStore((s) => s.addObjects);
  const objects = useBoardDocumentStore((s) => s.objects);
  const viewport = useCanvasStore((s) => s.viewport);
  const stageSize = useCanvasStore((s) => s.stageSize);
  const settings = useCanvasStore((s) => s.settings);
  const setActiveTool = useCanvasStore((s) => s.setActiveTool);
  const fitToContent = useCanvasStore((s) => s.fitToContent);
  const user = useAuthStore((s) => s.user);
  const pushToast = useToastStore((s) => s.pushToast);

  useEffect(() => {
    if (!isOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.stopPropagation();
        onClose();
      }
    };
    const onPointerDown = (e: MouseEvent) => {
      const target = e.target as HTMLElement;
      if (
        popoverRef.current &&
        !popoverRef.current.contains(target) &&
        !target.closest('[data-testid="formats-menu-trigger"]')
      ) {
        onClose();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('mousedown', onPointerDown);
    return () => {
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('mousedown', onPointerDown);
    };
  }, [isOpen, onClose]);

  if (!isOpen) return null;

  const insertFormat = (kind: FormatActionId) => {
    if (!canEdit) return;
    // Place new formats in the unobstructed canvas center (clear of LeftToolbar, PropertiesPanel & Minimap)
    const leftInset = 76;
    const rightInset = settings.showPropertiesPanel ? 304 : 24;
    const bottomInset = settings.showMinimap ? 152 : 76;
    const usableCenterX =
      leftInset + Math.max(160, stageSize.width - leftInset - rightInset) / 2;
    const usableCenterY =
      20 + Math.max(140, stageSize.height - 20 - bottomInset) / 2;

    const center = screenToWorld(
      { x: usableCenterX, y: usableCenterY },
      viewport
    );
    const offset = (insertStaggerCounter++ % 5) * 24;
    const cx = Math.round(center.x + offset);
    const cy = Math.round(center.y + offset);

    let created: BoardObject | BoardObject[];
    let label = '';

    switch (kind) {
      case 'prototype': {
        created = createPrototypeObject({ x: cx - 180, y: cy - 280 });
        label = 'Interactive Prototype';
        break;
      }
      case 'diagram': {
        created = createQuickDiagramObjects(cx, cy);
        label = 'Flowchart Diagram';
        break;
      }
      case 'table': {
        created = createTableObject({ x: cx - 350, y: cy - 170 });
        label = 'Project Tracker Table';
        break;
      }
      case 'timeline': {
        created = createTimelineObject({ x: cx - 370, y: cy - 170 });
        label = 'Release Roadmap Timeline';
        break;
      }
      case 'kanban': {
        created = createKanbanObject({ x: cx - 380, y: cy - 205 });
        label = 'Sprint Kanban Board';
        break;
      }
      case 'matrix': {
        created = createMatrixObject({ x: cx - 340, y: cy - 220 });
        label = 'Impact × Effort Matrix';
        break;
      }
      case 'doc': {
        created = createDocObject({ x: cx - 230, y: cy - 210 });
        label = 'Collaborative Doc';
        break;
      }
      case 'slides': {
        const existingFrames = Object.values(objects).filter(
          (o) => o.type === 'frame'
        ).length;
        created = createSlideDeckObjects(cx, cy, existingFrames + 1);
        label = '3-Slide Presentation Deck';
        break;
      }
      case 'engage': {
        created = createEngageActivityObject({ x: cx - 220, y: cy - 215 });
        label = 'Engage Activity (Poll / Spinner / Quiz)';
        break;
      }
      case 'talktrack': {
        created = createTalktrackObject({
          x: cx - 210,
          y: cy - 190,
          authorName: user?.displayName ?? 'Alex Rivera',
        });
        label = 'Talktrack Walkthrough';
        break;
      }
      case 'browser': {
        created = createBrowserObject({ x: cx - 380, y: cy - 280 });
        label = 'Smart Web Browser';
        break;
      }
      case 'video': {
        created = createVideoObject({ x: cx - 260, y: cy - 190 });
        label = 'Video Reference Card';
        break;
      }
      case 'desktop_app': {
        created = createDesktopAppObject({ x: cx - 380, y: cy - 270 });
        label = 'Windows Desktop App';
        break;
      }
      case 'flows': {
        created = createStarterAiFlowObjects(cx, cy);
        label = '3-Step Visual AI Flow';
        break;
      }
      case 'flow_step': {
        created = createFlowNodeObject({ x: cx - 180, y: cy - 140 });
        label = 'Single AI Flow Step';
        break;
      }
    }

    if (Array.isArray(created)) {
      addObjects(created);
      if (kind === 'flows' || kind === 'slides') {
        const bounds = getObjectsBounds(created);
        if (bounds) {
          fitToContent({
            minX: bounds.minX - 40,
            minY: bounds.minY - 40,
            maxX: bounds.maxX + 40,
            maxY: bounds.maxY + 260,
          });
        }
      }
    } else {
      addObject(created);
    }

    setActiveTool('select');
    pushToast({
      title: `Added ${label} to canvas`,
      variant: 'success',
    });
    onClose();
  };

  return (
    <div
      ref={popoverRef}
      role="menu"
      aria-label="Formats and Flows menu"
      data-testid="formats-menu-popover"
      className="pointer-events-auto absolute top-1/2 left-[60px] z-30 max-h-[82vh] w-68 -translate-y-1/2 overflow-y-auto rounded-2xl border border-slate-200/90 bg-white/98 p-2 shadow-2xl shadow-slate-900/15 backdrop-blur-md dark:border-slate-700/80 dark:bg-slate-900/98 dark:shadow-black/50"
    >
      <div className="px-2.5 pt-1 pb-1.5">
        <p className="text-[10px] font-bold tracking-wider text-slate-400 uppercase">
          Formats
        </p>
      </div>

      <div className="space-y-0.5">
        {FORMAT_ITEMS.map((item) => {
          const Icon = item.icon;
          return (
            <button
              key={item.id}
              type="button"
              role="menuitem"
              data-testid={`format-item-${item.id}`}
              disabled={!canEdit}
              onClick={() => insertFormat(item.id)}
              title={item.description}
              className="group flex w-full items-center gap-2.5 rounded-xl px-2.5 py-1.5 text-left transition-colors hover:bg-slate-100/90 disabled:cursor-not-allowed disabled:opacity-40 dark:hover:bg-slate-800/80"
            >
              <Icon className={`h-4 w-4 shrink-0 ${item.colorClass}`} />
              <div className="min-w-0 flex-1">
                <div className="text-xs font-semibold text-slate-800 group-hover:text-slate-950 dark:text-slate-100">
                  {item.label}
                </div>
                <div className="truncate text-[10px] text-slate-400">
                  {item.description}
                </div>
              </div>
            </button>
          );
        })}
      </div>

      <div className="my-2 h-px bg-slate-100 dark:bg-slate-800" />

      {/* Visual AI Flows Section */}
      <div className="space-y-1">
        <button
          type="button"
          role="menuitem"
          data-testid="format-item-flows"
          disabled={!canEdit}
          onClick={() => insertFormat('flows')}
          className="group flex w-full items-center gap-2.5 rounded-xl bg-indigo-50/70 px-2.5 py-2 text-left transition-colors hover:bg-indigo-100/80 disabled:cursor-not-allowed disabled:opacity-40 dark:bg-indigo-500/15 dark:hover:bg-indigo-500/25"
        >
          <Workflow className="h-4 w-4 shrink-0 text-indigo-600 dark:text-indigo-400" />
          <div className="min-w-0 flex-1">
            <div className="flex items-center justify-between gap-1">
              <span className="text-xs font-bold text-indigo-900 dark:text-indigo-200">
                Flows
              </span>
              <span className="rounded-full bg-indigo-600 px-1.5 py-0.5 text-[9px] font-bold text-white">
                New
              </span>
            </div>
            <div className="truncate text-[10px] text-indigo-700/75 dark:text-indigo-300/80">
              3-step AI chain: Doc → Matrix → Table
            </div>
          </div>
        </button>

        <button
          type="button"
          role="menuitem"
          data-testid="format-item-flow-step"
          disabled={!canEdit}
          onClick={() => insertFormat('flow_step')}
          className="flex w-full items-center justify-between rounded-lg px-2.5 py-1 text-[11px] font-medium text-slate-500 hover:bg-slate-100 hover:text-indigo-600 disabled:opacity-40 dark:text-slate-400 dark:hover:bg-slate-800"
        >
          <span>+ Blank AI Flow Step</span>
          <span className="text-[9px] font-semibold uppercase opacity-70">
            Single
          </span>
        </button>
      </div>
    </div>
  );
};
