import type {
  BoardRole,
  CollaboratorPresence,
  RealtimeConnectionStatus,
} from '@openboard/shared';
import { create } from 'zustand';

interface CollaborationStore {
  boardId: string | null;
  shareToken: string | null;
  effectiveRole: BoardRole;
  isGuest: boolean;
  connectionStatus: RealtimeConnectionStatus;
  peers: CollaboratorPresence[];

  setSessionAccess: (payload: {
    boardId: string;
    shareToken: string | null;
    effectiveRole: BoardRole;
    isGuest: boolean;
  }) => void;
  setConnectionStatus: (status: RealtimeConnectionStatus) => void;
  setPeers: (peers: CollaboratorPresence[]) => void;
  reset: () => void;
}

export const useCollaborationStore = create<CollaborationStore>((set) => ({
  boardId: null,
  shareToken: null,
  effectiveRole: 'OWNER',
  isGuest: false,
  connectionStatus: 'disconnected',
  peers: [],

  setSessionAccess: ({ boardId, shareToken, effectiveRole, isGuest }) =>
    set({ boardId, shareToken, effectiveRole, isGuest }),

  setConnectionStatus: (connectionStatus) => set({ connectionStatus }),

  setPeers: (peers) => set({ peers }),

  reset: () =>
    set({
      boardId: null,
      shareToken: null,
      effectiveRole: 'OWNER',
      isGuest: false,
      connectionStatus: 'disconnected',
      peers: [],
    }),
}));
