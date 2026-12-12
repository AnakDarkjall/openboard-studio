import { hasMinBoardRole, type BoardMetadata, type SaveStatus } from '@openboard/shared';
import {
  AlertTriangle,
  ArrowLeft,
  CheckCircle2,
  CloudOff,
  Download,
  Eye,
  Frame,
  History,
  Layers,
  LayoutTemplate,
  Loader2,
  MessageSquare,
  PanelRight,
  Presentation,
  Redo2,
  Search,
  Share2,
  Sparkles,
  Star,
  ThumbsUp,
  Undo2,
  Wifi,
  WifiOff,
} from 'lucide-react';
import React, { useEffect, useState } from 'react';
import { useAuthStore } from '../../store/authStore';
import { useBoardDocumentStore } from '../../store/boardDocumentStore';
import { useCanvasStore } from '../../store/canvasStore';
import { useCollaborationStore } from '../../store/collaborationStore';
import { CURRENT_USER } from '../../store/dashboardStore';
import { useToastStore } from '../../store/toastStore';
import { useWorkshopStore } from '../../store/workshopStore';
import { ProfileModal } from '../auth/ProfileModal';
import { Logo } from '../common/Logo';
import { ThemeToggle } from '../common/ThemeToggle';
import { ExportImportModal } from './ExportImportModal';
import { ShareModal } from './ShareModal';
import { WorkshopTimerWidget } from './WorkshopTimerWidget';

interface TopNavigationProps {
  board: BoardMetadata;
  onBackToDashboard: () => void;
  onRenameBoard: (title: string) => void;
  onToggleFavorite: () => void;
  onRequestSignIn?: () => void;
}

const SAVE_STATUS_CONFIG: Record<
  SaveStatus,
  { label: string; className: string; icon: React.ReactNode }
> = {
  saved: {
    label: 'Saved',
    className:
      'text-emerald-700 bg-emerald-50 border-emerald-200/80 dark:text-emerald-300 dark:bg-emerald-500/10 dark:border-emerald-500/25',
    icon: <CheckCircle2 className="h-3.5 w-3.5" />,
  },
  saving: {
    label: 'Saving...',
    className:
      'text-indigo-700 bg-indigo-50 border-indigo-200/80 dark:text-indigo-300 dark:bg-indigo-500/10 dark:border-indigo-500/25',
    icon: <Loader2 className="h-3.5 w-3.5 animate-spin" />,
  },
  offline: {
    label: 'Offline',
    className:
      'text-amber-700 bg-amber-50 border-amber-200/80 dark:text-amber-300 dark:bg-amber-500/10 dark:border-amber-500/25',
    icon: <CloudOff className="h-3.5 w-3.5" />,
  },
  failed: {
    label: 'Save failed · Retry',
    className:
      'text-rose-700 bg-rose-50 border-rose-200/80 dark:text-rose-300 dark:bg-rose-500/10 dark:border-rose-500/25 cursor-pointer hover:bg-rose-100 dark:hover:bg-rose-500/20',
    icon: <AlertTriangle className="h-3.5 w-3.5" />,
  },
};

export const TopNavigation: React.FC<TopNavigationProps> = ({
  board,
  onBackToDashboard,
  onRenameBoard,
  onToggleFavorite,
  onRequestSignIn,
}) => {
  const user = useAuthStore((s) => s.user);
  const saveStatus = useCanvasStore((s) => s.saveStatus);
  const triggerPersistViewport = useCanvasStore((s) => s.triggerPersistViewport);
  const centerOnWorldPoint = useCanvasStore((s) => s.centerOnWorldPoint);
  const canUndo = useBoardDocumentStore((s) => s.past.length > 0);
  const canRedo = useBoardDocumentStore((s) => s.future.length > 0);
  const undo = useBoardDocumentStore((s) => s.undo);
  const redo = useBoardDocumentStore((s) => s.redo);
  const persistNow = useBoardDocumentStore((s) => s.persistNow);
  const showPropertiesPanel = useCanvasStore((s) => s.settings.showPropertiesPanel);
  const togglePropertiesPanel = useCanvasStore((s) => s.togglePropertiesPanel);

  const effectiveRole = useCollaborationStore((s) => s.effectiveRole);
  const isGuest = useCollaborationStore((s) => s.isGuest);
  const connectionStatus = useCollaborationStore((s) => s.connectionStatus);
  const peers = useCollaborationStore((s) => s.peers);
  const pushToast = useToastStore((s) => s.pushToast);

  const activeDrawer = useWorkshopStore((s) => s.activeDrawer);
  const toggleDrawer = useWorkshopStore((s) => s.toggleDrawer);
  const openSearch = useWorkshopStore((s) => s.openSearch);
  const enterPresentation = useWorkshopStore((s) => s.enterPresentation);
  const comments = useWorkshopStore((s) => s.comments);
  const activeVotingSession = useWorkshopStore((s) => s.activeVotingSession);
  const objects = useBoardDocumentStore((s) => s.objects);

  const openCommentCount = comments.filter(
    (c) => c.parentId === null && c.resolvedAt === null
  ).length;
  const frameCount = Object.values(objects).filter(
    (o) => o.type === 'frame'
  ).length;
  const totalLayerCount = Object.keys(objects).length;

  const canEdit = hasMinBoardRole(effectiveRole, 'EDITOR');

  const [editingTitle, setEditingTitle] = useState(false);
  const [titleDraft, setTitleDraft] = useState(board.title);
  const [shareOpen, setShareOpen] = useState(false);
  const [profileOpen, setProfileOpen] = useState(false);
  const exportDialog = useCanvasStore((s) => s.exportDialog);
  const openExportDialog = useCanvasStore((s) => s.openExportDialog);
  const closeExportDialog = useCanvasStore((s) => s.closeExportDialog);

  useEffect(() => {
    setTitleDraft(board.title);
  }, [board.title]);

  const commitTitle = () => {
    setEditingTitle(false);
    const cleaned = titleDraft.trim();
    if (cleaned && cleaned !== board.title) {
      onRenameBoard(cleaned);
    } else {
      setTitleDraft(board.title);
    }
  };

  const statusMeta = SAVE_STATUS_CONFIG[saveStatus];
  const activeUserDisplay = user
    ? { name: user.displayName, initials: user.initials, color: user.accentColor }
    : isGuest
      ? { name: 'Guest', initials: 'GU', color: '#0ea5e9' }
      : { name: CURRENT_USER.name, initials: CURRENT_USER.initials, color: CURRENT_USER.color };

  return (
    <>
      <header className="z-30 flex h-13 shrink-0 items-center justify-between gap-2 border-b border-slate-200/90 bg-white/95 px-3 backdrop-blur-md dark:border-slate-800 dark:bg-slate-900/95">
        {/* Left: Back + Brand + Board Title + Save & Realtime Status */}
        <div className="flex min-w-0 flex-1 items-center gap-2 overflow-hidden">
          <button
            type="button"
            onClick={onBackToDashboard}
            title={isGuest ? 'Sign in or return to dashboard' : 'Back to dashboard'}
            aria-label="Back to dashboard"
            className="inline-flex h-8 items-center gap-1.5 rounded-lg px-2 text-xs font-medium text-slate-600 transition-colors hover:bg-slate-100 hover:text-slate-900 dark:text-slate-300 dark:hover:bg-slate-800 dark:hover:text-white"
          >
            <ArrowLeft className="h-4 w-4" />
            <Logo compact />
          </button>

          <div className="h-5 w-px bg-slate-200 dark:bg-slate-700" />

          {editingTitle && canEdit ? (
            <input
              type="text"
              value={titleDraft}
              onChange={(e) => setTitleDraft(e.target.value)}
              onBlur={commitTitle}
              onKeyDown={(e) => {
                if (e.key === 'Enter') commitTitle();
                if (e.key === 'Escape') {
                  setTitleDraft(board.title);
                  setEditingTitle(false);
                }
              }}
              autoFocus
              aria-label="Board title"
              className="w-44 rounded-lg border border-indigo-500 bg-white px-2 py-1 text-xs font-semibold text-slate-900 outline-none sm:w-60 dark:bg-slate-800 dark:text-slate-100"
            />
          ) : (
            <button
              type="button"
              onClick={() => canEdit && setEditingTitle(true)}
              title={canEdit ? 'Click to rename board' : board.title}
              className="max-w-40 truncate rounded-lg px-2 py-1 text-left text-xs font-semibold text-slate-900 transition-colors hover:bg-slate-100 sm:max-w-64 dark:text-slate-100 dark:hover:bg-slate-800"
            >
              {board.title}
            </button>
          )}

          {!isGuest && (
            <button
              type="button"
              onClick={onToggleFavorite}
              title={board.isFavorite ? 'Remove from favorites' : 'Star board'}
              aria-label={board.isFavorite ? 'Remove from favorites' : 'Star board'}
              className={`inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-lg transition-colors ${
                board.isFavorite
                  ? 'text-amber-500 hover:bg-amber-50 dark:hover:bg-amber-500/15'
                  : 'text-slate-400 hover:bg-slate-100 hover:text-slate-700 dark:hover:bg-slate-800'
              }`}
            >
              <Star className={`h-3.5 w-3.5 ${board.isFavorite ? 'fill-amber-400' : ''}`} />
            </button>
          )}

          {!canEdit && (
            <span className="inline-flex items-center gap-1 rounded-full border border-amber-200 bg-amber-50 px-2.5 py-0.5 text-[11px] font-semibold text-amber-700 dark:border-amber-500/30 dark:bg-amber-500/10 dark:text-amber-300">
              <Eye className="h-3 w-3" />
              {effectiveRole === 'COMMENTER' ? 'Comment only' : 'View only'}
            </span>
          )}

          <button
            type="button"
            disabled={saveStatus !== 'failed'}
            onClick={() => {
              if (saveStatus === 'failed') {
                triggerPersistViewport();
                void persistNow();
              }
            }}
            className={`hidden shrink-0 items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-[11px] font-medium whitespace-nowrap transition-colors lg:inline-flex ${statusMeta.className}`}
          >
            {statusMeta.icon}
            <span>{statusMeta.label}</span>
          </button>

          {/* Live Yjs Presence Status Badge */}
          {connectionStatus !== 'disconnected' && (
            <span
              data-testid="realtime-status-badge"
              className={`hidden shrink-0 items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-[11px] font-medium whitespace-nowrap xl:inline-flex ${
                connectionStatus === 'connected'
                  ? 'border-indigo-200/80 bg-indigo-50 text-indigo-700 dark:border-indigo-500/30 dark:bg-indigo-500/10 dark:text-indigo-300'
                  : connectionStatus === 'reconnecting' || connectionStatus === 'connecting'
                    ? 'border-amber-200 bg-amber-50 text-amber-700 dark:border-amber-500/30 dark:bg-amber-500/10 dark:text-amber-300'
                    : 'border-rose-200 bg-rose-50 text-rose-700 dark:border-rose-500/30 dark:bg-rose-500/10 dark:text-rose-300'
              }`}
            >
              {connectionStatus === 'connected' ? (
                <>
                  <Wifi className="h-3 w-3" />
                  <span>Live · {peers.length + 1} online</span>
                </>
              ) : connectionStatus === 'unauthorized' ? (
                <>
                  <WifiOff className="h-3 w-3" />
                  <span>Sync unauthorized</span>
                </>
              ) : (
                <>
                  <Loader2 className="h-3 w-3 animate-spin" />
                  <span>
                    {connectionStatus === 'reconnecting'
                      ? 'Reconnecting...'
                      : 'Connecting...'}
                  </span>
                </>
              )}
            </span>
          )}
        </div>

        {/* Right: Workshop Suite + Undo/Redo + Live Collaborator Avatars + Export + Share + Theme + Properties + Profile */}
        <div className="flex shrink-0 items-center gap-1.5">
          {/* Phase 5 Workshop Controls */}
          <div className="flex items-center gap-0.5 rounded-xl border border-slate-200/80 bg-slate-50/70 p-0.5 dark:border-slate-700/80 dark:bg-slate-800/70">
            <button
              type="button"
              onClick={openSearch}
              title="Search in board (Ctrl+F)"
              aria-label="Search in board"
              className="inline-flex h-7 w-7 items-center justify-center rounded-lg text-slate-600 transition-colors hover:bg-white hover:text-slate-900 dark:text-slate-300 dark:hover:bg-slate-700 dark:hover:text-white"
            >
              <Search className="h-3.5 w-3.5" />
            </button>
            <button
              type="button"
              data-testid="toggle-layers-drawer-btn"
              onClick={() => toggleDrawer('layers')}
              title={`Layers (${totalLayerCount}) · Alt+L`}
              aria-label="Layers panel"
              aria-pressed={activeDrawer === 'layers'}
              className={`relative inline-flex h-7 w-7 items-center justify-center rounded-lg transition-colors ${
                activeDrawer === 'layers'
                  ? 'bg-indigo-600 text-white shadow-xs'
                  : 'text-slate-600 hover:bg-white hover:text-slate-900 dark:text-slate-300 dark:hover:bg-slate-700'
              }`}
            >
              <Layers className="h-3.5 w-3.5" />
              {totalLayerCount > 0 && activeDrawer !== 'layers' && (
                <span className="font-mono-num absolute -top-0.5 -right-0.5 flex h-3.5 min-w-3.5 items-center justify-center rounded-full bg-indigo-600 px-0.5 text-[8px] font-bold text-white">
                  {totalLayerCount > 99 ? '99+' : totalLayerCount}
                </span>
              )}
            </button>
            <button
              type="button"
              onClick={() => toggleDrawer('frames')}
              title={`Frames (${frameCount})`}
              aria-label="Frames navigator"
              aria-pressed={activeDrawer === 'frames'}
              className={`relative inline-flex h-7 w-7 items-center justify-center rounded-lg transition-colors ${
                activeDrawer === 'frames'
                  ? 'bg-indigo-600 text-white shadow-xs'
                  : 'text-slate-600 hover:bg-white hover:text-slate-900 dark:text-slate-300 dark:hover:bg-slate-700'
              }`}
            >
              <Frame className="h-3.5 w-3.5" />
              {frameCount > 0 && activeDrawer !== 'frames' && (
                <span className="font-mono-num absolute -top-0.5 -right-0.5 flex h-3.5 min-w-3.5 items-center justify-center rounded-full bg-slate-700 px-0.5 text-[8px] font-bold text-white dark:bg-slate-200 dark:text-slate-900">
                  {frameCount}
                </span>
              )}
            </button>
            <button
              type="button"
              onClick={() => toggleDrawer('comments')}
              title={`Comments (${openCommentCount} open)`}
              aria-label="Comments drawer"
              aria-pressed={activeDrawer === 'comments'}
              className={`relative inline-flex h-7 w-7 items-center justify-center rounded-lg transition-colors ${
                activeDrawer === 'comments'
                  ? 'bg-indigo-600 text-white shadow-xs'
                  : 'text-slate-600 hover:bg-white hover:text-slate-900 dark:text-slate-300 dark:hover:bg-slate-700'
              }`}
            >
              <MessageSquare className="h-3.5 w-3.5" />
              {openCommentCount > 0 && activeDrawer !== 'comments' && (
                <span className="font-mono-num absolute -top-0.5 -right-0.5 flex h-3.5 min-w-3.5 items-center justify-center rounded-full bg-indigo-600 px-0.5 text-[8px] font-bold text-white">
                  {openCommentCount}
                </span>
              )}
            </button>
            <button
              type="button"
              onClick={() => toggleDrawer('voting')}
              title={
                activeVotingSession
                  ? `Active voting: ${activeVotingSession.title}`
                  : 'Voting sessions'
              }
              aria-label="Voting drawer"
              aria-pressed={activeDrawer === 'voting'}
              className={`relative inline-flex h-7 w-7 items-center justify-center rounded-lg transition-colors ${
                activeDrawer === 'voting'
                  ? 'bg-indigo-600 text-white shadow-xs'
                  : activeVotingSession
                    ? 'bg-emerald-500/15 text-emerald-600 dark:text-emerald-400'
                    : 'text-slate-600 hover:bg-white hover:text-slate-900 dark:text-slate-300 dark:hover:bg-slate-700'
              }`}
            >
              <ThumbsUp className="h-3.5 w-3.5" />
              {activeVotingSession && activeDrawer !== 'voting' && (
                <span className="absolute top-0.5 right-0.5 h-1.5 w-1.5 rounded-full bg-emerald-500" />
              )}
            </button>
            <button
              type="button"
              onClick={() => toggleDrawer('history')}
              title="Version history & checkpoints"
              aria-label="Version history"
              aria-pressed={activeDrawer === 'history'}
              className={`inline-flex h-7 w-7 items-center justify-center rounded-lg transition-colors ${
                activeDrawer === 'history'
                  ? 'bg-indigo-600 text-white shadow-xs'
                  : 'text-slate-600 hover:bg-white hover:text-slate-900 dark:text-slate-300 dark:hover:bg-slate-700'
              }`}
            >
              <History className="h-3.5 w-3.5" />
            </button>
            {canEdit && (
              <button
                type="button"
                onClick={() => toggleDrawer('templates')}
                title="Insert template into board"
                aria-label="Templates library"
                aria-pressed={activeDrawer === 'templates'}
                className={`hidden h-7 w-7 items-center justify-center rounded-lg transition-colors lg:inline-flex ${
                  activeDrawer === 'templates'
                    ? 'bg-indigo-600 text-white shadow-xs'
                    : 'text-slate-600 hover:bg-white hover:text-slate-900 dark:text-slate-300 dark:hover:bg-slate-700'
                }`}
              >
                <LayoutTemplate className="h-3.5 w-3.5" />
              </button>
            )}
            {canEdit && (
              <button
                type="button"
                onClick={() => toggleDrawer('ai')}
                title="Optional AI Studio (Mind maps, flowcharts, clustering)"
                aria-label="AI Studio"
                aria-pressed={activeDrawer === 'ai'}
                className={`inline-flex h-7 items-center gap-1 rounded-lg px-2 text-[11px] font-semibold transition-colors ${
                  activeDrawer === 'ai'
                    ? 'bg-indigo-600 text-white shadow-xs'
                    : 'text-indigo-600 hover:bg-indigo-50 dark:text-indigo-400 dark:hover:bg-indigo-500/15'
                }`}
              >
                <Sparkles className="h-3.5 w-3.5" />
                <span className="hidden xl:inline">AI</span>
              </button>
            )}
          </div>

          <WorkshopTimerWidget />

          <button
            type="button"
            onClick={() => {
              if (frameCount === 0) {
                toggleDrawer('frames');
                pushToast({
                  title: 'Add at least one Frame (F) to present slides',
                  variant: 'info',
                });
              } else {
                enterPresentation(0);
              }
            }}
            title="Present board frames"
            aria-label="Present board"
            className="inline-flex h-8 items-center gap-1 rounded-lg border border-slate-200 bg-white px-2 text-xs font-semibold text-slate-700 transition-colors hover:border-indigo-300 hover:bg-indigo-50 hover:text-indigo-700 dark:border-slate-700/80 dark:bg-slate-800/80 dark:text-slate-200 dark:hover:bg-slate-700"
          >
            <Presentation className="h-3.5 w-3.5" />
            <span className="hidden xl:inline">Present</span>
          </button>

          {canEdit && (
            <div className="flex items-center rounded-lg border border-slate-200 bg-slate-50/70 p-0.5 dark:border-slate-700/80 dark:bg-slate-800/70">
              <button
                type="button"
                onClick={undo}
                disabled={!canUndo}
                title="Undo (Ctrl+Z)"
                aria-label="Undo"
                className="inline-flex h-7 w-7 items-center justify-center rounded-md text-slate-600 transition-colors hover:bg-white hover:text-slate-900 disabled:cursor-not-allowed disabled:opacity-35 dark:text-slate-300 dark:hover:bg-slate-700 dark:hover:text-white"
              >
                <Undo2 className="h-3.5 w-3.5" />
              </button>
              <button
                type="button"
                onClick={redo}
                disabled={!canRedo}
                title="Redo (Ctrl+Shift+Z)"
                aria-label="Redo"
                className="inline-flex h-7 w-7 items-center justify-center rounded-md text-slate-600 transition-colors hover:bg-white hover:text-slate-900 disabled:cursor-not-allowed disabled:opacity-35 dark:text-slate-300 dark:hover:bg-slate-700 dark:hover:text-white"
              >
                <Redo2 className="h-3.5 w-3.5" />
              </button>
            </div>
          )}

          <div className="hidden h-5 w-px bg-slate-200 sm:block dark:bg-slate-700" />

          {/* Live Online Collaborator Avatars (click peer to jump to their cursor!) */}
          <div className="hidden items-center -space-x-1.5 sm:flex">
            <div
              title={`${activeUserDisplay.name} (${effectiveRole}) · You`}
              className="relative inline-flex h-7 w-7 items-center justify-center rounded-full text-[10px] font-semibold text-white ring-2 ring-white dark:ring-slate-900"
              style={{ backgroundColor: activeUserDisplay.color }}
            >
              {activeUserDisplay.initials}
              <span className="absolute right-0 bottom-0 h-2 w-2 rounded-full bg-emerald-400 ring-1 ring-white dark:ring-slate-900" />
            </div>

            {peers.slice(0, 5).map((peer) => (
              <button
                key={peer.clientId}
                type="button"
                onClick={() => {
                  if (peer.cursor) {
                    centerOnWorldPoint(peer.cursor);
                    pushToast({
                      title: `Jumped to ${peer.name}'s view`,
                      variant: 'info',
                    });
                  }
                }}
                title={`${peer.name} (${peer.role})${peer.cursor ? ' — Click to follow cursor' : ''}`}
                className="relative inline-flex h-7 w-7 items-center justify-center rounded-full text-[10px] font-semibold text-white ring-2 ring-white transition-transform hover:z-10 hover:scale-110 dark:ring-slate-900"
                style={{ backgroundColor: peer.color }}
              >
                {peer.initials}
                <span className="absolute right-0 bottom-0 h-2 w-2 rounded-full bg-emerald-400 ring-1 ring-white dark:ring-slate-900" />
              </button>
            ))}

            {peers.length > 5 && (
              <span className="inline-flex h-7 w-7 items-center justify-center rounded-full bg-slate-200 text-[10px] font-bold text-slate-700 ring-2 ring-white dark:bg-slate-700 dark:text-slate-200 dark:ring-slate-900">
                +{peers.length - 5}
              </span>
            )}
          </div>

          {/* Export / Import Button */}
          <button
            type="button"
            data-testid="top-export-btn"
            onClick={() => openExportDialog()}
            title="Export Studio Pro (Selection, Layer, Frame, PNG/JPG/WebP/SVG/PDF/Markdown) & Import JSON"
            aria-label="Export or import board"
            className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-2.5 text-xs font-medium text-slate-700 transition-colors hover:bg-slate-100 hover:text-slate-900 dark:border-slate-700/80 dark:bg-slate-800/80 dark:text-slate-200 dark:hover:bg-slate-700"
          >
            <Download className="h-3.5 w-3.5" />
            <span className="hidden md:inline">Export</span>
          </button>

          {/* Share Button */}
          <button
            type="button"
            onClick={() => setShareOpen(true)}
            className="inline-flex h-8 items-center gap-1.5 rounded-lg bg-indigo-600 px-3 text-xs font-semibold text-white shadow-xs shadow-indigo-500/20 transition-colors hover:bg-indigo-700"
          >
            <Share2 className="h-3.5 w-3.5" />
            <span className="hidden sm:inline">Share</span>
          </button>

          <ThemeToggle />

          <button
            type="button"
            onClick={togglePropertiesPanel}
            title="Toggle properties panel (P)"
            aria-label="Toggle properties panel"
            aria-pressed={showPropertiesPanel}
            className={`inline-flex h-8 w-8 items-center justify-center rounded-lg border transition-colors ${
              showPropertiesPanel
                ? 'border-indigo-200 bg-indigo-50 text-indigo-600 dark:border-indigo-500/40 dark:bg-indigo-500/15 dark:text-indigo-300'
                : 'border-slate-200 bg-white text-slate-600 hover:bg-slate-100 dark:border-slate-700/80 dark:bg-slate-800/80 dark:text-slate-300 dark:hover:bg-slate-700'
            }`}
          >
            <PanelRight className="h-4 w-4" />
          </button>

          {user ? (
            <button
              type="button"
              onClick={() => setProfileOpen(true)}
              title={`${user.displayName} — Account profile`}
              aria-label="Account profile"
              className="hidden h-8 w-8 items-center justify-center rounded-full text-[11px] font-semibold text-white transition-transform hover:scale-105 sm:inline-flex"
              style={{ backgroundColor: user.accentColor }}
            >
              {user.initials}
            </button>
          ) : isGuest && onRequestSignIn ? (
            <button
              type="button"
              onClick={onRequestSignIn}
              className="rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
            >
              Sign in
            </button>
          ) : (
            <div
              title={`${CURRENT_USER.name} (Owner)`}
              className="hidden h-8 w-8 items-center justify-center rounded-full bg-slate-900 text-[11px] font-semibold text-white sm:inline-flex dark:bg-slate-700"
            >
              {CURRENT_USER.initials}
            </div>
          )}
        </div>
      </header>

      <ExportImportModal
        isOpen={exportDialog.isOpen}
        board={board}
        initialScope={exportDialog.scope}
        initialLayerIds={exportDialog.layerIds}
        initialFrameId={exportDialog.frameId}
        onClose={closeExportDialog}
      />

      <ShareModal
        isOpen={shareOpen}
        board={board}
        onClose={() => setShareOpen(false)}
      />

      <ProfileModal isOpen={profileOpen} onClose={() => setProfileOpen(false)} />
    </>
  );
};
