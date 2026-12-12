import { getObjectsBounds, snapPoint } from '@openboard/shared';
import {
  ArrowDown,
  ArrowDownToLine,
  ArrowUp,
  ArrowUpToLine,
  ClipboardCopy,
  ClipboardPaste,
  Copy,
  Crop,
  Crosshair,
  Download,
  Grid2x2,
  Group,
  Lock,
  Magnet,
  Maximize2,
  Pencil,
  RotateCcw,
  Scissors,
  Send,
  Trash2,
  Ungroup,
  Unlock,
} from 'lucide-react';
import React, { useEffect, useRef } from 'react';
import { useBoardDocumentStore } from '../../store/boardDocumentStore';
import { STARTER_WORLD_BOUNDS, useCanvasStore } from '../../store/canvasStore';
import { useToastStore } from '../../store/toastStore';
import {
  copySelectionAsPng,
  sendSelectionToBrowserUpload,
} from '../../utils/canvasTransfer';
import { isElectronDesktop } from '../../utils/desktopBridge';

export const CanvasContextMenu: React.FC = () => {
  const contextMenu = useCanvasStore((s) => s.contextMenu);
  const settings = useCanvasStore((s) => s.settings);

  const closeContextMenu = useCanvasStore((s) => s.closeContextMenu);
  const openExportDialog = useCanvasStore((s) => s.openExportDialog);
  const centerOnWorldPoint = useCanvasStore((s) => s.centerOnWorldPoint);
  const resetZoom = useCanvasStore((s) => s.resetZoom);
  const fitToContent = useCanvasStore((s) => s.fitToContent);
  const cycleGridStyle = useCanvasStore((s) => s.cycleGridStyle);
  const toggleSnapToGrid = useCanvasStore((s) => s.toggleSnapToGrid);

  const objects = useBoardDocumentStore((s) => s.objects);
  const selectedIds = useBoardDocumentStore((s) => s.selectedIds);
  const clipboard = useBoardDocumentStore((s) => s.clipboard);
  const copySelection = useBoardDocumentStore((s) => s.copySelection);
  const cutSelection = useBoardDocumentStore((s) => s.cutSelection);
  const pasteClipboard = useBoardDocumentStore((s) => s.pasteClipboard);
  const duplicateSelection = useBoardDocumentStore((s) => s.duplicateSelection);
  const deleteObjects = useBoardDocumentStore((s) => s.deleteObjects);
  const groupSelection = useBoardDocumentStore((s) => s.groupSelection);
  const ungroupSelection = useBoardDocumentStore((s) => s.ungroupSelection);
  const reorderLayer = useBoardDocumentStore((s) => s.reorderLayer);
  const toggleLockSelection = useBoardDocumentStore((s) => s.toggleLockSelection);
  const setEditingObjectId = useBoardDocumentStore((s) => s.setEditingObjectId);
  const setCroppingObjectId = useBoardDocumentStore((s) => s.setCroppingObjectId);

  const pushToast = useToastStore((s) => s.pushToast);
  const menuRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!contextMenu.isOpen) return;
    const onOutside = (e: MouseEvent) => {
      if (menuRef.current && !menuRef.current.contains(e.target as Node)) {
        closeContextMenu();
      }
    };
    window.addEventListener('mousedown', onOutside);
    return () => window.removeEventListener('mousedown', onOutside);
  }, [contextMenu.isOpen, closeContextMenu]);

  if (!contextMenu.isOpen) {
    return null;
  }

  const hasSelection = selectedIds.length > 0;
  const selectedObjs = selectedIds
    .map((id) => objects[id])
    .filter((o): o is NonNullable<typeof o> => Boolean(o));
  const singleObj = selectedObjs.length === 1 ? selectedObjs[0]! : null;
  const hasGroup = selectedObjs.some((o) => Boolean(o.groupId));
  const allLocked =
    selectedObjs.length > 0 && selectedObjs.every((o) => o.locked);

  const menuWidth = 244;
  const menuHeight = hasSelection ? 470 : 320;
  const desktopMode = isElectronDesktop();
  const hasNonBrowserSelection = selectedObjs.some((o) => o.type !== 'browser');
  const clampedX =
    typeof window !== 'undefined'
      ? Math.min(contextMenu.screenX, window.innerWidth - menuWidth - 12)
      : contextMenu.screenX;
  const clampedY =
    typeof window !== 'undefined'
      ? Math.min(contextMenu.screenY, window.innerHeight - menuHeight - 12)
      : contextMenu.screenY;

  const worldPt = { x: contextMenu.worldX, y: contextMenu.worldY };
  const displayPt = settings.snapToGrid
    ? snapPoint(worldPt, settings.gridSize)
    : worldPt;

  const handleCopyCoords = async () => {
    const text = `(${Math.round(displayPt.x)}, ${Math.round(displayPt.y)})`;
    closeContextMenu();
    try {
      await navigator.clipboard.writeText(text);
      pushToast({ title: `Copied coordinates ${text}`, variant: 'info' });
    } catch {
      pushToast({ title: `World coordinates: ${text}`, variant: 'info' });
    }
  };

  const canEditSingle =
    singleObj &&
    !singleObj.locked &&
    (singleObj.type === 'sticky' ||
      singleObj.type === 'text' ||
      singleObj.type === 'connector' ||
      (singleObj.type === 'shape' &&
        singleObj.shapeKind !== 'line' &&
        singleObj.shapeKind !== 'arrow'));

  return (
    <div
      ref={menuRef}
      role="menu"
      aria-label="Canvas context menu"
      style={{ left: Math.max(8, clampedX), top: Math.max(8, clampedY) }}
      className="fixed z-50 w-[236px] rounded-xl border border-slate-200 bg-white/95 p-1.5 shadow-2xl shadow-slate-900/20 backdrop-blur-md dark:border-slate-700 dark:bg-slate-900/95 dark:shadow-black/60"
    >
      <div className="mb-1 flex items-center justify-between border-b border-slate-100 px-2.5 py-1.5 dark:border-slate-800">
        <span className="text-[10px] font-semibold tracking-wider text-slate-400 uppercase">
          {hasSelection
            ? `${selectedIds.length} Selected`
            : 'Canvas Position'}
        </span>
        <span className="font-mono-num text-[11px] font-medium text-indigo-600 dark:text-indigo-400">
          {Math.round(displayPt.x)}, {Math.round(displayPt.y)}
        </span>
      </div>

      {hasSelection ? (
        <>
          {canEditSingle && (
            <button
              type="button"
              role="menuitem"
              onClick={() => {
                setEditingObjectId(singleObj.id);
                closeContextMenu();
              }}
              className="flex w-full items-center gap-2 rounded-lg px-2.5 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-100 dark:text-slate-200 dark:hover:bg-slate-800"
            >
              <Pencil className="h-3.5 w-3.5 text-slate-400" />
              Edit text
            </button>
          )}

          {singleObj?.type === 'image' && !singleObj.locked && (
            <button
              type="button"
              role="menuitem"
              onClick={() => {
                setCroppingObjectId(singleObj.id);
                closeContextMenu();
              }}
              className="flex w-full items-center gap-2 rounded-lg px-2.5 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-100 dark:text-slate-200 dark:hover:bg-slate-800"
            >
              <Crop className="h-3.5 w-3.5 text-slate-400" />
              Crop image
            </button>
          )}

          <button
            type="button"
            role="menuitem"
            onClick={() => {
              cutSelection();
              closeContextMenu();
            }}
            className="flex w-full items-center justify-between rounded-lg px-2.5 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-100 dark:text-slate-200 dark:hover:bg-slate-800"
          >
            <span className="flex items-center gap-2">
              <Scissors className="h-3.5 w-3.5 text-slate-400" />
              Cut
            </span>
            <kbd className="font-mono-num text-[10px] text-slate-400">Ctrl+X</kbd>
          </button>

          <button
            type="button"
            role="menuitem"
            onClick={() => {
              copySelection();
              closeContextMenu();
            }}
            className="flex w-full items-center justify-between rounded-lg px-2.5 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-100 dark:text-slate-200 dark:hover:bg-slate-800"
          >
            <span className="flex items-center gap-2">
              <Copy className="h-3.5 w-3.5 text-slate-400" />
              Copy
            </span>
            <kbd className="font-mono-num text-[10px] text-slate-400">Ctrl+C</kbd>
          </button>

          <button
            type="button"
            role="menuitem"
            onClick={() => {
              duplicateSelection();
              closeContextMenu();
            }}
            className="flex w-full items-center justify-between rounded-lg px-2.5 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-100 dark:text-slate-200 dark:hover:bg-slate-800"
          >
            <span className="flex items-center gap-2">
              <Copy className="h-3.5 w-3.5 text-slate-400" />
              Duplicate
            </span>
            <kbd className="font-mono-num text-[10px] text-slate-400">Ctrl+D</kbd>
          </button>

          {hasNonBrowserSelection && (
            <>
              <div className="my-1 border-t border-slate-100 dark:border-slate-800" />
              {desktopMode && (
                <button
                  type="button"
                  role="menuitem"
                  data-testid="ctx-send-to-browser-upload"
                  onClick={() => {
                    const snapObjects = objects;
                    const snapIds = [...selectedIds];
                    closeContextMenu();
                    void sendSelectionToBrowserUpload(snapObjects, snapIds).then(
                      (res) => {
                        if (res.ok) {
                          pushToast({
                            title: 'Gambar dikirim ke Upload Browser!',
                            description: res.pageTitle
                              ? `Target: ${res.pageTitle}`
                              : undefined,
                            variant: 'success',
                          });
                        } else {
                          pushToast({
                            title:
                              res.error ||
                              'Kotak upload belum terbuka di browser',
                            description: res.copiedFallback
                              ? 'PNG sudah disalin ke Clipboard — tekan Ctrl+V di browser.'
                              : undefined,
                            variant: 'info',
                          });
                        }
                      }
                    );
                  }}
                  className="flex w-full items-center gap-2 rounded-lg px-2.5 py-1.5 text-xs font-semibold text-emerald-700 hover:bg-emerald-50 dark:text-emerald-300 dark:hover:bg-emerald-500/15"
                >
                  <Send className="h-3.5 w-3.5" />
                  Kirim ke Upload Browser
                </button>
              )}
              <button
                type="button"
                role="menuitem"
                data-testid="ctx-copy-as-png"
                onClick={() => {
                  const snapObjects = objects;
                  const snapIds = [...selectedIds];
                  closeContextMenu();
                  void copySelectionAsPng(snapObjects, snapIds)
                    .then(({ pixelWidth, pixelHeight }) => {
                      pushToast({
                        title: `PNG disalin (${pixelWidth}×${pixelHeight} px)`,
                        variant: 'success',
                      });
                    })
                    .catch(() => {
                      pushToast({
                        title: 'Gagal menyalin PNG ke clipboard',
                        variant: 'error',
                      });
                    });
                }}
                className="flex w-full items-center justify-between rounded-lg px-2.5 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-100 dark:text-slate-200 dark:hover:bg-slate-800"
              >
                <span className="flex items-center gap-2">
                  <ClipboardCopy className="h-3.5 w-3.5 text-slate-400" />
                  Copy as PNG
                </span>
                <kbd className="font-mono-num text-[10px] text-slate-400">
                  Ctrl+⇧C
                </kbd>
              </button>
              <button
                type="button"
                role="menuitem"
                data-testid="ctx-export-selection"
                onClick={() => {
                  closeContextMenu();
                  openExportDialog({ scope: 'selection' });
                }}
                className="flex w-full items-center gap-2 rounded-lg px-2.5 py-1.5 text-xs font-medium text-indigo-600 hover:bg-indigo-50 dark:text-indigo-400 dark:hover:bg-indigo-500/15"
              >
                <Download className="h-3.5 w-3.5" />
                Export Selection...
              </button>
            </>
          )}

          {(selectedIds.length >= 2 || hasGroup) && (
            <>
              <div className="my-1 border-t border-slate-100 dark:border-slate-800" />
              {selectedIds.length >= 2 && (
                <button
                  type="button"
                  role="menuitem"
                  onClick={() => {
                    groupSelection();
                    closeContextMenu();
                  }}
                  className="flex w-full items-center justify-between rounded-lg px-2.5 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-100 dark:text-slate-200 dark:hover:bg-slate-800"
                >
                  <span className="flex items-center gap-2">
                    <Group className="h-3.5 w-3.5 text-slate-400" />
                    Group
                  </span>
                  <kbd className="font-mono-num text-[10px] text-slate-400">Ctrl+G</kbd>
                </button>
              )}
              {hasGroup && (
                <button
                  type="button"
                  role="menuitem"
                  onClick={() => {
                    ungroupSelection();
                    closeContextMenu();
                  }}
                  className="flex w-full items-center justify-between rounded-lg px-2.5 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-100 dark:text-slate-200 dark:hover:bg-slate-800"
                >
                  <span className="flex items-center gap-2">
                    <Ungroup className="h-3.5 w-3.5 text-slate-400" />
                    Ungroup
                  </span>
                  <kbd className="font-mono-num text-[10px] text-slate-400">Ctrl+⇧G</kbd>
                </button>
              )}
            </>
          )}

          <div className="my-1 border-t border-slate-100 dark:border-slate-800" />

          <button
            type="button"
            role="menuitem"
            onClick={() => {
              reorderLayer(selectedIds, 'front');
              closeContextMenu();
            }}
            className="flex w-full items-center gap-2 rounded-lg px-2.5 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-100 dark:text-slate-200 dark:hover:bg-slate-800"
          >
            <ArrowUpToLine className="h-3.5 w-3.5 text-slate-400" />
            Bring to front
          </button>
          <button
            type="button"
            role="menuitem"
            onClick={() => {
              reorderLayer(selectedIds, 'forward');
              closeContextMenu();
            }}
            className="flex w-full items-center gap-2 rounded-lg px-2.5 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-100 dark:text-slate-200 dark:hover:bg-slate-800"
          >
            <ArrowUp className="h-3.5 w-3.5 text-slate-400" />
            Bring forward
          </button>
          <button
            type="button"
            role="menuitem"
            onClick={() => {
              reorderLayer(selectedIds, 'backward');
              closeContextMenu();
            }}
            className="flex w-full items-center gap-2 rounded-lg px-2.5 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-100 dark:text-slate-200 dark:hover:bg-slate-800"
          >
            <ArrowDown className="h-3.5 w-3.5 text-slate-400" />
            Send backward
          </button>
          <button
            type="button"
            role="menuitem"
            onClick={() => {
              reorderLayer(selectedIds, 'back');
              closeContextMenu();
            }}
            className="flex w-full items-center gap-2 rounded-lg px-2.5 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-100 dark:text-slate-200 dark:hover:bg-slate-800"
          >
            <ArrowDownToLine className="h-3.5 w-3.5 text-slate-400" />
            Send to back
          </button>

          <div className="my-1 border-t border-slate-100 dark:border-slate-800" />

          <button
            type="button"
            role="menuitem"
            onClick={() => {
              toggleLockSelection();
              closeContextMenu();
            }}
            className="flex w-full items-center gap-2 rounded-lg px-2.5 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-100 dark:text-slate-200 dark:hover:bg-slate-800"
          >
            {allLocked ? (
              <Unlock className="h-3.5 w-3.5 text-slate-400" />
            ) : (
              <Lock className="h-3.5 w-3.5 text-slate-400" />
            )}
            {allLocked ? 'Unlock' : 'Lock'}
          </button>

          <button
            type="button"
            role="menuitem"
            onClick={() => {
              deleteObjects(selectedIds);
              closeContextMenu();
            }}
            className="flex w-full items-center justify-between rounded-lg px-2.5 py-1.5 text-xs font-medium text-rose-600 hover:bg-rose-50 dark:text-rose-400 dark:hover:bg-rose-500/15"
          >
            <span className="flex items-center gap-2">
              <Trash2 className="h-3.5 w-3.5" />
              Delete
            </span>
            <kbd className="font-mono-num text-[10px]">Del</kbd>
          </button>
        </>
      ) : (
        <>
          {clipboard.length > 0 && (
            <>
              <button
                type="button"
                role="menuitem"
                onClick={() => {
                  pasteClipboard(worldPt);
                  closeContextMenu();
                }}
                className="flex w-full items-center justify-between rounded-lg px-2.5 py-1.5 text-xs font-medium text-indigo-600 hover:bg-indigo-50 dark:text-indigo-400 dark:hover:bg-indigo-500/15"
              >
                <span className="flex items-center gap-2">
                  <ClipboardPaste className="h-3.5 w-3.5" />
                  Paste here ({clipboard.length})
                </span>
                <kbd className="font-mono-num text-[10px]">Ctrl+V</kbd>
              </button>
              <div className="my-1 border-t border-slate-100 dark:border-slate-800" />
            </>
          )}

          <button
            type="button"
            role="menuitem"
            onClick={() => {
              centerOnWorldPoint(worldPt);
              closeContextMenu();
            }}
            className="flex w-full items-center gap-2 rounded-lg px-2.5 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-100 dark:text-slate-200 dark:hover:bg-slate-800"
          >
            <Crosshair className="h-3.5 w-3.5 text-slate-400" />
            Center view here
          </button>

          <button
            type="button"
            role="menuitem"
            onClick={() => {
              const bounds =
                getObjectsBounds(Object.values(objects), objects) ??
                STARTER_WORLD_BOUNDS;
              fitToContent(bounds);
              closeContextMenu();
            }}
            className="flex w-full items-center justify-between rounded-lg px-2.5 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-100 dark:text-slate-200 dark:hover:bg-slate-800"
          >
            <span className="flex items-center gap-2">
              <Maximize2 className="h-3.5 w-3.5 text-slate-400" />
              Fit board to view
            </span>
            <kbd className="font-mono-num text-[10px] text-slate-400">Shift+1</kbd>
          </button>

          <button
            type="button"
            role="menuitem"
            onClick={() => {
              resetZoom();
              closeContextMenu();
            }}
            className="flex w-full items-center justify-between rounded-lg px-2.5 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-100 dark:text-slate-200 dark:hover:bg-slate-800"
          >
            <span className="flex items-center gap-2">
              <RotateCcw className="h-3.5 w-3.5 text-slate-400" />
              Reset zoom (100%)
            </span>
            <kbd className="font-mono-num text-[10px] text-slate-400">Ctrl+0</kbd>
          </button>

          <div className="my-1 border-t border-slate-100 dark:border-slate-800" />

          <button
            type="button"
            role="menuitem"
            onClick={() => {
              cycleGridStyle();
              closeContextMenu();
            }}
            className="flex w-full items-center justify-between rounded-lg px-2.5 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-100 dark:text-slate-200 dark:hover:bg-slate-800"
          >
            <span className="flex items-center gap-2">
              <Grid2x2 className="h-3.5 w-3.5 text-slate-400" />
              Grid style: {settings.gridStyle}
            </span>
            <kbd className="font-mono-num text-[10px] text-slate-400">G</kbd>
          </button>

          <button
            type="button"
            role="menuitem"
            onClick={() => {
              toggleSnapToGrid();
              closeContextMenu();
            }}
            className="flex w-full items-center justify-between rounded-lg px-2.5 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-100 dark:text-slate-200 dark:hover:bg-slate-800"
          >
            <span className="flex items-center gap-2">
              <Magnet className="h-3.5 w-3.5 text-slate-400" />
              Snap to grid: {settings.snapToGrid ? 'On' : 'Off'}
            </span>
            <kbd className="font-mono-num text-[10px] text-slate-400">Shift+G</kbd>
          </button>

          <button
            type="button"
            role="menuitem"
            onClick={handleCopyCoords}
            className="flex w-full items-center gap-2 rounded-lg px-2.5 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-100 dark:text-slate-200 dark:hover:bg-slate-800"
          >
            <Copy className="h-3.5 w-3.5 text-slate-400" />
            Copy coordinates
          </button>
        </>
      )}
    </div>
  );
};
