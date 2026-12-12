import type {
  BoardComment,
  BoardDocument,
  BoardFilter,
  BoardMemberInfo,
  BoardMetadata,
  BoardObject,
  BoardRole,
  BoardShareLinkInfo,
  BoardSort,
  BoardVersionSummary,
  Folder,
  TemplateId,
  UserProfile,
  VotingSessionInfo,
  Workspace,
} from '@openboard/shared';

export interface StoredUser extends UserProfile {
  passwordHash: string;
}

export interface AssetRecord {
  id: string;
  boardId: string;
  storageKey: string;
  fileName: string;
  mimeType: string;
  byteSize: number;
  createdAt: string;
}

export interface ListBoardsQuery {
  workspaceId?: string;
  folderId?: string | null;
  filter?: BoardFilter;
  search?: string;
  sort?: BoardSort;
}

export interface CreateBoardInput {
  id?: string;
  workspaceId: string;
  ownerId?: string | null;
  folderId?: string | null;
  title?: string;
  description?: string;
  templateId?: TemplateId;
  initialObjects?: Record<string, BoardObject>;
}

export interface UpdateBoardInput {
  title?: string;
  description?: string;
  folderId?: string | null;
  isFavorite?: boolean;
  lastOpenedAt?: string;
}

export interface BoardWithDocument {
  board: BoardMetadata;
  document: BoardDocument;
}

export interface BoardAccessResult {
  role: BoardRole;
  isGuest: boolean;
}

export interface BoardRepository {
  readonly engine: 'sqlite' | 'postgresql';
  init(): Promise<void>;
  close(): Promise<void>;

  // Auth, Users, Sessions & Password Resets
  createUser(input: {
    email: string;
    passwordHash: string;
    displayName: string;
    accentColor?: string;
  }): Promise<StoredUser>;
  findUserByEmail(email: string): Promise<StoredUser | null>;
  findUserById(id: string): Promise<StoredUser | null>;
  updateUserProfile(
    userId: string,
    patch: { displayName?: string; accentColor?: string }
  ): Promise<UserProfile | null>;
  updateUserPassword(userId: string, passwordHash: string): Promise<boolean>;

  createSession(
    userId: string,
    tokenHash: string,
    expiresAt: Date
  ): Promise<void>;
  findUserBySessionTokenHash(tokenHash: string): Promise<UserProfile | null>;
  revokeSession(tokenHash: string): Promise<void>;
  revokeAllUserSessions(userId: string): Promise<void>;

  createPasswordResetToken(
    userId: string,
    tokenHash: string,
    expiresAt: Date
  ): Promise<void>;
  consumePasswordResetToken(tokenHash: string): Promise<string | null>;

  // Workspaces
  listWorkspaces(userId?: string): Promise<Workspace[]>;
  createWorkspace(
    name: string,
    accentColor?: string,
    ownerUserId?: string
  ): Promise<Workspace>;
  renameWorkspace(id: string, name: string): Promise<Workspace | null>;

  // Folders
  listFolders(workspaceId?: string, userId?: string): Promise<Folder[]>;
  createFolder(
    workspaceId: string,
    name: string,
    color?: string
  ): Promise<Folder | null>;
  updateFolder(
    id: string,
    patch: { name?: string; color?: string }
  ): Promise<Folder | null>;
  deleteFolder(id: string): Promise<boolean>;

  // Boards, RBAC & Documents
  listBoards(query?: ListBoardsQuery, userId?: string): Promise<BoardMetadata[]>;
  getBoardWithDocument(
    id: string,
    viewerRole?: BoardRole
  ): Promise<BoardWithDocument | null>;
  createBoard(input: CreateBoardInput): Promise<BoardWithDocument>;
  updateBoard(id: string, patch: UpdateBoardInput): Promise<BoardMetadata | null>;
  duplicateBoard(
    id: string,
    newOwnerId?: string | null
  ): Promise<BoardWithDocument | null>;
  deleteBoard(id: string): Promise<boolean>;
  saveBoardDocument(
    boardId: string,
    objects: Record<string, BoardObject>
  ): Promise<{ boardId: string; objectCount: number; updatedAt: string } | null>;

  // RBAC, Board Members & Share Links
  resolveBoardAccess(
    boardId: string,
    userId: string | null,
    shareToken?: string
  ): Promise<BoardAccessResult | null>;
  listBoardMembers(boardId: string): Promise<BoardMemberInfo[]>;
  upsertBoardMember(
    boardId: string,
    userId: string,
    role: BoardRole
  ): Promise<BoardMemberInfo | null>;
  removeBoardMember(boardId: string, userId: string): Promise<boolean>;
  listShareLinks(boardId: string): Promise<BoardShareLinkInfo[]>;
  createShareLink(
    boardId: string,
    input: { role: BoardRole; allowGuests: boolean; expiresAt?: string | null }
  ): Promise<BoardShareLinkInfo | null>;
  revokeShareLink(boardId: string, linkId: string): Promise<boolean>;

  // Yjs CRDT Persistence
  getBoardYjsState(boardId: string): Promise<Uint8Array | null>;
  saveBoardYjsState(
    boardId: string,
    state: Uint8Array,
    objectsMirror: Record<string, BoardObject>
  ): Promise<boolean>;

  // Assets
  createAsset(record: Omit<AssetRecord, 'createdAt'>): Promise<AssetRecord>;
  getAsset(id: string): Promise<AssetRecord | null>;

  // Comments & Reactions
  listComments(boardId: string, actorKey: string): Promise<BoardComment[]>;
  getCommentById(
    boardId: string,
    commentId: string,
    actorKey: string
  ): Promise<BoardComment | null>;
  createComment(
    boardId: string,
    input: {
      parentId?: string | null;
      authorId: string | null;
      authorName: string;
      authorColor: string;
      targetObjectId?: string | null;
      worldX: number;
      worldY: number;
      body: string;
    }
  ): Promise<BoardComment | null>;
  updateComment(
    boardId: string,
    commentId: string,
    patch: { body?: string; resolved?: boolean },
    actorKey: string
  ): Promise<BoardComment | null>;
  deleteComment(boardId: string, commentId: string): Promise<boolean>;
  toggleCommentReaction(
    boardId: string,
    commentId: string,
    emoji: string,
    actorKey: string
  ): Promise<BoardComment | null>;

  // Voting Sessions
  listVotingSessions(boardId: string, actorKey: string): Promise<VotingSessionInfo[]>;
  createVotingSession(
    boardId: string,
    input: {
      title: string;
      votesPerUser: number;
      isAnonymous: boolean;
      createdBy: string | null;
    },
    actorKey: string
  ): Promise<VotingSessionInfo | null>;
  castVote(
    boardId: string,
    sessionId: string,
    targetObjectId: string,
    actorKey: string,
    action: 'add' | 'remove' | 'toggle'
  ): Promise<
    | { ok: true; session: VotingSessionInfo; added: boolean }
    | { ok: false; code: 'NOT_FOUND' | 'SESSION_CLOSED' | 'VOTE_LIMIT_REACHED' }
  >;
  closeVotingSession(
    boardId: string,
    sessionId: string,
    actorKey: string
  ): Promise<VotingSessionInfo | null>;

  // Version History & Restoration
  listBoardVersions(boardId: string): Promise<BoardVersionSummary[]>;
  createBoardVersion(
    boardId: string,
    input: { label: string; createdByName: string }
  ): Promise<BoardVersionSummary | null>;
  restoreBoardVersion(
    boardId: string,
    versionId: string,
    restoredByName: string
  ): Promise<{
    restoredVersion: BoardVersionSummary;
    safetySnapshot: BoardVersionSummary | null;
    objects: Record<string, BoardObject>;
    updatedAt: string;
  } | null>;
}
