import {
  DEFAULT_WORKSHOP_TIMER,
  type BoardComment,
  type BoardObject,
  type BoardVersionSummary,
  type VotingSessionInfo,
  type WorkshopTimerState,
} from '@openboard/shared';
import { create } from 'zustand';
import { apiClient, ApiClientError } from '../api/client';
import {
  signalWorkshopRefresh,
  syncWorkshopTimerToYjs,
} from '../realtime/yjsCollaboration';
import { useAuthStore } from './authStore';
import { useBoardDocumentStore } from './boardDocumentStore';
import { useCollaborationStore } from './collaborationStore';
import { useDashboardStore } from './dashboardStore';
import { useToastStore } from './toastStore';

export type WorkshopDrawerTab =
  | 'none'
  | 'layers'
  | 'frames'
  | 'comments'
  | 'voting'
  | 'history'
  | 'templates'
  | 'ai';

export interface DraftCommentAnchor {
  worldX: number;
  worldY: number;
  targetObjectId: string | null;
}

interface WorkshopStore {
  boardId: string | null;
  activeDrawer: WorkshopDrawerTab;

  // Comments & Reactions
  comments: BoardComment[];
  activeCommentId: string | null;
  draftCommentAnchor: DraftCommentAnchor | null;
  commentFilter: 'open' | 'resolved' | 'all';
  showCommentPins: boolean;

  // Voting
  activeVotingSession: VotingSessionInfo | null;
  votingSessions: VotingSessionInfo[];

  // Synced Workshop Timer
  timer: WorkshopTimerState;
  isTimerOpen: boolean;

  // Version History
  versions: BoardVersionSummary[];
  isLoadingVersions: boolean;

  // Presentation Mode
  isPresenting: boolean;
  currentSlideIndex: number;

  // In-Board Search
  isSearchOpen: boolean;
  searchQuery: string;
  activeMatchIndex: number;

  // Lifecycle & Drawer
  resetForBoard: (boardId: string) => void;
  openDrawer: (drawer: Exclude<WorkshopDrawerTab, 'none'>) => void;
  toggleDrawer: (drawer: Exclude<WorkshopDrawerTab, 'none'>) => void;
  closeDrawer: () => void;

  // Comments Actions
  loadComments: (boardId: string) => Promise<void>;
  setActiveCommentId: (id: string | null) => void;
  setCommentFilter: (filter: 'open' | 'resolved' | 'all') => void;
  toggleShowCommentPins: () => void;
  openDraftComment: (anchor: DraftCommentAnchor) => void;
  cancelDraftComment: () => void;
  createComment: (input: {
    parentId?: string | null;
    targetObjectId?: string | null;
    worldX: number;
    worldY: number;
    body: string;
  }) => Promise<BoardComment | null>;
  toggleResolveComment: (commentId: string, resolved: boolean) => Promise<void>;
  deleteComment: (commentId: string) => Promise<void>;
  toggleReaction: (commentId: string, emoji: string) => Promise<void>;

  // Voting Actions
  loadVoting: (boardId: string) => Promise<void>;
  startVotingSession: (input: {
    title: string;
    votesPerUser: number;
    isAnonymous: boolean;
  }) => Promise<VotingSessionInfo | null>;
  castVote: (
    targetObjectId: string,
    action?: 'add' | 'remove' | 'toggle'
  ) => Promise<void>;
  closeVotingSession: () => Promise<void>;

  // Timer Actions
  toggleTimerPopover: () => void;
  closeTimerPopover: () => void;
  setTimerDuration: (minutes: number) => void;
  startTimer: () => void;
  pauseTimer: () => void;
  resetTimer: () => void;
  markTimerFinished: () => void;
  applyRemoteTimer: (timer: WorkshopTimerState) => void;

  // Version History Actions
  loadVersions: (boardId: string) => Promise<void>;
  createVersionCheckpoint: (label: string) => Promise<BoardVersionSummary | null>;
  restoreVersion: (versionId: string) => Promise<boolean>;

  // Presentation Mode Actions
  enterPresentation: (slideIndex?: number) => void;
  exitPresentation: () => void;
  setSlideIndex: (index: number) => void;

  // Search Actions
  openSearch: () => void;
  closeSearch: () => void;
  setSearchQuery: (query: string) => void;
  setActiveMatchIndex: (index: number) => void;
}

function getShareToken(): string | null {
  return useCollaborationStore.getState().shareToken;
}

function isBackendConnected(): boolean {
  return useDashboardStore.getState().backendStatus === 'connected';
}

export function getSearchableTextForObject(obj: BoardObject): string {
  switch (obj.type) {
    case 'sticky':
    case 'text':
      return obj.text;
    case 'shape':
      return obj.text ?? '';
    case 'connector':
      return obj.label ?? '';
    case 'frame':
      return obj.title;
    case 'image':
      return obj.alt;
    case 'doc':
      return `${obj.title} ${obj.content}`;
    case 'table':
    case 'kanban':
    case 'timeline':
      return [
        obj.title,
        ...obj.records.map((r) => `${r.title} ${r.assignee} ${r.status}`),
      ].join(' ');
    case 'matrix':
      return [
        obj.title,
        ...obj.rows,
        ...obj.cols,
        ...Object.values(obj.cellNotes).flat(),
      ].join(' ');
    case 'prototype':
      return [
        obj.title,
        ...obj.screens.map(
          (s) => `${s.name} ${s.elements.map((e) => e.label).join(' ')}`
        ),
      ].join(' ');
    case 'engage':
      return [
        obj.title,
        obj.poll.question,
        ...obj.poll.options.map((o) => o.label),
        ...obj.spinner.items,
        ...obj.quiz.questions.map((q) => q.prompt),
      ].join(' ');
    case 'talktrack':
      return [
        obj.title,
        obj.description,
        obj.authorName,
        ...obj.chapters.map((c) => c.label),
      ].join(' ');
    case 'flow_node':
      return `${obj.title} ${obj.prompt} ${obj.lastSummary ?? ''}`;
    case 'browser':
      return `${obj.title} ${obj.url} ${obj.searchQuery ?? ''}`;
    case 'video':
      return [
        obj.title,
        obj.src,
        ...(obj.bookmarks ?? []).map((b) => b.label),
      ].join(' ');
    case 'desktop_app':
      return [obj.title, obj.processName ?? '', obj.windowTitle ?? ''].join(' ');
    default:
      return '';
  }
}

export const useWorkshopStore = create<WorkshopStore>((set, get) => ({
  boardId: null,
  activeDrawer: 'none',

  comments: [],
  activeCommentId: null,
  draftCommentAnchor: null,
  commentFilter: 'open',
  showCommentPins: true,

  activeVotingSession: null,
  votingSessions: [],

  timer: { ...DEFAULT_WORKSHOP_TIMER },
  isTimerOpen: false,

  versions: [],
  isLoadingVersions: false,

  isPresenting: false,
  currentSlideIndex: 0,

  isSearchOpen: false,
  searchQuery: '',
  activeMatchIndex: 0,

  resetForBoard: (boardId) => {
    set({
      boardId,
      activeDrawer: 'none',
      comments: [],
      activeCommentId: null,
      draftCommentAnchor: null,
      activeVotingSession: null,
      votingSessions: [],
      timer: { ...DEFAULT_WORKSHOP_TIMER },
      isTimerOpen: false,
      versions: [],
      isLoadingVersions: false,
      isPresenting: false,
      currentSlideIndex: 0,
      isSearchOpen: false,
      searchQuery: '',
      activeMatchIndex: 0,
    });
    if (isBackendConnected()) {
      void get().loadComments(boardId);
      void get().loadVoting(boardId);
      void get().loadVersions(boardId);
    }
  },

  openDrawer: (drawer) => {
    set({ activeDrawer: drawer });
    const boardId = get().boardId;
    if (boardId && isBackendConnected()) {
      if (drawer === 'comments') void get().loadComments(boardId);
      if (drawer === 'voting') void get().loadVoting(boardId);
      if (drawer === 'history') void get().loadVersions(boardId);
    }
  },

  toggleDrawer: (drawer) => {
    if (get().activeDrawer === drawer) {
      set({ activeDrawer: 'none' });
    } else {
      get().openDrawer(drawer);
    }
  },

  closeDrawer: () => set({ activeDrawer: 'none' }),

  // --- Comments & Reactions ---
  loadComments: async (boardId) => {
    if (!isBackendConnected()) return;
    try {
      const res = await apiClient.listComments(boardId, getShareToken());
      if (get().boardId === boardId) {
        set({ comments: res.comments });
      }
    } catch {
      // Ignore silent background load error
    }
  },

  setActiveCommentId: (activeCommentId) =>
    set({ activeCommentId, draftCommentAnchor: null }),

  setCommentFilter: (commentFilter) => set({ commentFilter }),

  toggleShowCommentPins: () =>
    set((s) => ({ showCommentPins: !s.showCommentPins })),

  openDraftComment: (anchor) =>
    set({
      draftCommentAnchor: anchor,
      activeCommentId: null,
      showCommentPins: true,
    }),

  cancelDraftComment: () => set({ draftCommentAnchor: null }),

  createComment: async (input) => {
    const boardId = get().boardId;
    if (!boardId) return null;
    const trimmed = input.body.trim();
    if (!trimmed) return null;

    if (isBackendConnected()) {
      try {
        const res = await apiClient.createComment(
          boardId,
          { ...input, body: trimmed },
          getShareToken()
        );
        set((state) => ({
          comments: [...state.comments, res.comment],
          draftCommentAnchor: null,
          activeCommentId: res.comment.parentId ?? res.comment.id,
        }));
        signalWorkshopRefresh(boardId, 'comments');
        return res.comment;
      } catch (err) {
        useToastStore.getState().pushToast({
          title:
            err instanceof ApiClientError
              ? err.message
              : 'Could not post comment',
          variant: 'error',
        });
        return null;
      }
    }

    // Offline local fallback
    const user = useAuthStore.getState().user;
    const now = new Date().toISOString();
    const localComment: BoardComment = {
      id: `cmt-local-${Date.now().toString(36)}`,
      boardId,
      parentId: input.parentId ?? null,
      authorId: user?.id ?? 'local',
      authorName: user?.displayName ?? 'Alex Rivera',
      authorInitials: user?.initials ?? 'AR',
      authorColor: user?.accentColor ?? '#4f46e5',
      targetObjectId: input.targetObjectId ?? null,
      worldX: input.worldX,
      worldY: input.worldY,
      body: trimmed,
      resolvedAt: null,
      reactions: [],
      createdAt: now,
      updatedAt: now,
    };
    set((state) => ({
      comments: [...state.comments, localComment],
      draftCommentAnchor: null,
      activeCommentId: localComment.parentId ?? localComment.id,
    }));
    return localComment;
  },

  toggleResolveComment: async (commentId, resolved) => {
    const boardId = get().boardId;
    if (!boardId) return;

    if (isBackendConnected()) {
      try {
        const res = await apiClient.updateComment(
          boardId,
          commentId,
          { resolved },
          getShareToken()
        );
        set((state) => ({
          comments: state.comments.map((c) =>
            c.id === commentId ? res.comment : c
          ),
          activeCommentId: resolved ? null : state.activeCommentId,
        }));
        signalWorkshopRefresh(boardId, 'comments');
        useToastStore.getState().pushToast({
          title: resolved ? 'Comment thread resolved' : 'Comment thread reopened',
          variant: 'info',
        });
      } catch (err) {
        useToastStore.getState().pushToast({
          title:
            err instanceof ApiClientError
              ? err.message
              : 'Could not update comment',
          variant: 'error',
        });
      }
      return;
    }

    const now = resolved ? new Date().toISOString() : null;
    set((state) => ({
      comments: state.comments.map((c) =>
        c.id === commentId ? { ...c, resolvedAt: now } : c
      ),
      activeCommentId: resolved ? null : state.activeCommentId,
    }));
  },

  deleteComment: async (commentId) => {
    const boardId = get().boardId;
    if (!boardId) return;

    if (isBackendConnected()) {
      try {
        await apiClient.deleteComment(boardId, commentId, getShareToken());
        set((state) => ({
          comments: state.comments.filter(
            (c) => c.id !== commentId && c.parentId !== commentId
          ),
          activeCommentId:
            state.activeCommentId === commentId ? null : state.activeCommentId,
        }));
        signalWorkshopRefresh(boardId, 'comments');
      } catch (err) {
        useToastStore.getState().pushToast({
          title:
            err instanceof ApiClientError
              ? err.message
              : 'Could not delete comment',
          variant: 'error',
        });
      }
      return;
    }

    set((state) => ({
      comments: state.comments.filter(
        (c) => c.id !== commentId && c.parentId !== commentId
      ),
      activeCommentId:
        state.activeCommentId === commentId ? null : state.activeCommentId,
    }));
  },

  toggleReaction: async (commentId, emoji) => {
    const boardId = get().boardId;
    if (!boardId) return;

    if (isBackendConnected()) {
      try {
        const res = await apiClient.toggleCommentReaction(
          boardId,
          commentId,
          emoji,
          getShareToken()
        );
        set((state) => ({
          comments: state.comments.map((c) =>
            c.id === commentId ? res.comment : c
          ),
        }));
        signalWorkshopRefresh(boardId, 'comments');
      } catch (err) {
        useToastStore.getState().pushToast({
          title:
            err instanceof ApiClientError
              ? err.message
              : 'Could not toggle reaction',
          variant: 'error',
        });
      }
      return;
    }

    const actor = useAuthStore.getState().user?.id ?? 'local';
    set((state) => ({
      comments: state.comments.map((c) => {
        if (c.id !== commentId) return c;
        const existing = c.reactions.find((r) => r.emoji === emoji);
        if (existing) {
          const nextIds = existing.reactedByMe
            ? existing.userIds.filter((id) => id !== actor)
            : [...existing.userIds, actor];
          const nextReactions =
            nextIds.length === 0
              ? c.reactions.filter((r) => r.emoji !== emoji)
              : c.reactions.map((r) =>
                  r.emoji === emoji
                    ? {
                        ...r,
                        userIds: nextIds,
                        count: nextIds.length,
                        reactedByMe: !existing.reactedByMe,
                      }
                    : r
                );
          return { ...c, reactions: nextReactions };
        }
        return {
          ...c,
          reactions: [
            ...c.reactions,
            { emoji, count: 1, reactedByMe: true, userIds: [actor] },
          ],
        };
      }),
    }));
  },

  // --- Voting ---
  loadVoting: async (boardId) => {
    if (!isBackendConnected()) return;
    try {
      const res = await apiClient.listVotingSessions(boardId, getShareToken());
      if (get().boardId === boardId) {
        set({
          activeVotingSession: res.activeSession,
          votingSessions: res.sessions,
        });
      }
    } catch {
      // Ignore silent background load error
    }
  },

  startVotingSession: async (input) => {
    const boardId = get().boardId;
    if (!boardId) return null;

    if (isBackendConnected()) {
      try {
        const res = await apiClient.createVotingSession(
          boardId,
          input,
          getShareToken()
        );
        set((state) => ({
          activeVotingSession: res.session,
          votingSessions: [
            res.session,
            ...state.votingSessions.map((s) =>
              s.status === 'active'
                ? { ...s, status: 'closed' as const, closedAt: new Date().toISOString() }
                : s
            ),
          ],
        }));
        signalWorkshopRefresh(boardId, 'voting');
        useToastStore.getState().pushToast({
          title: `Voting started: "${res.session.title}"`,
          description: `${res.session.votesPerUser} votes per participant — click +1 on canvas objects.`,
          variant: 'success',
        });
        return res.session;
      } catch (err) {
        useToastStore.getState().pushToast({
          title:
            err instanceof ApiClientError
              ? err.message
              : 'Could not start voting session',
          variant: 'error',
        });
        return null;
      }
    }

    const localSession: VotingSessionInfo = {
      id: `vote-local-${Date.now().toString(36)}`,
      boardId,
      title: input.title.trim() || 'Team Dot Voting',
      votesPerUser: input.votesPerUser,
      isAnonymous: input.isAnonymous,
      status: 'active',
      createdBy: 'local',
      createdAt: new Date().toISOString(),
      closedAt: null,
      tallies: {},
      myVotes: {},
      myTotalVotes: 0,
      totalVotes: 0,
    };
    set((state) => ({
      activeVotingSession: localSession,
      votingSessions: [localSession, ...state.votingSessions],
    }));
    return localSession;
  },

  castVote: async (targetObjectId, action = 'toggle') => {
    const { boardId, activeVotingSession } = get();
    if (!boardId || !activeVotingSession || activeVotingSession.status !== 'active') {
      return;
    }

    if (isBackendConnected()) {
      try {
        const res = await apiClient.castVote(
          boardId,
          activeVotingSession.id,
          targetObjectId,
          action,
          getShareToken()
        );
        set((state) => ({
          activeVotingSession: res.session,
          votingSessions: state.votingSessions.map((s) =>
            s.id === res.session.id ? res.session : s
          ),
        }));
        signalWorkshopRefresh(boardId, 'voting');
      } catch (err) {
        useToastStore.getState().pushToast({
          title:
            err instanceof ApiClientError ? err.message : 'Could not cast vote',
          variant: 'info',
        });
      }
      return;
    }

    // Offline local voting fallback
    const currentMine = activeVotingSession.myVotes[targetObjectId] ?? 0;
    const remove = action === 'remove' || (action === 'toggle' && currentMine > 0);
    if (!remove && activeVotingSession.myTotalVotes >= activeVotingSession.votesPerUser) {
      useToastStore.getState().pushToast({
        title: 'All votes used for this session',
        variant: 'info',
      });
      return;
    }
    const delta = remove ? (currentMine > 0 ? -1 : 0) : 1;
    if (delta === 0) return;
    const nextTallies = {
      ...activeVotingSession.tallies,
      [targetObjectId]: Math.max(
        0,
        (activeVotingSession.tallies[targetObjectId] ?? 0) + delta
      ),
    };
    if (nextTallies[targetObjectId] === 0) delete nextTallies[targetObjectId];
    const nextMyVotes = {
      ...activeVotingSession.myVotes,
      [targetObjectId]: Math.max(0, currentMine + delta),
    };
    if (nextMyVotes[targetObjectId] === 0) delete nextMyVotes[targetObjectId];
    const updated: VotingSessionInfo = {
      ...activeVotingSession,
      tallies: nextTallies,
      myVotes: nextMyVotes,
      myTotalVotes: activeVotingSession.myTotalVotes + delta,
      totalVotes: activeVotingSession.totalVotes + delta,
    };
    set((state) => ({
      activeVotingSession: updated,
      votingSessions: state.votingSessions.map((s) =>
        s.id === updated.id ? updated : s
      ),
    }));
  },

  closeVotingSession: async () => {
    const { boardId, activeVotingSession } = get();
    if (!boardId || !activeVotingSession) return;

    if (isBackendConnected()) {
      try {
        const res = await apiClient.closeVotingSession(
          boardId,
          activeVotingSession.id,
          getShareToken()
        );
        set((state) => ({
          activeVotingSession: null,
          votingSessions: state.votingSessions.map((s) =>
            s.id === res.session.id ? res.session : s
          ),
        }));
        signalWorkshopRefresh(boardId, 'voting');
        useToastStore.getState().pushToast({
          title: 'Voting closed — results finalized!',
          variant: 'success',
        });
      } catch (err) {
        useToastStore.getState().pushToast({
          title:
            err instanceof ApiClientError
              ? err.message
              : 'Could not close voting session',
          variant: 'error',
        });
      }
      return;
    }

    const closed: VotingSessionInfo = {
      ...activeVotingSession,
      status: 'closed',
      closedAt: new Date().toISOString(),
    };
    set((state) => ({
      activeVotingSession: null,
      votingSessions: state.votingSessions.map((s) =>
        s.id === closed.id ? closed : s
      ),
    }));
  },

  // --- Synced Workshop Timer ---
  toggleTimerPopover: () => set((s) => ({ isTimerOpen: !s.isTimerOpen })),
  closeTimerPopover: () => set({ isTimerOpen: false }),

  setTimerDuration: (minutes) => {
    const durationMs = Math.max(15_000, Math.round(minutes * 60_000));
    const next: WorkshopTimerState = {
      status: 'idle',
      durationMs,
      remainingMs: durationMs,
      endsAt: null,
      startedBy: useAuthStore.getState().user?.displayName ?? null,
    };
    set({ timer: next });
    const boardId = get().boardId;
    if (boardId) syncWorkshopTimerToYjs(boardId, next);
  },

  startTimer: () => {
    const cur = get().timer;
    const remaining =
      cur.status === 'finished' || cur.remainingMs <= 0
        ? cur.durationMs
        : cur.remainingMs;
    const next: WorkshopTimerState = {
      ...cur,
      status: 'running',
      remainingMs: remaining,
      endsAt: Date.now() + remaining,
      startedBy: useAuthStore.getState().user?.displayName ?? 'Host',
    };
    set({ timer: next });
    const boardId = get().boardId;
    if (boardId) syncWorkshopTimerToYjs(boardId, next);
  },

  pauseTimer: () => {
    const cur = get().timer;
    if (cur.status !== 'running') return;
    const remaining = cur.endsAt
      ? Math.max(0, cur.endsAt - Date.now())
      : cur.remainingMs;
    const next: WorkshopTimerState = {
      ...cur,
      status: 'paused',
      remainingMs: remaining,
      endsAt: null,
    };
    set({ timer: next });
    const boardId = get().boardId;
    if (boardId) syncWorkshopTimerToYjs(boardId, next);
  },

  resetTimer: () => {
    const cur = get().timer;
    const next: WorkshopTimerState = {
      ...cur,
      status: 'idle',
      remainingMs: cur.durationMs,
      endsAt: null,
    };
    set({ timer: next });
    const boardId = get().boardId;
    if (boardId) syncWorkshopTimerToYjs(boardId, next);
  },

  markTimerFinished: () => {
    const cur = get().timer;
    if (cur.status !== 'running') return;
    set({
      timer: {
        ...cur,
        status: 'finished',
        remainingMs: 0,
        endsAt: null,
      },
    });
  },

  applyRemoteTimer: (timer) => set({ timer }),

  // --- Version History ---
  loadVersions: async (boardId) => {
    if (!isBackendConnected()) return;
    set({ isLoadingVersions: true });
    try {
      const res = await apiClient.listBoardVersions(boardId, getShareToken());
      if (get().boardId === boardId) {
        set({ versions: res.versions, isLoadingVersions: false });
      }
    } catch {
      set({ isLoadingVersions: false });
    }
  },

  createVersionCheckpoint: async (label) => {
    const boardId = get().boardId;
    if (!boardId) return null;

    // Flush latest document state first so snapshot captures every edit
    await useBoardDocumentStore.getState().persistNow();

    if (isBackendConnected()) {
      try {
        const res = await apiClient.createBoardVersion(
          boardId,
          label,
          getShareToken()
        );
        set((state) => ({
          versions: [res.version, ...state.versions],
        }));
        useToastStore.getState().pushToast({
          title: `Saved checkpoint v${res.version.version}`,
          description: res.version.label,
          variant: 'success',
        });
        return res.version;
      } catch (err) {
        useToastStore.getState().pushToast({
          title:
            err instanceof ApiClientError
              ? err.message
              : 'Could not save version checkpoint',
          variant: 'error',
        });
        return null;
      }
    }
    return null;
  },

  restoreVersion: async (versionId) => {
    const boardId = get().boardId;
    if (!boardId || !isBackendConnected()) return false;

    await useBoardDocumentStore.getState().persistNow();

    try {
      const res = await apiClient.restoreBoardVersion(
        boardId,
        versionId,
        getShareToken()
      );
      useBoardDocumentStore.getState().applyRestoredSnapshot(res.objects);
      set({ versions: res.versions });
      useToastStore.getState().pushToast({
        title: `Restored v${res.restoredVersion.version}: "${res.restoredVersion.label}"`,
        description: res.safetySnapshot
          ? `A safety backup (v${res.safetySnapshot.version}) was saved automatically.`
          : undefined,
        variant: 'success',
      });
      return true;
    } catch (err) {
      useToastStore.getState().pushToast({
        title:
          err instanceof ApiClientError
            ? err.message
            : 'Could not restore board version',
        variant: 'error',
      });
      return false;
    }
  },

  // --- Presentation Mode ---
  enterPresentation: (slideIndex = 0) =>
    set({
      isPresenting: true,
      currentSlideIndex: Math.max(0, slideIndex),
      activeDrawer: 'none',
      isSearchOpen: false,
      isTimerOpen: false,
      draftCommentAnchor: null,
      activeCommentId: null,
    }),

  exitPresentation: () => set({ isPresenting: false }),

  setSlideIndex: (index) => set({ currentSlideIndex: Math.max(0, index) }),

  // --- In-Board Search ---
  openSearch: () => set({ isSearchOpen: true }),
  closeSearch: () => set({ isSearchOpen: false, searchQuery: '', activeMatchIndex: 0 }),
  setSearchQuery: (searchQuery) => set({ searchQuery, activeMatchIndex: 0 }),
  setActiveMatchIndex: (activeMatchIndex) => set({ activeMatchIndex }),
}));
