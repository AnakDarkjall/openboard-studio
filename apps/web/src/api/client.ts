import type {
  AiGenerateRequest,
  AiGenerateResponse,
  AiStatusInfo,
  BoardComment,
  BoardDocument,
  BoardMemberInfo,
  BoardMetadata,
  BoardObject,
  BoardRole,
  BoardShareLinkInfo,
  BoardVersionSummary,
  DocumentSummaryDepth,
  DocumentVisualizeRequest,
  DocumentVisualizeResponse,
  FlowExecuteRequest,
  FlowExecuteResponse,
  Folder,
  ParsedDocumentPreview,
  TemplateId,
  UserProfile,
  VotingSessionInfo,
  Workspace,
} from '@openboard/shared';

function getOrCreateGuestSessionId(): string {
  if (typeof window === 'undefined') return 'ssr-guest';
  try {
    const key = 'openboard-studio:guest-id';
    let id = window.sessionStorage.getItem(key);
    if (!id) {
      id =
        typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
          ? crypto.randomUUID().slice(0, 12)
          : Math.random().toString(36).slice(2, 12);
      window.sessionStorage.setItem(key, id);
    }
    return id;
  } catch {
    return 'guest-local';
  }
}

const API_BASE =
  (import.meta.env.VITE_API_BASE_URL as string | undefined)?.replace(/\/$/, '') ||
  '/api/v1';

export class ApiClientError extends Error {
  readonly status: number;
  readonly code: string;

  constructor(message: string, status: number, code = 'API_ERROR') {
    super(message);
    this.name = 'ApiClientError';
    this.status = status;
    this.code = code;
  }
}

async function requestJson<T>(
  path: string,
  init: RequestInit = {},
  shareToken?: string | null
): Promise<T> {
  const headers = new Headers(init.headers);
  if (
    init.body &&
    !(init.body instanceof FormData) &&
    !headers.has('Content-Type')
  ) {
    headers.set('Content-Type', 'application/json');
  }
  if (shareToken) {
    headers.set('x-share-token', shareToken);
    headers.set('x-guest-id', getOrCreateGuestSessionId());
  }

  const response = await fetch(`${API_BASE}${path}`, {
    ...init,
    credentials: 'include',
    headers,
  });

  if (!response.ok) {
    let code = 'HTTP_ERROR';
    let message = `Request failed with status ${response.status}`;
    try {
      const errBody = (await response.json()) as {
        error?: { code?: string; message?: string };
      };
      if (errBody?.error?.message) message = errBody.error.message;
      if (errBody?.error?.code) code = errBody.error.code;
    } catch {
      // Ignore non-JSON error payloads
    }
    throw new ApiClientError(message, response.status, code);
  }

  return (await response.json()) as T;
}

export interface HealthResponse {
  status: string;
  service: string;
  database: 'sqlite' | 'postgresql';
  storage: 'local' | 's3';
  realtime?: string;
  timestamp: string;
}

export interface UploadedAssetResponse {
  asset: {
    id: string;
    boardId: string;
    storageKey: string;
    fileName: string;
    mimeType: string;
    byteSize: number;
    url: string;
    createdAt: string;
  };
}

export const apiClient = {
  checkHealth: () => requestJson<HealthResponse>('/health'),

  // Auth & Profile
  authMe: () => requestJson<{ user: UserProfile | null }>('/auth/me'),

  authRegister: (payload: {
    email: string;
    password: string;
    displayName: string;
    accentColor?: string;
  }) =>
    requestJson<{ user: UserProfile }>('/auth/register', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  authLogin: (payload: { email: string; password: string }) =>
    requestJson<{ user: UserProfile }>('/auth/login', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  authLogout: () =>
    requestJson<{ loggedOut: boolean }>('/auth/logout', { method: 'POST' }),

  authUpdateProfile: (patch: { displayName?: string; accentColor?: string }) =>
    requestJson<{ user: UserProfile }>('/auth/profile', {
      method: 'PATCH',
      body: JSON.stringify(patch),
    }),

  authRequestPasswordReset: (email: string) =>
    requestJson<{
      requested: boolean;
      message: string;
      devResetToken?: string;
    }>('/auth/password-reset/request', {
      method: 'POST',
      body: JSON.stringify({ email }),
    }),

  authConfirmPasswordReset: (token: string, newPassword: string) =>
    requestJson<{ reset: boolean }>('/auth/password-reset/confirm', {
      method: 'POST',
      body: JSON.stringify({ token, newPassword }),
    }),

  // Workspaces & Folders
  listWorkspaces: () =>
    requestJson<{ workspaces: Workspace[] }>('/workspaces'),

  createWorkspace: (name: string, accentColor?: string) =>
    requestJson<{ workspace: Workspace }>('/workspaces', {
      method: 'POST',
      body: JSON.stringify({ name, accentColor }),
    }),

  listFolders: (workspaceId?: string) =>
    requestJson<{ folders: Folder[] }>(
      workspaceId
        ? `/folders?workspaceId=${encodeURIComponent(workspaceId)}`
        : '/folders'
    ),

  createFolder: (workspaceId: string, name: string, color?: string) =>
    requestJson<{ folder: Folder }>(
      `/workspaces/${encodeURIComponent(workspaceId)}/folders`,
      {
        method: 'POST',
        body: JSON.stringify({ name, color }),
      }
    ),

  deleteFolder: (folderId: string) =>
    requestJson<{ deleted: boolean; id: string }>(
      `/folders/${encodeURIComponent(folderId)}`,
      { method: 'DELETE' }
    ),

  // Boards & Documents
  listBoards: (workspaceId?: string) =>
    requestJson<{ boards: BoardMetadata[] }>(
      workspaceId
        ? `/boards?workspaceId=${encodeURIComponent(workspaceId)}`
        : '/boards'
    ),

  getBoard: (boardId: string, shareToken?: string | null) =>
    requestJson<{
      board: BoardMetadata;
      document: BoardDocument;
      access?: { role: BoardRole; isGuest: boolean };
    }>(`/boards/${encodeURIComponent(boardId)}`, {}, shareToken),

  createBoard: (payload: {
    id?: string;
    workspaceId: string;
    folderId?: string | null;
    title?: string;
    description?: string;
    templateId?: TemplateId;
    initialObjects?: Record<string, BoardObject>;
  }) =>
    requestJson<{ board: BoardMetadata; document: BoardDocument }>('/boards', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  updateBoard: (
    boardId: string,
    patch: {
      title?: string;
      description?: string;
      folderId?: string | null;
      isFavorite?: boolean;
    },
    shareToken?: string | null
  ) =>
    requestJson<{ board: BoardMetadata }>(
      `/boards/${encodeURIComponent(boardId)}`,
      {
        method: 'PATCH',
        body: JSON.stringify(patch),
      },
      shareToken
    ),

  duplicateBoard: (boardId: string, shareToken?: string | null) =>
    requestJson<{ board: BoardMetadata; document: BoardDocument }>(
      `/boards/${encodeURIComponent(boardId)}/duplicate`,
      { method: 'POST' },
      shareToken
    ),

  deleteBoard: (boardId: string) =>
    requestJson<{ deleted: boolean; id: string }>(
      `/boards/${encodeURIComponent(boardId)}`,
      { method: 'DELETE' }
    ),

  saveBoardDocument: (
    boardId: string,
    objects: Record<string, BoardObject>,
    options?: { keepalive?: boolean; shareToken?: string | null }
  ) =>
    requestJson<{ boardId: string; objectCount: number; updatedAt: string }>(
      `/boards/${encodeURIComponent(boardId)}/document`,
      {
        method: 'PUT',
        body: JSON.stringify({ objects }),
        keepalive: options?.keepalive,
      },
      options?.shareToken
    ),

  uploadBoardAsset: (
    boardId: string,
    file: File,
    shareToken?: string | null
  ) => {
    const formData = new FormData();
    formData.append('file', file, file.name || 'image.png');
    return requestJson<UploadedAssetResponse>(
      `/boards/${encodeURIComponent(boardId)}/assets`,
      {
        method: 'POST',
        body: formData,
      },
      shareToken
    );
  },

  importBoardJson: (
    boardId: string,
    payload: {
      mode: 'replace' | 'append';
      title?: string;
      objects: Record<string, BoardObject>;
    },
    shareToken?: string | null
  ) =>
    requestJson<{
      importedCount: number;
      totalObjectCount: number;
      updatedAt: string;
      objects: Record<string, BoardObject>;
    }>(
      `/boards/${encodeURIComponent(boardId)}/import/json`,
      {
        method: 'POST',
        body: JSON.stringify(payload),
      },
      shareToken
    ),

  // Sharing & Permissions
  getBoardSharing: (boardId: string) =>
    requestJson<{
      members: BoardMemberInfo[];
      shareLinks: BoardShareLinkInfo[];
      callerRole: BoardRole;
    }>(`/boards/${encodeURIComponent(boardId)}/sharing`),

  inviteBoardMember: (boardId: string, email: string, role: BoardRole) =>
    requestJson<{ member: BoardMemberInfo }>(
      `/boards/${encodeURIComponent(boardId)}/members`,
      {
        method: 'POST',
        body: JSON.stringify({ email, role }),
      }
    ),

  updateBoardMemberRole: (boardId: string, userId: string, role: BoardRole) =>
    requestJson<{ member: BoardMemberInfo }>(
      `/boards/${encodeURIComponent(boardId)}/members/${encodeURIComponent(userId)}`,
      {
        method: 'PATCH',
        body: JSON.stringify({ role }),
      }
    ),

  removeBoardMember: (boardId: string, userId: string) =>
    requestJson<{ removed: boolean; userId: string }>(
      `/boards/${encodeURIComponent(boardId)}/members/${encodeURIComponent(userId)}`,
      { method: 'DELETE' }
    ),

  createBoardShareLink: (
    boardId: string,
    payload: { role: BoardRole; allowGuests: boolean; expiresInHours?: number }
  ) =>
    requestJson<{ shareLink: BoardShareLinkInfo }>(
      `/boards/${encodeURIComponent(boardId)}/share-links`,
      {
        method: 'POST',
        body: JSON.stringify(payload),
      }
    ),

  revokeBoardShareLink: (boardId: string, linkId: string) =>
    requestJson<{ revoked: boolean; linkId: string }>(
      `/boards/${encodeURIComponent(boardId)}/share-links/${encodeURIComponent(linkId)}`,
      { method: 'DELETE' }
    ),

  // Comments & Reactions
  listComments: (boardId: string, shareToken?: string | null) =>
    requestJson<{ comments: BoardComment[] }>(
      `/boards/${encodeURIComponent(boardId)}/comments`,
      {},
      shareToken
    ),

  createComment: (
    boardId: string,
    payload: {
      parentId?: string | null;
      targetObjectId?: string | null;
      worldX: number;
      worldY: number;
      body: string;
    },
    shareToken?: string | null
  ) =>
    requestJson<{ comment: BoardComment }>(
      `/boards/${encodeURIComponent(boardId)}/comments`,
      { method: 'POST', body: JSON.stringify(payload) },
      shareToken
    ),

  updateComment: (
    boardId: string,
    commentId: string,
    patch: { body?: string; resolved?: boolean },
    shareToken?: string | null
  ) =>
    requestJson<{ comment: BoardComment }>(
      `/boards/${encodeURIComponent(boardId)}/comments/${encodeURIComponent(commentId)}`,
      { method: 'PATCH', body: JSON.stringify(patch) },
      shareToken
    ),

  deleteComment: (
    boardId: string,
    commentId: string,
    shareToken?: string | null
  ) =>
    requestJson<{ deleted: boolean; id: string }>(
      `/boards/${encodeURIComponent(boardId)}/comments/${encodeURIComponent(commentId)}`,
      { method: 'DELETE' },
      shareToken
    ),

  toggleCommentReaction: (
    boardId: string,
    commentId: string,
    emoji: string,
    shareToken?: string | null
  ) =>
    requestJson<{ comment: BoardComment }>(
      `/boards/${encodeURIComponent(boardId)}/comments/${encodeURIComponent(commentId)}/reactions`,
      { method: 'POST', body: JSON.stringify({ emoji }) },
      shareToken
    ),

  // Voting Sessions
  listVotingSessions: (boardId: string, shareToken?: string | null) =>
    requestJson<{
      activeSession: VotingSessionInfo | null;
      sessions: VotingSessionInfo[];
    }>(`/boards/${encodeURIComponent(boardId)}/voting`, {}, shareToken),

  createVotingSession: (
    boardId: string,
    payload: { title: string; votesPerUser: number; isAnonymous: boolean },
    shareToken?: string | null
  ) =>
    requestJson<{ session: VotingSessionInfo }>(
      `/boards/${encodeURIComponent(boardId)}/voting`,
      { method: 'POST', body: JSON.stringify(payload) },
      shareToken
    ),

  castVote: (
    boardId: string,
    sessionId: string,
    targetObjectId: string,
    action: 'add' | 'remove' | 'toggle' = 'toggle',
    shareToken?: string | null
  ) =>
    requestJson<{ session: VotingSessionInfo; added: boolean }>(
      `/boards/${encodeURIComponent(boardId)}/voting/${encodeURIComponent(sessionId)}/vote`,
      { method: 'POST', body: JSON.stringify({ targetObjectId, action }) },
      shareToken
    ),

  closeVotingSession: (
    boardId: string,
    sessionId: string,
    shareToken?: string | null
  ) =>
    requestJson<{ session: VotingSessionInfo }>(
      `/boards/${encodeURIComponent(boardId)}/voting/${encodeURIComponent(sessionId)}/close`,
      { method: 'POST' },
      shareToken
    ),

  // Version History & Restoration
  listBoardVersions: (boardId: string, shareToken?: string | null) =>
    requestJson<{ versions: BoardVersionSummary[] }>(
      `/boards/${encodeURIComponent(boardId)}/versions`,
      {},
      shareToken
    ),

  createBoardVersion: (
    boardId: string,
    label: string,
    shareToken?: string | null
  ) =>
    requestJson<{ version: BoardVersionSummary }>(
      `/boards/${encodeURIComponent(boardId)}/versions`,
      { method: 'POST', body: JSON.stringify({ label }) },
      shareToken
    ),

  restoreBoardVersion: (
    boardId: string,
    versionId: string,
    shareToken?: string | null
  ) =>
    requestJson<{
      restoredVersion: BoardVersionSummary;
      safetySnapshot: BoardVersionSummary | null;
      objects: Record<string, BoardObject>;
      updatedAt: string;
      versions: BoardVersionSummary[];
    }>(
      `/boards/${encodeURIComponent(boardId)}/versions/${encodeURIComponent(versionId)}/restore`,
      { method: 'POST' },
      shareToken
    ),

  // Optional AI Studio (Phase 7) & Visual AI Flows (Tahap F2)
  getAiStatus: () => requestJson<AiStatusInfo>('/ai/status'),

  generateBoardAi: (
    boardId: string,
    payload: AiGenerateRequest,
    shareToken?: string | null
  ) =>
    requestJson<AiGenerateResponse>(
      `/boards/${encodeURIComponent(boardId)}/ai/generate`,
      { method: 'POST', body: JSON.stringify(payload) },
      shareToken
    ),

  executeFlowStep: (
    boardId: string,
    payload: FlowExecuteRequest,
    shareToken?: string | null
  ) =>
    requestJson<FlowExecuteResponse>(
      `/boards/${encodeURIComponent(boardId)}/flows/execute`,
      { method: 'POST', body: JSON.stringify(payload) },
      shareToken
    ),

  parseDocumentFile: (
    boardId: string,
    file: File,
    shareToken?: string | null
  ) => {
    const formData = new FormData();
    formData.append('file', file, file.name || 'document.txt');
    return requestJson<ParsedDocumentPreview>(
      `/boards/${encodeURIComponent(boardId)}/ai/parse-document`,
      { method: 'POST', body: formData },
      shareToken
    );
  },

  parseDocumentText: (
    boardId: string,
    payload: { title?: string; text: string; depth?: DocumentSummaryDepth },
    shareToken?: string | null
  ) =>
    requestJson<ParsedDocumentPreview>(
      `/boards/${encodeURIComponent(boardId)}/ai/parse-document`,
      { method: 'POST', body: JSON.stringify(payload) },
      shareToken
    ),

  visualizeDocument: (
    boardId: string,
    payload: DocumentVisualizeRequest,
    shareToken?: string | null
  ) =>
    requestJson<DocumentVisualizeResponse>(
      `/boards/${encodeURIComponent(boardId)}/ai/visualize-document`,
      { method: 'POST', body: JSON.stringify(payload) },
      shareToken
    ),

  // In-Canvas Smart Web Browser APIs
  searchWebImages: (q: string, page = 1) =>
    requestJson<{
      query: string;
      page: number;
      items: Array<{
        id: string;
        title: string;
        thumbUrl: string;
        fullUrl: string;
        width: number;
        height: number;
        source: string;
        pageUrl?: string;
      }>;
      hasMore: boolean;
    }>(`/web/search-images?q=${encodeURIComponent(q)}&page=${page}`),

  inspectWebUrl: (url: string) =>
    requestJson<{
      url: string;
      finalUrl: string;
      embedUrl: string;
      embeddable: boolean;
      embedBlockReason?: string;
      title: string;
      description: string;
      siteName: string;
      faviconUrl?: string;
      images: Array<{
        url: string;
        alt: string;
        width?: number;
        height?: number;
      }>;
    }>('/web/inspect-url', {
      method: 'POST',
      body: JSON.stringify({ url }),
    }),

  getLiveBrowserStatus: () =>
    requestJson<{
      available: boolean;
      engine: 'custom' | 'playwright' | 'chrome' | 'msedge' | 'unavailable';
      activeSessions: number;
      maxSessions: number;
    }>('/web/live-browser/status'),

  importBoardAssetFromUrl: (
    boardId: string,
    url: string,
    fileName?: string,
    shareToken?: string | null
  ) =>
    requestJson<UploadedAssetResponse>(
      `/boards/${encodeURIComponent(boardId)}/assets/from-url`,
      {
        method: 'POST',
        body: JSON.stringify({ url, fileName }),
      },
      shareToken
    ),
};
