import {
  hasMinBoardRole,
  type BoardObject,
  type BoardRole,
  type CollaboratorPresence,
  type Point,
  type UserProfile,
  type WorkshopTimerState,
} from '@openboard/shared';
import { WebsocketProvider } from 'y-websocket';
import * as Y from 'yjs';
import { useCollaborationStore } from '../store/collaborationStore';

interface ActiveYjsSession {
  boardId: string;
  doc: Y.Doc;
  provider: WebsocketProvider;
  yObjects: Y.Map<BoardObject>;
  yWorkshop: Y.Map<unknown>;
  role: BoardRole;
  lastCursorSentAt: number;
  cleanup: () => void;
}

const GUEST_COLORS = ['#0ea5e9', '#10b981', '#f59e0b', '#ec4899', '#8b5cf6'];

let activeSession: ActiveYjsSession | null = null;
let guestLabelCache: { name: string; initials: string; color: string } | null = null;

function getGuestIdentity() {
  if (!guestLabelCache) {
    const suffix = Math.floor(100 + Math.random() * 900);
    guestLabelCache = {
      name: `Guest ${suffix}`,
      initials: `G${String(suffix).slice(0, 1)}`,
      color: GUEST_COLORS[suffix % GUEST_COLORS.length] ?? '#0ea5e9',
    };
  }
  return guestLabelCache;
}

function getWsServerBaseUrl(): string {
  const configured = (import.meta.env.VITE_WS_BASE_URL as string | undefined)?.trim();
  if (configured) {
    return `${configured.replace(/\/$/, '')}/boards`;
  }
  if (typeof window === 'undefined') {
    return 'ws://localhost:4000/ws/boards';
  }
  const protocol = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
  return `${protocol}//${window.location.host}/ws/boards`;
}

export function disconnectYjsSession(): void {
  if (!activeSession) return;
  activeSession.cleanup();
  activeSession = null;
  useCollaborationStore.getState().setConnectionStatus('disconnected');
  useCollaborationStore.getState().setPeers([]);
}

export function connectYjsSession(options: {
  boardId: string;
  shareToken: string | null;
  role: BoardRole;
  isGuest: boolean;
  user: UserProfile | null;
  onRemoteObjectsChange: (objects: Record<string, BoardObject>) => void;
  onRemoteTimerChange?: (timer: WorkshopTimerState) => void;
  onRemoteWorkshopRefresh?: (kind: 'comments' | 'voting') => void;
}): () => void {
  disconnectYjsSession();

  if (typeof window === 'undefined' || typeof WebSocket === 'undefined') {
    return () => {};
  }

  const {
    boardId,
    shareToken,
    role,
    isGuest,
    user,
    onRemoteObjectsChange,
    onRemoteTimerChange,
    onRemoteWorkshopRefresh,
  } = options;

  const doc = new Y.Doc();
  const yObjects = doc.getMap<BoardObject>('objects');
  const yWorkshop = doc.getMap<unknown>('workshop');
  const wsBaseUrl = getWsServerBaseUrl();

  useCollaborationStore.getState().setConnectionStatus('connecting');

  const provider = new WebsocketProvider(wsBaseUrl, boardId, doc, {
    connect: true,
    params: shareToken ? { share: shareToken } : {},
    maxBackoffTime: 5000,
  });

  const guestIdentity = getGuestIdentity();
  const localIdentity = user
    ? {
        userId: user.id,
        name: user.displayName,
        initials: user.initials,
        color: user.accentColor,
        role,
        isGuest: false,
      }
    : {
        userId: `guest-${doc.clientID}`,
        name: guestIdentity.name,
        initials: guestIdentity.initials,
        color: guestIdentity.color,
        role,
        isGuest: true,
      };

  provider.awareness.setLocalState({
    ...localIdentity,
    cursor: null,
    selectedIds: [],
    activeTool: 'select',
  });

  const extractAllObjects = (): Record<string, BoardObject> => {
    const map: Record<string, BoardObject> = {};
    yObjects.forEach((value, key) => {
      if (value && typeof value === 'object') {
        map[key] = value;
      }
    });
    return map;
  };

  const handleYMapObserve = (event: Y.YMapEvent<BoardObject>) => {
    if (event.transaction.origin === 'local') {
      return;
    }
    onRemoteObjectsChange(extractAllObjects());
  };

  yObjects.observe(handleYMapObserve);

  const handleWorkshopObserve = (event: Y.YMapEvent<unknown>) => {
    if (event.transaction.origin === 'local') {
      return;
    }
    if (event.keysChanged.has('timer')) {
      const nextTimer = yWorkshop.get('timer') as WorkshopTimerState | undefined;
      if (nextTimer && typeof nextTimer === 'object') {
        onRemoteTimerChange?.(nextTimer);
      }
    }
    if (event.keysChanged.has('commentsVersion')) {
      onRemoteWorkshopRefresh?.('comments');
    }
    if (event.keysChanged.has('votingVersion')) {
      onRemoteWorkshopRefresh?.('voting');
    }
  };

  yWorkshop.observe(handleWorkshopObserve);

  const handleStatus = (event: { status: 'connected' | 'disconnected' | 'connecting' }) => {
    const collab = useCollaborationStore.getState();
    if (event.status === 'connected') {
      collab.setConnectionStatus('connected');
    } else if (event.status === 'connecting') {
      collab.setConnectionStatus(
        collab.connectionStatus === 'connected' ? 'reconnecting' : 'connecting'
      );
    } else {
      collab.setConnectionStatus('reconnecting');
    }
  };

  const handleSync = (isSynced: boolean) => {
    if (isSynced && yObjects.size > 0) {
      onRemoteObjectsChange(extractAllObjects());
    }
    if (isSynced) {
      const remoteTimer = yWorkshop.get('timer') as WorkshopTimerState | undefined;
      if (remoteTimer && typeof remoteTimer === 'object') {
        onRemoteTimerChange?.(remoteTimer);
      }
    }
  };

  const handleAwarenessChange = () => {
    const states = provider.awareness.getStates();
    const peers: CollaboratorPresence[] = [];
    states.forEach((state, clientId) => {
      if (clientId === doc.clientID || !state || typeof state !== 'object') {
        return;
      }
      const s = state as Partial<CollaboratorPresence>;
      if (!s.name) return;
      peers.push({
        clientId,
        userId: s.userId ?? String(clientId),
        name: s.name,
        initials: s.initials ?? s.name.slice(0, 2).toUpperCase(),
        color: s.color ?? '#4f46e5',
        role: s.role ?? 'VIEWER',
        isGuest: Boolean(s.isGuest),
        cursor: s.cursor ?? null,
        selectedIds: Array.isArray(s.selectedIds) ? s.selectedIds : [],
        activeTool: s.activeTool ?? 'select',
      });
    });
    useCollaborationStore.getState().setPeers(peers);
  };

  const handleConnectionClose = (event: CloseEvent | null) => {
    if (event && (event.code === 4401 || event.code === 4403)) {
      provider.shouldConnect = false;
      useCollaborationStore.getState().setConnectionStatus('unauthorized');
    }
  };

  provider.on('status', handleStatus);
  provider.on('sync', handleSync);
  provider.on('connection-close', handleConnectionClose);
  provider.awareness.on('change', handleAwarenessChange);

  const cleanup = () => {
    yObjects.unobserve(handleYMapObserve);
    yWorkshop.unobserve(handleWorkshopObserve);
    provider.off('status', handleStatus);
    provider.off('sync', handleSync);
    provider.off('connection-close', handleConnectionClose);
    provider.awareness.off('change', handleAwarenessChange);
    provider.awareness.setLocalState(null);
    provider.destroy();
    doc.destroy();
  };

  activeSession = {
    boardId,
    doc,
    provider,
    yObjects,
    yWorkshop,
    role,
    lastCursorSentAt: 0,
    cleanup,
  };

  return () => {
    if (activeSession?.boardId === boardId && activeSession.doc === doc) {
      disconnectYjsSession();
    } else {
      cleanup();
    }
  };
}

/**
 * Push ONLY changed/added/removed keys into the shared Y.Map inside a `'local'` transaction
 * so concurrent edits to different objects merge cleanly without overwriting peers.
 */
export function syncLocalObjectsToYjs(
  boardId: string,
  prevObjects: Record<string, BoardObject>,
  nextObjects: Record<string, BoardObject>
): void {
  if (!activeSession || activeSession.boardId !== boardId) return;
  if (!hasMinBoardRole(activeSession.role, 'EDITOR')) return;

  const { doc, yObjects } = activeSession;
  doc.transact(() => {
    for (const id of Object.keys(prevObjects)) {
      if (!(id in nextObjects)) {
        yObjects.delete(id);
      }
    }
    for (const [id, nextObj] of Object.entries(nextObjects)) {
      const prevObj = prevObjects[id];
      if (prevObj !== nextObj) {
        yObjects.set(id, nextObj);
      }
    }
  }, 'local');
}

export function broadcastLocalCursor(cursor: Point | null): void {
  if (!activeSession) return;
  const now = performance.now();
  if (cursor !== null && now - activeSession.lastCursorSentAt < 35) {
    return;
  }
  activeSession.lastCursorSentAt = now;
  const current = activeSession.provider.awareness.getLocalState();
  if (!current) return;
  activeSession.provider.awareness.setLocalState({
    ...current,
    cursor,
  });
}

export function broadcastLocalSelection(
  selectedIds: string[],
  activeTool: string
): void {
  if (!activeSession) return;
  const current = activeSession.provider.awareness.getLocalState();
  if (!current) return;
  activeSession.provider.awareness.setLocalState({
    ...current,
    selectedIds,
    activeTool,
  });
}

export function isYjsSessionActiveFor(boardId: string): boolean {
  return (
    activeSession !== null &&
    activeSession.boardId === boardId &&
    useCollaborationStore.getState().connectionStatus === 'connected'
  );
}

export function syncWorkshopTimerToYjs(
  boardId: string,
  timer: WorkshopTimerState
): void {
  if (!activeSession || activeSession.boardId !== boardId) return;
  if (!hasMinBoardRole(activeSession.role, 'EDITOR')) return;
  activeSession.doc.transact(() => {
    activeSession?.yWorkshop.set('timer', timer);
  }, 'local');
}

export function signalWorkshopRefresh(
  boardId: string,
  kind: 'comments' | 'voting'
): void {
  if (!activeSession || activeSession.boardId !== boardId) return;
  if (!hasMinBoardRole(activeSession.role, 'EDITOR')) return;
  activeSession.doc.transact(() => {
    activeSession?.yWorkshop.set(
      kind === 'comments' ? 'commentsVersion' : 'votingVersion',
      Date.now()
    );
  }, 'local');
}
