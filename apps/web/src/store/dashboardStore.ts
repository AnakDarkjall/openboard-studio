import type {
  BoardFilter,
  BoardMetadata,
  BoardObject,
  BoardSort,
  BoardTemplate,
  CollaboratorPreview,
  Folder,
  TemplateId,
  Workspace,
} from '@openboard/shared';
import { create } from 'zustand';
import { apiClient, type HealthResponse } from '../api/client';

const STORAGE_KEY = 'openboard-studio:dashboard:v1';

export const BOARD_TEMPLATES: readonly BoardTemplate[] = [
  {
    id: 'blank',
    name: 'Blank Canvas',
    category: 'General',
    description: 'Start fresh on a clean infinite workspace with adaptive grid.',
    accentColor: '#4f46e5',
    previewBlocks: [
      { x: 24, y: 24, w: 68, h: 40, fill: '#e0e7ff', radius: 6 },
      { x: 104, y: 24, w: 72, h: 40, fill: '#f1f5f9', radius: 6 },
      { x: 56, y: 76, w: 88, h: 30, fill: '#eef2ff', radius: 6 },
    ],
  },
  {
    id: 'brainstorming',
    name: 'Brainstorming Wall',
    category: 'Ideation',
    description: 'Cluster sticky ideas, themes, and action items with your team.',
    accentColor: '#f59e0b',
    previewBlocks: [
      { x: 18, y: 20, w: 46, h: 42, fill: '#fef08a', radius: 4 },
      { x: 74, y: 20, w: 46, h: 42, fill: '#fed7aa', radius: 4 },
      { x: 130, y: 20, w: 46, h: 42, fill: '#bbf7d0', radius: 4 },
      { x: 46, y: 72, w: 46, h: 42, fill: '#bfdbfe', radius: 4 },
      { x: 102, y: 72, w: 46, h: 42, fill: '#fbcfe8', radius: 4 },
    ],
  },
  {
    id: 'kanban-flow',
    name: 'Sprint Kanban Board',
    category: 'Agile',
    description: 'Three-column flow for Backlog, In Progress, and Shipped items.',
    accentColor: '#10b981',
    previewBlocks: [
      { x: 16, y: 18, w: 48, h: 96, fill: '#e2e8f0', radius: 6 },
      { x: 74, y: 18, w: 48, h: 96, fill: '#d1fae5', radius: 6 },
      { x: 132, y: 18, w: 48, h: 96, fill: '#dbeafe', radius: 6 },
    ],
  },
  {
    id: 'architecture-diagram',
    name: 'System Architecture',
    category: 'Engineering',
    description: 'Map clients, API gateways, services, queues, and data stores.',
    accentColor: '#0ea5e9',
    previewBlocks: [
      { x: 18, y: 44, w: 40, h: 36, fill: '#bae6fd', radius: 8 },
      { x: 76, y: 20, w: 46, h: 32, fill: '#c7d2fe', radius: 8 },
      { x: 76, y: 72, w: 46, h: 32, fill: '#c7d2fe', radius: 8 },
      { x: 140, y: 44, w: 40, h: 36, fill: '#a7f3d0', radius: 8 },
    ],
  },
  {
    id: 'user-journey',
    name: 'User Journey Map',
    category: 'Product',
    description: 'Trace discovery, onboarding, core value, and retention touchpoints.',
    accentColor: '#ec4899',
    previewBlocks: [
      { x: 16, y: 24, w: 36, h: 24, fill: '#fbcfe8', radius: 12 },
      { x: 60, y: 24, w: 36, h: 24, fill: '#ddd6fe', radius: 12 },
      { x: 104, y: 24, w: 36, h: 24, fill: '#bae6fd', radius: 12 },
      { x: 148, y: 24, w: 36, h: 24, fill: '#bbf7d0', radius: 12 },
      { x: 16, y: 60, w: 168, h: 44, fill: '#f8fafc', radius: 6 },
    ],
  },
  {
    id: 'retrospective-deck',
    name: 'Sprint Retrospective Deck',
    category: 'Workshop',
    description: 'Three presentation-ready workshop frames for Went Well, Improve, and Actions.',
    accentColor: '#8b5cf6',
    previewBlocks: [
      { x: 14, y: 20, w: 52, h: 90, fill: '#ecfdf5', radius: 6 },
      { x: 74, y: 20, w: 52, h: 90, fill: '#fef3c7', radius: 6 },
      { x: 134, y: 20, w: 52, h: 90, fill: '#eef2ff', radius: 6 },
    ],
  },
];

export const CURRENT_USER: CollaboratorPreview = {
  id: 'user-local-owner',
  name: 'Alex Rivera',
  initials: 'AR',
  color: '#4f46e5',
  role: 'OWNER',
  isOnline: true,
};

function createId(prefix: string): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return `${prefix}-${crypto.randomUUID().slice(0, 8)}`;
  }
  return `${prefix}-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`;
}

function getTemplate(templateId: TemplateId): BoardTemplate {
  return (
    BOARD_TEMPLATES.find((tpl) => tpl.id === templateId) ?? BOARD_TEMPLATES[0]!
  );
}

interface PersistedDashboardData {
  workspaces: Workspace[];
  folders: Folder[];
  boards: BoardMetadata[];
  activeWorkspaceId: string;
}

function createSeedData(): PersistedDashboardData {
  const now = Date.now();
  const isoAgo = (minutes: number) => new Date(now - minutes * 60_000).toISOString();

  const wsProduct: Workspace = {
    id: 'ws-product-studio',
    name: 'Product Studio',
    slug: 'product-studio',
    accentColor: '#4f46e5',
    createdAt: isoAgo(14_400),
  };

  const wsEngineering: Workspace = {
    id: 'ws-core-engineering',
    name: 'Core Engineering',
    slug: 'core-engineering',
    accentColor: '#0ea5e9',
    createdAt: isoAgo(10_000),
  };

  const folders: Folder[] = [
    {
      id: 'fld-q4-roadmap',
      workspaceId: wsProduct.id,
      name: 'Q4 Strategy & Planning',
      color: '#4f46e5',
      createdAt: isoAgo(8_000),
    },
    {
      id: 'fld-design-sprints',
      workspaceId: wsProduct.id,
      name: 'Design Sprints',
      color: '#ec4899',
      createdAt: isoAgo(6_000),
    },
    {
      id: 'fld-architecture',
      workspaceId: wsEngineering.id,
      name: 'Architecture RFCs',
      color: '#0ea5e9',
      createdAt: isoAgo(5_000),
    },
  ];

  const boards: BoardMetadata[] = [
    {
      id: 'brd-platform-architecture',
      workspaceId: wsProduct.id,
      folderId: 'fld-q4-roadmap',
      title: 'OpenBoard Studio — System Blueprint',
      description: 'Core infinite-canvas layer stack, REST API boundaries, and persistence plan.',
      templateId: 'architecture-diagram',
      isFavorite: true,
      role: 'OWNER',
      objectCount: 10,
      collaborators: [CURRENT_USER],
      thumbnailAccent: getTemplate('architecture-diagram').accentColor,
      thumbnailBlocks: getTemplate('architecture-diagram').previewBlocks,
      createdAt: isoAgo(4_320),
      updatedAt: isoAgo(12),
      lastOpenedAt: isoAgo(5),
    },
    {
      id: 'brd-product-discovery',
      workspaceId: wsProduct.id,
      folderId: 'fld-design-sprints',
      title: 'Canvas UX & Interaction Discovery',
      description: 'Workshop cluster covering trackpad gestures, zoom ergonomics, and toolbar affordances.',
      templateId: 'brainstorming',
      isFavorite: true,
      role: 'OWNER',
      objectCount: 4,
      collaborators: [CURRENT_USER],
      thumbnailAccent: getTemplate('brainstorming').accentColor,
      thumbnailBlocks: getTemplate('brainstorming').previewBlocks,
      createdAt: isoAgo(2_880),
      updatedAt: isoAgo(95),
      lastOpenedAt: isoAgo(40),
    },
    {
      id: 'brd-release-kanban',
      workspaceId: wsProduct.id,
      folderId: 'fld-q4-roadmap',
      title: 'Phase 1–4 Delivery Kanban',
      description: 'Milestone breakdown across Foundation, Canvas Engine, Persistence, and Collaboration.',
      templateId: 'kanban-flow',
      isFavorite: false,
      role: 'OWNER',
      objectCount: 6,
      collaborators: [CURRENT_USER],
      thumbnailAccent: getTemplate('kanban-flow').accentColor,
      thumbnailBlocks: getTemplate('kanban-flow').previewBlocks,
      createdAt: isoAgo(1_900),
      updatedAt: isoAgo(340),
      lastOpenedAt: isoAgo(210),
    },
    {
      id: 'brd-onboarding-journey',
      workspaceId: wsProduct.id,
      folderId: null,
      title: 'First-Time User Onboarding Map',
      description: 'End-to-end journey from dashboard creation to exporting and sharing.',
      templateId: 'user-journey',
      isFavorite: false,
      role: 'OWNER',
      objectCount: 5,
      collaborators: [CURRENT_USER],
      thumbnailAccent: getTemplate('user-journey').accentColor,
      thumbnailBlocks: getTemplate('user-journey').previewBlocks,
      createdAt: isoAgo(1_200),
      updatedAt: isoAgo(720),
      lastOpenedAt: isoAgo(680),
    },
    {
      id: 'brd-crdt-sync-rfc',
      workspaceId: wsEngineering.id,
      folderId: 'fld-architecture',
      title: 'Yjs Snapshot Compaction RFC',
      description: 'PostgreSQL append-only update log and snapshot compaction architecture.',
      templateId: 'architecture-diagram',
      isFavorite: false,
      role: 'OWNER',
      objectCount: 10,
      collaborators: [CURRENT_USER],
      thumbnailAccent: getTemplate('architecture-diagram').accentColor,
      thumbnailBlocks: getTemplate('architecture-diagram').previewBlocks,
      createdAt: isoAgo(900),
      updatedAt: isoAgo(180),
      lastOpenedAt: isoAgo(170),
    },
  ];

  return {
    workspaces: [wsProduct, wsEngineering],
    folders,
    boards,
    activeWorkspaceId: wsProduct.id,
  };
}

function loadPersistedData(): PersistedDashboardData {
  if (typeof window === 'undefined') {
    return createSeedData();
  }
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) {
      return createSeedData();
    }
    const parsed = JSON.parse(raw) as Partial<PersistedDashboardData>;
    if (
      Array.isArray(parsed.workspaces) &&
      parsed.workspaces.length > 0 &&
      Array.isArray(parsed.folders) &&
      Array.isArray(parsed.boards) &&
      typeof parsed.activeWorkspaceId === 'string'
    ) {
      return {
        workspaces: parsed.workspaces,
        folders: parsed.folders,
        boards: parsed.boards,
        activeWorkspaceId: parsed.activeWorkspaceId,
      };
    }
  } catch {
    // Fallback cleanly to seed data
  }
  return createSeedData();
}

function savePersistedData(data: PersistedDashboardData): boolean {
  if (typeof window === 'undefined') {
    return true;
  }
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(data));
    return true;
  } catch {
    return false;
  }
}

export interface DashboardStore extends PersistedDashboardData {
  activeBoardId: string | null;
  activeFilter: BoardFilter;
  activeFolderId: string | null;
  searchQuery: string;
  sortBy: BoardSort;
  viewMode: 'grid' | 'list';
  backendStatus: 'checking' | 'connected' | 'offline';
  backendHealth: HealthResponse | null;
  isHydrating: boolean;

  // Backend hydration
  hydrateFromServer: () => Promise<void>;

  // Navigation & Filtering
  setActiveWorkspace: (workspaceId: string) => void;
  setActiveFilter: (filter: BoardFilter) => void;
  setActiveFolder: (folderId: string | null) => void;
  setSearchQuery: (query: string) => void;
  setSortBy: (sort: BoardSort) => void;
  setViewMode: (mode: 'grid' | 'list') => void;

  // Workspace & Folder CRUD
  createWorkspace: (name: string) => Workspace;
  createFolder: (name: string, color?: string) => Folder;
  deleteFolder: (folderId: string) => void;

  // Board CRUD
  createBoard: (options?: {
    title?: string;
    description?: string;
    templateId?: TemplateId;
    folderId?: string | null;
    openImmediately?: boolean;
    initialObjects?: Record<string, BoardObject>;
  }) => BoardMetadata;
  openBoard: (boardId: string) => void;
  closeBoard: () => void;
  renameBoard: (boardId: string, title: string) => boolean;
  updateBoardDescription: (boardId: string, description: string) => boolean;
  toggleFavorite: (boardId: string) => void;
  moveBoardToFolder: (boardId: string, folderId: string | null) => void;
  duplicateBoard: (boardId: string) => BoardMetadata | null;
  deleteBoard: (boardId: string) => void;
  setBoardObjectCount: (boardId: string, objectCount: number) => void;
  touchBoardUpdated: (boardId: string) => boolean;
  resetDemoData: () => void;
}

const initialData = loadPersistedData();

export const pendingBoardCreates = new Map<string, Promise<void>>();

export const useDashboardStore = create<DashboardStore>((set, get) => {
  const persistCurrent = () => {
    const { workspaces, folders, boards, activeWorkspaceId } = get();
    return savePersistedData({ workspaces, folders, boards, activeWorkspaceId });
  };

  return {
    ...initialData,
    activeBoardId: null,
    activeFilter: 'all',
    activeFolderId: null,
    searchQuery: '',
    sortBy: 'updatedDesc',
    viewMode: 'grid',
    backendStatus: 'checking',
    backendHealth: null,
    isHydrating: false,

    hydrateFromServer: async () => {
      set({ isHydrating: true });
      try {
        const [health, wsRes, fldRes, brdRes] = await Promise.all([
          apiClient.checkHealth(),
          apiClient.listWorkspaces(),
          apiClient.listFolders(),
          apiClient.listBoards(),
        ]);

        const currentActiveWs = get().activeWorkspaceId;
        const activeWorkspaceId = wsRes.workspaces.some(
          (w) => w.id === currentActiveWs
        )
          ? currentActiveWs
          : wsRes.workspaces[0]?.id ?? currentActiveWs;

        set({
          workspaces: wsRes.workspaces,
          folders: fldRes.folders,
          boards: brdRes.boards,
          activeWorkspaceId,
          backendStatus: 'connected',
          backendHealth: health,
          isHydrating: false,
        });
        persistCurrent();
      } catch {
        set({
          backendStatus: 'offline',
          backendHealth: null,
          isHydrating: false,
        });
      }
    },

    setActiveWorkspace: (workspaceId) => {
      set({
        activeWorkspaceId: workspaceId,
        activeFolderId: null,
        activeFilter: 'all',
      });
      persistCurrent();
    },

    setActiveFilter: (activeFilter) =>
      set({
        activeFilter,
        activeFolderId: null,
      }),

    setActiveFolder: (activeFolderId) =>
      set({
        activeFolderId,
        activeFilter: 'all',
      }),

    setSearchQuery: (searchQuery) => set({ searchQuery }),
    setSortBy: (sortBy) => set({ sortBy }),
    setViewMode: (viewMode) => set({ viewMode }),

    createWorkspace: (rawName) => {
      const name = rawName.trim() || 'Untitled Workspace';
      const palette = ['#4f46e5', '#0ea5e9', '#10b981', '#f59e0b', '#ec4899', '#8b5cf6'];
      const accentColor = palette[get().workspaces.length % palette.length] ?? '#4f46e5';
      const tempId = createId('ws');
      const workspace: Workspace = {
        id: tempId,
        name,
        slug:
          name
            .toLowerCase()
            .replace(/[^a-z0-9]+/g, '-')
            .replace(/(^-|-$)/g, '') || 'workspace',
        accentColor,
        createdAt: new Date().toISOString(),
      };
      set((state) => ({
        workspaces: [...state.workspaces, workspace],
        activeWorkspaceId: workspace.id,
        activeFolderId: null,
        activeFilter: 'all',
      }));
      persistCurrent();

      if (get().backendStatus === 'connected') {
        void apiClient
          .createWorkspace(name, accentColor)
          .then(({ workspace: persisted }) => {
            set((state) => ({
              workspaces: state.workspaces.map((w) =>
                w.id === tempId ? persisted : w
              ),
              activeWorkspaceId:
                state.activeWorkspaceId === tempId
                  ? persisted.id
                  : state.activeWorkspaceId,
            }));
            persistCurrent();
          })
          .catch(() => {});
      }

      return workspace;
    },

    createFolder: (rawName, color) => {
      const name = rawName.trim() || 'New Folder';
      const palette = ['#4f46e5', '#0ea5e9', '#10b981', '#f59e0b', '#ec4899'];
      const chosenColor = color ?? palette[get().folders.length % palette.length] ?? '#4f46e5';
      const workspaceId = get().activeWorkspaceId;
      const tempId = createId('fld');
      const folder: Folder = {
        id: tempId,
        workspaceId,
        name,
        color: chosenColor,
        createdAt: new Date().toISOString(),
      };
      set((state) => ({
        folders: [...state.folders, folder],
      }));
      persistCurrent();

      if (get().backendStatus === 'connected') {
        void apiClient
          .createFolder(workspaceId, name, chosenColor)
          .then(({ folder: persisted }) => {
            set((state) => ({
              folders: state.folders.map((f) =>
                f.id === tempId ? persisted : f
              ),
              activeFolderId:
                state.activeFolderId === tempId
                  ? persisted.id
                  : state.activeFolderId,
            }));
            persistCurrent();
          })
          .catch(() => {});
      }

      return folder;
    },

    deleteFolder: (folderId) => {
      set((state) => ({
        folders: state.folders.filter((f) => f.id !== folderId),
        boards: state.boards.map((b) =>
          b.folderId === folderId ? { ...b, folderId: null } : b
        ),
        activeFolderId: state.activeFolderId === folderId ? null : state.activeFolderId,
      }));
      persistCurrent();

      if (get().backendStatus === 'connected') {
        void apiClient.deleteFolder(folderId).catch(() => {});
      }
    },

    createBoard: (options = {}) => {
      const templateId = options.templateId ?? 'blank';
      const template = getTemplate(templateId);
      const now = new Date().toISOString();
      const title =
        options.title?.trim() ||
        (templateId === 'blank' ? 'Untitled Board' : `${template.name}`);
      const folderId =
        options.folderId !== undefined ? options.folderId : get().activeFolderId;
      const workspaceId = get().activeWorkspaceId;
      const tempId = createId('brd');

      const board: BoardMetadata = {
        id: tempId,
        workspaceId,
        folderId,
        title,
        description: options.description?.trim() ?? template.description,
        templateId,
        isFavorite: false,
        role: 'OWNER',
        objectCount: options.initialObjects
          ? Object.keys(options.initialObjects).length
          : template.previewBlocks.length,
        collaborators: [CURRENT_USER],
        thumbnailAccent: template.accentColor,
        thumbnailBlocks: template.previewBlocks,
        createdAt: now,
        updatedAt: now,
        lastOpenedAt: now,
      };

      set((state) => ({
        boards: [board, ...state.boards],
        activeBoardId: options.openImmediately ? board.id : state.activeBoardId,
      }));
      if (options.initialObjects && typeof window !== 'undefined') {
        try {
          window.localStorage.setItem(
            `openboard-studio:doc:v1:${tempId}`,
            JSON.stringify({
              boardId: tempId,
              schemaVersion: 1,
              objects: options.initialObjects,
              updatedAt: now,
            })
          );
        } catch {
          // Ignore storage write errors
        }
      }
      persistCurrent();

      if (get().backendStatus === 'connected') {
        const createPromise = apiClient
          .createBoard({
            id: tempId,
            workspaceId,
            folderId,
            title,
            description: board.description,
            templateId,
            initialObjects: options.initialObjects,
          })
          .then(({ board: persisted }) => {
            set((state) => ({
              boards: state.boards.map((b) =>
                b.id === tempId ? persisted : b
              ),
            }));
            persistCurrent();
          })
          .catch(() => {})
          .finally(() => {
            pendingBoardCreates.delete(tempId);
          });
        pendingBoardCreates.set(tempId, createPromise);
      }

      return board;
    },

    openBoard: (boardId) => {
      const now = new Date().toISOString();
      set((state) => ({
        activeBoardId: boardId,
        boards: state.boards.map((b) =>
          b.id === boardId ? { ...b, lastOpenedAt: now } : b
        ),
      }));
      persistCurrent();
    },

    closeBoard: () => set({ activeBoardId: null }),

    renameBoard: (boardId, rawTitle) => {
      const title = rawTitle.trim() || 'Untitled Board';
      const now = new Date().toISOString();
      set((state) => ({
        boards: state.boards.map((b) =>
          b.id === boardId ? { ...b, title, updatedAt: now } : b
        ),
      }));
      const ok = persistCurrent();
      if (get().backendStatus === 'connected') {
        void apiClient.updateBoard(boardId, { title }).catch(() => {});
      }
      return ok;
    },

    updateBoardDescription: (boardId, description) => {
      const cleaned = description.trim();
      const now = new Date().toISOString();
      set((state) => ({
        boards: state.boards.map((b) =>
          b.id === boardId ? { ...b, description: cleaned, updatedAt: now } : b
        ),
      }));
      const ok = persistCurrent();
      if (get().backendStatus === 'connected') {
        void apiClient.updateBoard(boardId, { description: cleaned }).catch(() => {});
      }
      return ok;
    },

    toggleFavorite: (boardId) => {
      const target = get().boards.find((b) => b.id === boardId);
      const nextFav = target ? !target.isFavorite : true;
      set((state) => ({
        boards: state.boards.map((b) =>
          b.id === boardId ? { ...b, isFavorite: nextFav } : b
        ),
      }));
      persistCurrent();
      if (get().backendStatus === 'connected') {
        void apiClient.updateBoard(boardId, { isFavorite: nextFav }).catch(() => {});
      }
    },

    moveBoardToFolder: (boardId, folderId) => {
      const now = new Date().toISOString();
      set((state) => ({
        boards: state.boards.map((b) =>
          b.id === boardId ? { ...b, folderId, updatedAt: now } : b
        ),
      }));
      persistCurrent();
      if (get().backendStatus === 'connected') {
        void apiClient.updateBoard(boardId, { folderId }).catch(() => {});
      }
    },

    duplicateBoard: (boardId) => {
      const source = get().boards.find((b) => b.id === boardId);
      if (!source) {
        return null;
      }
      const now = new Date().toISOString();
      const tempId = createId('brd');
      const copy: BoardMetadata = {
        ...source,
        id: tempId,
        title: `${source.title} (Copy)`,
        isFavorite: false,
        createdAt: now,
        updatedAt: now,
        lastOpenedAt: now,
      };
      set((state) => ({
        boards: [copy, ...state.boards],
      }));
      persistCurrent();

      if (get().backendStatus === 'connected') {
        void apiClient
          .duplicateBoard(boardId)
          .then(({ board: persisted }) => {
            set((state) => ({
              boards: state.boards.map((b) =>
                b.id === tempId ? persisted : b
              ),
            }));
            persistCurrent();
          })
          .catch(() => {});
      }

      return copy;
    },

    deleteBoard: (boardId) => {
      set((state) => ({
        boards: state.boards.filter((b) => b.id !== boardId),
        activeBoardId: state.activeBoardId === boardId ? null : state.activeBoardId,
      }));
      persistCurrent();

      if (get().backendStatus === 'connected') {
        void apiClient.deleteBoard(boardId).catch(() => {});
      }
    },

    setBoardObjectCount: (boardId, objectCount) => {
      const current = get().boards.find((b) => b.id === boardId);
      if (!current || current.objectCount === objectCount) {
        return;
      }
      set((state) => ({
        boards: state.boards.map((b) =>
          b.id === boardId
            ? { ...b, objectCount, updatedAt: new Date().toISOString() }
            : b
        ),
      }));
      persistCurrent();
    },

    touchBoardUpdated: (boardId) => {
      const now = new Date().toISOString();
      set((state) => ({
        boards: state.boards.map((b) =>
          b.id === boardId ? { ...b, updatedAt: now } : b
        ),
      }));
      return persistCurrent();
    },

    resetDemoData: () => {
      const seeded = createSeedData();
      set({
        ...seeded,
        activeBoardId: null,
        activeFilter: 'all',
        activeFolderId: null,
        searchQuery: '',
      });
      savePersistedData(seeded);
    },
  };
});

export function getFilteredBoards(state: DashboardStore): BoardMetadata[] {
  const query = state.searchQuery.trim().toLowerCase();

  const filtered = state.boards.filter((board) => {
    if (board.workspaceId !== state.activeWorkspaceId) {
      return false;
    }
    if (state.activeFolderId !== null && board.folderId !== state.activeFolderId) {
      return false;
    }
    if (state.activeFilter === 'favorites' && !board.isFavorite) {
      return false;
    }
    if (query.length > 0) {
      const matchesTitle = board.title.toLowerCase().includes(query);
      const matchesDesc = board.description.toLowerCase().includes(query);
      if (!matchesTitle && !matchesDesc) {
        return false;
      }
    }
    return true;
  });

  const sorted = [...filtered].sort((a, b) => {
    if (state.activeFilter === 'recent') {
      return new Date(b.lastOpenedAt).getTime() - new Date(a.lastOpenedAt).getTime();
    }
    switch (state.sortBy) {
      case 'titleAsc':
        return a.title.localeCompare(b.title);
      case 'openedDesc':
        return new Date(b.lastOpenedAt).getTime() - new Date(a.lastOpenedAt).getTime();
      case 'createdDesc':
        return new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime();
      case 'updatedDesc':
      default:
        return new Date(b.updatedAt).getTime() - new Date(a.updatedAt).getTime();
    }
  });

  return sorted;
}
