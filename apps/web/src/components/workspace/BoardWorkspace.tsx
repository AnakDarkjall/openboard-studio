import {
  getObjectsBounds,
  hasMinBoardRole,
  screenToWorld,
  type BoardMetadata,
  type Point,
} from '@openboard/shared';
import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  broadcastLocalSelection,
  connectYjsSession,
} from '../../realtime/yjsCollaboration';
import { useAuthStore } from '../../store/authStore';
import { useBoardDocumentStore } from '../../store/boardDocumentStore';
import { STARTER_WORLD_BOUNDS, useCanvasStore } from '../../store/canvasStore';
import { useCollaborationStore } from '../../store/collaborationStore';
import { useDashboardStore } from '../../store/dashboardStore';
import { useToastStore } from '../../store/toastStore';
import { useWorkshopStore } from '../../store/workshopStore';
import { copySelectionAsPng } from '../../utils/canvasTransfer';
import { readImageFileAsObject } from '../../utils/imageUpload';
import { BackgroundStudioModal } from './BackgroundStudioModal';
import { BoardSearchBar } from './BoardSearchBar';
import { CommentPinsOverlay } from './canvas/CommentPinsOverlay';
import { VotingBadgesOverlay } from './canvas/VotingBadgesOverlay';
import { CanvasContextMenu } from './CanvasContextMenu';
import { CustomConnectorModal } from './CustomConnectorModal';
import { InfiniteCanvas } from './InfiniteCanvas';
import { LeftToolbar } from './LeftToolbar';
import { Minimap } from './Minimap';
import { PresentationOverlay } from './PresentationOverlay';
import { PropertiesPanel } from './PropertiesPanel';
import { ShortcutsHelpModal } from './ShortcutsHelpModal';
import { ToolOptionsBar } from './ToolOptionsBar';
import { TopNavigation } from './TopNavigation';
import { WorkshopDrawer } from './WorkshopDrawer';
import { ZoomControls } from './ZoomControls';

interface BoardWorkspaceProps {
  board: BoardMetadata;
  shareToken?: string | null;
  onExitBoard?: () => void;
  onRequestSignIn?: () => void;
}

export const BoardWorkspace: React.FC<BoardWorkspaceProps> = ({
  board,
  shareToken = null,
  onExitBoard,
  onRequestSignIn,
}) => {
  const closeBoard = useDashboardStore((s) => s.closeBoard);
  const renameBoard = useDashboardStore((s) => s.renameBoard);
  const toggleFavorite = useDashboardStore((s) => s.toggleFavorite);
  const backendStatus = useDashboardStore((s) => s.backendStatus);

  const user = useAuthStore((s) => s.user);
  const effectiveRole = useCollaborationStore((s) => s.effectiveRole);
  const isGuest = useCollaborationStore((s) => s.isGuest);
  const canEdit = hasMinBoardRole(effectiveRole, 'EDITOR');
  const canComment = hasMinBoardRole(effectiveRole, 'COMMENTER');

  const viewport = useCanvasStore((s) => s.viewport);
  const activeTool = useCanvasStore((s) => s.activeTool);
  const isPresenting = useWorkshopStore((s) => s.isPresenting);
  const openDraftComment = useWorkshopStore((s) => s.openDraftComment);
  const openSearch = useWorkshopStore((s) => s.openSearch);
  const selectedIds = useBoardDocumentStore((s) => s.selectedIds);
  const objects = useBoardDocumentStore((s) => s.objects);
  const selectedConnector =
    selectedIds.length === 1 && objects[selectedIds[0]!]?.type === 'connector'
      ? (objects[selectedIds[0]!] as import('@openboard/shared').ConnectorObject)
      : null;
  const setActiveTool = useCanvasStore((s) => s.setActiveTool);
  const setSpacePressed = useCanvasStore((s) => s.setSpacePressed);
  const setSaveStatus = useCanvasStore((s) => s.setSaveStatus);
  const zoomStep = useCanvasStore((s) => s.zoomStep);
  const resetZoom = useCanvasStore((s) => s.resetZoom);
  const fitToContent = useCanvasStore((s) => s.fitToContent);
  const cycleGridStyle = useCanvasStore((s) => s.cycleGridStyle);
  const toggleSnapToGrid = useCanvasStore((s) => s.toggleSnapToGrid);
  const toggleMinimap = useCanvasStore((s) => s.toggleMinimap);
  const togglePropertiesPanel = useCanvasStore((s) => s.togglePropertiesPanel);
  const closeContextMenu = useCanvasStore((s) => s.closeContextMenu);

  const pushToast = useToastStore((s) => s.pushToast);

  const [shortcutsOpen, setShortcutsOpen] = useState(false);
  const [bgStudioOpen, setBgStudioOpen] = useState(false);
  const [connectorStudioOpen, setConnectorStudioOpen] = useState(false);
  const saveStatus = useCanvasStore((s) => s.saveStatus);
  const currentSlideIndex = useWorkshopStore((s) => s.currentSlideIndex);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const pendingImagePointRef = useRef<Point | null>(null);

  // Auto-collapse properties drawer on compact viewports so canvas stays spacious
  useEffect(() => {
    if (
      typeof window !== 'undefined' &&
      window.innerWidth > 0 &&
      window.innerWidth < 960 &&
      useCanvasStore.getState().settings.showPropertiesPanel
    ) {
      useCanvasStore.getState().updateSettings({ showPropertiesPanel: false });
    }
  }, [board.id]);

  // Reset & hydrate Phase 5 workshop data (comments, voting, version history) for active board
  useEffect(() => {
    useWorkshopStore.getState().resetForBoard(board.id);
  }, [board.id, backendStatus]);

  // Establish live Yjs WebSocket collaboration session when backend is connected
  useEffect(() => {
    if (backendStatus !== 'connected') {
      return;
    }
    const disconnect = connectYjsSession({
      boardId: board.id,
      shareToken,
      role: effectiveRole,
      isGuest,
      user,
      onRemoteObjectsChange: (remoteObjects) => {
        useBoardDocumentStore.getState().applyRemoteObjects(remoteObjects);
      },
      onRemoteTimerChange: (remoteTimer) => {
        useWorkshopStore.getState().applyRemoteTimer(remoteTimer);
      },
      onRemoteWorkshopRefresh: (kind) => {
        if (kind === 'comments') {
          void useWorkshopStore.getState().loadComments(board.id);
        } else if (kind === 'voting') {
          void useWorkshopStore.getState().loadVoting(board.id);
        }
      },
    });
    return () => {
      disconnect();
    };
  }, [backendStatus, board.id, shareToken, effectiveRole, isGuest, user]);

  // Broadcast active selection & tool to collaborators via Yjs Awareness
  useEffect(() => {
    broadcastLocalSelection(selectedIds, activeTool);
  }, [selectedIds, activeTool]);

  // Ensure read-only viewers stay on permitted tools
  useEffect(() => {
    if (
      !canEdit &&
      activeTool !== 'select' &&
      activeTool !== 'hand' &&
      !(activeTool === 'comment' && canComment)
    ) {
      setActiveTool('hand');
    }
  }, [canEdit, canComment, activeTool, setActiveTool]);

  const handleRequestImageUpload = useCallback(
    (atWorldPoint?: Point) => {
      if (!canEdit) return;
      pendingImagePointRef.current = atWorldPoint ?? null;
      fileInputRef.current?.click();
    },
    [canEdit]
  );

  const handleImageFileSelected = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = Array.from(e.target.files ?? []);
    e.target.value = '';
    if (files.length === 0 || !canEdit) return;

    const vp = useCanvasStore.getState().viewport;
    const sz = useCanvasStore.getState().stageSize;
    const basePoint =
      pendingImagePointRef.current ??
      screenToWorld({ x: sz.width / 2, y: sz.height / 2 }, vp);
    pendingImagePointRef.current = null;

    let added = 0;
    for (let i = 0; i < files.length; i += 1) {
      const file = files[i]!;
      try {
        const imgObj = await readImageFileAsObject(
          file,
          {
            x: basePoint.x + i * 28,
            y: basePoint.y + i * 28,
          },
          board.id
        );
        useBoardDocumentStore.getState().addObject(imgObj);
        added += 1;
      } catch {
        pushToast({
          title: `Failed to upload "${file.name}"`,
          variant: 'error',
        });
      }
    }
    if (added > 0) {
      setActiveTool('select');
      pushToast({
        title: `Added ${added} image${added > 1 ? 's' : ''} to board`,
        variant: 'success',
      });
    }
  };

  // Track browser online/offline transitions and flush pending autosaves safely
  useEffect(() => {
    const onOffline = () => setSaveStatus('offline');
    const onOnline = () => {
      if (canEdit) {
        void useBoardDocumentStore.getState().persistNow();
      }
      pushToast({ title: 'Connection restored — syncing board', variant: 'success' });
    };
    const onBeforeUnload = () => {
      if (canEdit && useBoardDocumentStore.getState().hasUnsavedChanges) {
        void useBoardDocumentStore.getState().persistNow({ keepalive: true });
      }
    };
    window.addEventListener('offline', onOffline);
    window.addEventListener('online', onOnline);
    window.addEventListener('beforeunload', onBeforeUnload);
    return () => {
      window.removeEventListener('offline', onOffline);
      window.removeEventListener('online', onOnline);
      window.removeEventListener('beforeunload', onBeforeUnload);
      if (canEdit && useBoardDocumentStore.getState().hasUnsavedChanges) {
        void useBoardDocumentStore.getState().persistNow({ keepalive: true });
      }
    };
  }, [canEdit, pushToast, setSaveStatus]);

  // Global canvas & whiteboard object keyboard shortcuts
  useEffect(() => {
    const isTypingTarget = (target: EventTarget | null): boolean => {
      if (!(target instanceof HTMLElement)) return false;
      const tag = target.tagName;
      return (
        tag === 'INPUT' ||
        tag === 'TEXTAREA' ||
        tag === 'SELECT' ||
        target.isContentEditable
      );
    };

    const handleKeyDown = (e: KeyboardEvent) => {
      if (isTypingTarget(e.target)) {
        return;
      }

      const doc = useBoardDocumentStore.getState();

      if (e.code === 'Space' && !e.repeat) {
        e.preventDefault();
        setSpacePressed(true);
        return;
      }

      if (e.key === 'Escape') {
        closeContextMenu();
        if (doc.croppingObjectId) {
          doc.setCroppingObjectId(null);
        } else if (doc.editingObjectId) {
          doc.setEditingObjectId(null);
        } else if (doc.selectedIds.length > 0) {
          doc.clearSelection();
        }
        setActiveTool('select');
        return;
      }

      const mod = e.ctrlKey || e.metaKey;
      const key = e.key.toLowerCase();

      // In-Board Search shortcut (Ctrl+F / Cmd+F)
      if (mod && key === 'f') {
        e.preventDefault();
        openSearch();
        return;
      }

      // Toggle Figma-style Layers Panel (Alt+L)
      if (e.altKey && !mod && key === 'l') {
        e.preventDefault();
        useWorkshopStore.getState().toggleDrawer('layers');
        return;
      }

      // While Crop Studio is open, delegate keyboard navigation/editing to ImageCropOverlay
      if (doc.croppingObjectId) {
        return;
      }

      // Editing shortcuts strictly gated on canEdit (mirroring backend RBAC)
      if (canEdit) {
        if (mod && key === 'z') {
          e.preventDefault();
          if (e.shiftKey) doc.redo();
          else doc.undo();
          return;
        }
        if (mod && key === 'y') {
          e.preventDefault();
          doc.redo();
          return;
        }
        if (mod && key === 'c' && doc.selectedIds.length > 0) {
          e.preventDefault();
          if (e.shiftKey) {
            void copySelectionAsPng(doc.objects, doc.selectedIds)
              .then(({ pixelWidth, pixelHeight }) => {
                pushToast({
                  title: `Copied PNG to clipboard (${pixelWidth}×${pixelHeight} px)`,
                  variant: 'success',
                });
              })
              .catch(() => {
                pushToast({
                  title: 'Gagal menyalin PNG ke clipboard',
                  variant: 'error',
                });
              });
            return;
          }
          doc.copySelection();
          pushToast({
            title: `Copied ${doc.selectedIds.length} object${doc.selectedIds.length > 1 ? 's' : ''}`,
            variant: 'info',
          });
          return;
        }
        if (mod && key === 'x' && doc.selectedIds.length > 0) {
          e.preventDefault();
          doc.cutSelection();
          return;
        }
        if (mod && key === 'v' && doc.clipboard.length > 0) {
          e.preventDefault();
          doc.pasteClipboard();
          return;
        }
        if (mod && key === 'd' && doc.selectedIds.length > 0) {
          e.preventDefault();
          doc.duplicateSelection();
          return;
        }
        if (mod && key === 'a') {
          e.preventDefault();
          doc.selectAll();
          return;
        }
        if (mod && key === 'g') {
          e.preventDefault();
          if (e.shiftKey) doc.ungroupSelection();
          else doc.groupSelection();
          return;
        }
        if ((e.key === 'Delete' || e.key === 'Backspace') && doc.selectedIds.length > 0) {
          e.preventDefault();
          doc.deleteObjects(doc.selectedIds);
          return;
        }
        if (
          !mod &&
          doc.selectedIds.length > 0 &&
          (e.key === 'ArrowUp' ||
            e.key === 'ArrowDown' ||
            e.key === 'ArrowLeft' ||
            e.key === 'ArrowRight')
        ) {
          e.preventDefault();
          const step = e.shiftKey ? 16 : 2;
          const dx = e.key === 'ArrowLeft' ? -step : e.key === 'ArrowRight' ? step : 0;
          const dy = e.key === 'ArrowUp' ? -step : e.key === 'ArrowDown' ? step : 0;
          doc.moveObjectsBy(doc.selectedIds, dx, dy, { recordHistory: true });
          return;
        }
      }

      // View & Navigation shortcuts (available to all roles including Viewer)
      if (mod && (e.key === '=' || e.key === '+')) {
        e.preventDefault();
        zoomStep('in');
        return;
      }
      if (mod && e.key === '-') {
        e.preventDefault();
        zoomStep('out');
        return;
      }
      if (mod && e.key === '0') {
        e.preventDefault();
        resetZoom();
        return;
      }
      if (!mod && e.shiftKey && e.key === '!') {
        e.preventDefault();
        const bounds =
          getObjectsBounds(Object.values(doc.objects), doc.objects) ??
          STARTER_WORLD_BOUNDS;
        fitToContent(bounds);
        return;
      }
      if (!mod && e.shiftKey && key === 'g') {
        e.preventDefault();
        toggleSnapToGrid();
        return;
      }

      if (mod || e.altKey) {
        return;
      }

      if (canEdit && e.key === ']' && doc.selectedIds.length > 0) {
        doc.reorderLayer(doc.selectedIds, 'forward');
        return;
      }
      if (canEdit && e.key === '[' && doc.selectedIds.length > 0) {
        doc.reorderLayer(doc.selectedIds, 'backward');
        return;
      }

      switch (key) {
        case 'v':
          setActiveTool('select');
          break;
        case 'h':
          setActiveTool('hand');
          break;
        case 'n':
          if (canEdit) setActiveTool('sticky');
          break;
        case 't':
          if (canEdit) setActiveTool('text');
          break;
        case 's':
          if (canEdit) setActiveTool('shape');
          break;
        case 'l':
          if (canEdit) setActiveTool('connector');
          break;
        case 'd':
          if (canEdit) setActiveTool('freehand');
          break;
        case 'i':
          if (canEdit) setActiveTool('image');
          break;
        case 'f':
          if (canEdit) setActiveTool('frame');
          break;
        case 'c':
          if (canComment) setActiveTool('comment');
          break;
        case 'g':
          cycleGridStyle();
          break;
        case 'm':
          toggleMinimap();
          break;
        case 'p':
          togglePropertiesPanel();
          break;
        case '?':
          e.preventDefault();
          setShortcutsOpen((prev) => !prev);
          break;
        default:
          break;
      }
    };

    const handleKeyUp = (e: KeyboardEvent) => {
      if (e.code === 'Space') setSpacePressed(false);
    };
    const handleBlur = () => setSpacePressed(false);

    window.addEventListener('keydown', handleKeyDown);
    window.addEventListener('keyup', handleKeyUp);
    window.addEventListener('blur', handleBlur);
    return () => {
      window.removeEventListener('keydown', handleKeyDown);
      window.removeEventListener('keyup', handleKeyUp);
      window.removeEventListener('blur', handleBlur);
    };
  }, [
    canComment,
    canEdit,
    closeContextMenu,
    cycleGridStyle,
    fitToContent,
    openSearch,
    pushToast,
    resetZoom,
    setActiveTool,
    setSpacePressed,
    toggleMinimap,
    togglePropertiesPanel,
    toggleSnapToGrid,
    zoomStep,
  ]);

  const srAnnouncement = isPresenting
    ? `Presentation mode, slide ${currentSlideIndex + 1}`
    : `Active tool: ${activeTool}. ${selectedIds.length > 0 ? `${selectedIds.length} object${selectedIds.length > 1 ? 's' : ''} selected.` : ''} Board status: ${saveStatus}.`;

  return (
    <div className="flex h-screen w-full flex-col overflow-hidden bg-slate-50 text-slate-900 dark:bg-slate-950 dark:text-slate-100">
      <a
        href="#openboard-canvas-region"
        className="sr-only focus:not-sr-only focus:fixed focus:top-2 focus:left-2 focus:z-50 focus:rounded-lg focus:bg-indigo-600 focus:px-3 focus:py-1.5 focus:text-xs focus:font-semibold focus:text-white"
      >
        Skip to whiteboard canvas
      </a>
      <div
        role="status"
        aria-live="polite"
        aria-atomic="true"
        data-testid="sr-announcer"
        className="sr-only"
      >
        {srAnnouncement}
      </div>

      {!isPresenting && (
        <TopNavigation
          board={board}
          onBackToDashboard={onExitBoard ?? closeBoard}
          onRequestSignIn={onRequestSignIn}
          onRenameBoard={(title) => {
            const ok = renameBoard(board.id, title);
            setSaveStatus(ok ? 'saved' : 'failed');
            pushToast({
              title: ok ? `Board renamed to "${title}"` : 'Could not save title',
              variant: ok ? 'success' : 'error',
            });
          }}
          onToggleFavorite={() => toggleFavorite(board.id)}
        />
      )}

      <main
        id="openboard-canvas-region"
        aria-label="Infinite whiteboard workspace"
        className="relative min-h-0 flex-1 overflow-hidden"
      >
        <InfiniteCanvas
          board={board}
          onRequestImageUpload={handleRequestImageUpload}
          onRequestCommentAt={(worldPt, targetObjectId) => {
            openDraftComment({
              worldX: worldPt.x,
              worldY: worldPt.y,
              targetObjectId,
            });
          }}
          overlays={
            !isPresenting ? (
              <>
                <VotingBadgesOverlay viewport={viewport} />
                <CommentPinsOverlay viewport={viewport} />
              </>
            ) : null
          }
        />

        {!isPresenting && (
          <>
            {(canEdit || activeTool === 'comment') && (
              <ToolOptionsBar
                onRequestImageUpload={() => handleRequestImageUpload()}
                onOpenConnectorStudio={() => setConnectorStudioOpen(true)}
              />
            )}

            <BoardSearchBar />
            <LeftToolbar />
            <WorkshopDrawer />
            <ZoomControls
              onOpenShortcuts={() => setShortcutsOpen(true)}
              onOpenBackgroundStudio={() => setBgStudioOpen(true)}
            />
            <Minimap board={board} />
            <PropertiesPanel
              onOpenBackgroundStudio={() => setBgStudioOpen(true)}
              onOpenConnectorStudio={() => setConnectorStudioOpen(true)}
            />
            <CanvasContextMenu />
          </>
        )}

        <PresentationOverlay />
        <ShortcutsHelpModal
          isOpen={shortcutsOpen}
          onClose={() => setShortcutsOpen(false)}
        />
        <BackgroundStudioModal
          isOpen={bgStudioOpen}
          onClose={() => setBgStudioOpen(false)}
          boardId={board.id}
        />
        <CustomConnectorModal
          isOpen={connectorStudioOpen}
          onClose={() => setConnectorStudioOpen(false)}
          selectedConnector={selectedConnector}
        />

        <input
          ref={fileInputRef}
          type="file"
          accept="image/*"
          multiple
          onChange={handleImageFileSelected}
          aria-label="Upload image files"
          className="hidden"
        />
      </main>
    </div>
  );
};
