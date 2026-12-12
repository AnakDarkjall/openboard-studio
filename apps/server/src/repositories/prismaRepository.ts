import crypto from 'node:crypto';
import {
  BOARD_ROLE_RANK,
  type BoardComment,
  type BoardMemberInfo,
  type BoardMetadata,
  type BoardObject,
  type BoardRole,
  type BoardShareLinkInfo,
  type BoardVersionSummary,
  type CommentReactionInfo,
  type Folder,
  type TemplateId,
  type ThumbnailCardPreview,
  type UserProfile,
  type VotingSessionInfo,
  type Workspace,
} from '@openboard/shared';
import { PrismaClient, type Prisma } from '@prisma/client';
import {
  deriveInitials,
  generateOpaqueToken,
  hashPasswordSync,
} from '../auth/crypto';
import {
  buildTemplateDocumentObjects,
  createInitialSeedBundle,
  DEFAULT_OWNER,
  TEMPLATE_META_MAP,
} from '../seed/defaultSeed';
import { DEMO_USER_EMAIL, DEMO_USER_PASSWORD } from './sqliteRepository';
import type {
  AssetRecord,
  BoardAccessResult,
  BoardRepository,
  BoardWithDocument,
  CreateBoardInput,
  ListBoardsQuery,
  StoredUser,
  UpdateBoardInput,
} from './types';

function slugify(name: string): string {
  const base = name
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/(^-|-$)/g, '');
  return `${base || 'workspace'}-${crypto.randomUUID().slice(0, 4)}`;
}

export class PrismaPostgresRepository implements BoardRepository {
  readonly engine = 'postgresql' as const;
  private readonly prisma: PrismaClient;

  constructor(databaseUrl?: string) {
    this.prisma = new PrismaClient(
      databaseUrl ? { datasources: { db: { url: databaseUrl } } } : undefined
    );
  }

  private toStoredUser(u: {
    id: string;
    email: string;
    passwordHash: string;
    displayName: string;
    accentColor: string;
    avatarUrl: string | null;
    createdAt: Date;
  }): StoredUser {
    return {
      id: u.id,
      email: u.email,
      passwordHash: u.passwordHash,
      displayName: u.displayName,
      initials: deriveInitials(u.displayName),
      accentColor: u.accentColor,
      avatarUrl: u.avatarUrl,
      createdAt: u.createdAt.toISOString(),
    };
  }

  async init(): Promise<void> {
    await this.prisma.$connect();
    const userCount = await this.prisma.user.count();
    if (userCount === 0) {
      await this.prisma.user.create({
        data: {
          id: DEFAULT_OWNER.id,
          email: DEMO_USER_EMAIL,
          passwordHash: hashPasswordSync(DEMO_USER_PASSWORD),
          displayName: DEFAULT_OWNER.name,
          accentColor: DEFAULT_OWNER.color,
        },
      });
    }

    const wsCount = await this.prisma.workspace.count();
    if (wsCount === 0) {
      const seed = createInitialSeedBundle();
      for (const ws of seed.workspaces) {
        await this.prisma.workspace.create({
          data: {
            id: ws.id,
            name: ws.name,
            slug: ws.slug,
            accentColor: ws.accentColor,
            createdAt: new Date(ws.createdAt),
            members: {
              create: { userId: DEFAULT_OWNER.id, role: 'OWNER' },
            },
          },
        });
      }
      for (const f of seed.folders) {
        await this.prisma.folder.create({
          data: {
            id: f.id,
            workspaceId: f.workspaceId,
            name: f.name,
            color: f.color,
            createdAt: new Date(f.createdAt),
          },
        });
      }
      for (const { meta, document } of seed.boards) {
        await this.prisma.board.create({
          data: {
            id: meta.id,
            workspaceId: meta.workspaceId,
            folderId: meta.folderId,
            ownerId: DEFAULT_OWNER.id,
            title: meta.title,
            description: meta.description,
            templateId: meta.templateId,
            isFavorite: meta.isFavorite,
            thumbnailAccent: meta.thumbnailAccent,
            thumbnailBlocks: meta.thumbnailBlocks as unknown as Prisma.InputJsonValue,
            objectCount: meta.objectCount,
            documentJson: document.objects as unknown as Prisma.InputJsonValue,
            createdAt: new Date(meta.createdAt),
            updatedAt: new Date(meta.updatedAt),
            lastOpenedAt: new Date(meta.lastOpenedAt),
          },
        });
      }
    }
  }

  async close(): Promise<void> {
    await this.prisma.$disconnect();
  }

  // --- Auth & Users ---
  async createUser(input: {
    email: string;
    passwordHash: string;
    displayName: string;
    accentColor?: string;
  }): Promise<StoredUser> {
    const u = await this.prisma.user.create({
      data: {
        email: input.email.trim().toLowerCase(),
        passwordHash: input.passwordHash,
        displayName: input.displayName.trim(),
        accentColor: input.accentColor ?? '#4f46e5',
      },
    });
    await this.createWorkspace(`${u.displayName}'s Workspace`, u.accentColor, u.id);
    return this.toStoredUser(u);
  }

  async findUserByEmail(email: string): Promise<StoredUser | null> {
    const u = await this.prisma.user.findUnique({
      where: { email: email.trim().toLowerCase() },
    });
    return u ? this.toStoredUser(u) : null;
  }

  async findUserById(id: string): Promise<StoredUser | null> {
    const u = await this.prisma.user.findUnique({ where: { id } });
    return u ? this.toStoredUser(u) : null;
  }

  async updateUserProfile(
    userId: string,
    patch: { displayName?: string; accentColor?: string }
  ): Promise<UserProfile | null> {
    try {
      const u = await this.prisma.user.update({
        where: { id: userId },
        data: {
          ...(patch.displayName ? { displayName: patch.displayName.trim() } : {}),
          ...(patch.accentColor ? { accentColor: patch.accentColor } : {}),
        },
      });
      const { passwordHash: _omit, ...profile } = this.toStoredUser(u);
      return profile;
    } catch {
      return null;
    }
  }

  async updateUserPassword(userId: string, passwordHash: string): Promise<boolean> {
    try {
      await this.prisma.user.update({
        where: { id: userId },
        data: { passwordHash },
      });
      return true;
    } catch {
      return false;
    }
  }

  async createSession(
    userId: string,
    tokenHash: string,
    expiresAt: Date
  ): Promise<void> {
    await this.prisma.session.create({
      data: { userId, tokenHash, expiresAt },
    });
  }

  async findUserBySessionTokenHash(tokenHash: string): Promise<UserProfile | null> {
    const session = await this.prisma.session.findUnique({
      where: { tokenHash },
      include: { user: true },
    });
    if (!session || session.revokedAt || session.expiresAt <= new Date()) {
      return null;
    }
    const { passwordHash: _omit, ...profile } = this.toStoredUser(session.user);
    return profile;
  }

  async revokeSession(tokenHash: string): Promise<void> {
    await this.prisma.session.updateMany({
      where: { tokenHash, revokedAt: null },
      data: { revokedAt: new Date() },
    });
  }

  async revokeAllUserSessions(userId: string): Promise<void> {
    await this.prisma.session.updateMany({
      where: { userId, revokedAt: null },
      data: { revokedAt: new Date() },
    });
  }

  async createPasswordResetToken(
    userId: string,
    tokenHash: string,
    expiresAt: Date
  ): Promise<void> {
    await this.prisma.passwordResetToken.create({
      data: { userId, tokenHash, expiresAt },
    });
  }

  async consumePasswordResetToken(tokenHash: string): Promise<string | null> {
    const row = await this.prisma.passwordResetToken.findUnique({
      where: { tokenHash },
    });
    if (!row || row.usedAt || row.expiresAt <= new Date()) {
      return null;
    }
    await this.prisma.passwordResetToken.update({
      where: { id: row.id },
      data: { usedAt: new Date() },
    });
    return row.userId;
  }

  private toMetadata(
    b: {
      id: string;
      workspaceId: string;
      folderId: string | null;
      title: string;
      description: string;
      templateId: string;
      isFavorite: boolean;
      thumbnailAccent: string;
      thumbnailBlocks: Prisma.JsonValue;
      objectCount: number;
      createdAt: Date;
      updatedAt: Date;
      lastOpenedAt: Date;
    },
    role: BoardRole = 'OWNER'
  ): BoardMetadata {
    return {
      id: b.id,
      workspaceId: b.workspaceId,
      folderId: b.folderId,
      title: b.title,
      description: b.description,
      templateId: (b.templateId as TemplateId) || 'blank',
      isFavorite: b.isFavorite,
      role,
      objectCount: b.objectCount,
      collaborators: [DEFAULT_OWNER],
      thumbnailAccent: b.thumbnailAccent,
      thumbnailBlocks: Array.isArray(b.thumbnailBlocks)
        ? (b.thumbnailBlocks as unknown as ThumbnailCardPreview[])
        : [],
      createdAt: b.createdAt.toISOString(),
      updatedAt: b.updatedAt.toISOString(),
      lastOpenedAt: b.lastOpenedAt.toISOString(),
    };
  }

  async listWorkspaces(userId?: string): Promise<Workspace[]> {
    const rows = await this.prisma.workspace.findMany({
      where: userId
        ? {
            OR: [
              { members: { some: { userId } } },
              { boards: { some: { ownerId: userId } } },
              { boards: { some: { members: { some: { userId } } } } },
            ],
          }
        : undefined,
      orderBy: { createdAt: 'asc' },
    });
    return rows.map((w) => ({
      id: w.id,
      name: w.name,
      slug: w.slug,
      accentColor: w.accentColor,
      createdAt: w.createdAt.toISOString(),
    }));
  }

  async createWorkspace(
    name: string,
    accentColor = '#4f46e5',
    ownerUserId?: string
  ): Promise<Workspace> {
    const created = await this.prisma.workspace.create({
      data: {
        name: name.trim() || 'Untitled Workspace',
        slug: slugify(name),
        accentColor,
        ...(ownerUserId
          ? { members: { create: { userId: ownerUserId, role: 'OWNER' } } }
          : {}),
      },
    });
    return {
      id: created.id,
      name: created.name,
      slug: created.slug,
      accentColor: created.accentColor,
      createdAt: created.createdAt.toISOString(),
    };
  }

  async renameWorkspace(id: string, name: string): Promise<Workspace | null> {
    try {
      const updated = await this.prisma.workspace.update({
        where: { id },
        data: { name: name.trim() },
      });
      return {
        id: updated.id,
        name: updated.name,
        slug: updated.slug,
        accentColor: updated.accentColor,
        createdAt: updated.createdAt.toISOString(),
      };
    } catch {
      return null;
    }
  }

  async listFolders(workspaceId?: string, userId?: string): Promise<Folder[]> {
    const wsIds = userId
      ? (await this.listWorkspaces(userId)).map((w) => w.id)
      : null;
    const rows = await this.prisma.folder.findMany({
      where: {
        ...(workspaceId ? { workspaceId } : {}),
        ...(wsIds ? { workspaceId: { in: wsIds } } : {}),
      },
      orderBy: { createdAt: 'asc' },
    });
    return rows.map((f) => ({
      id: f.id,
      workspaceId: f.workspaceId,
      name: f.name,
      color: f.color,
      createdAt: f.createdAt.toISOString(),
    }));
  }

  async createFolder(
    workspaceId: string,
    name: string,
    color = '#4f46e5'
  ): Promise<Folder | null> {
    try {
      const f = await this.prisma.folder.create({
        data: { workspaceId, name: name.trim() || 'New Folder', color },
      });
      return {
        id: f.id,
        workspaceId: f.workspaceId,
        name: f.name,
        color: f.color,
        createdAt: f.createdAt.toISOString(),
      };
    } catch {
      return null;
    }
  }

  async updateFolder(
    id: string,
    patch: { name?: string; color?: string }
  ): Promise<Folder | null> {
    try {
      const f = await this.prisma.folder.update({
        where: { id },
        data: {
          ...(patch.name ? { name: patch.name.trim() } : {}),
          ...(patch.color ? { color: patch.color } : {}),
        },
      });
      return {
        id: f.id,
        workspaceId: f.workspaceId,
        name: f.name,
        color: f.color,
        createdAt: f.createdAt.toISOString(),
      };
    } catch {
      return null;
    }
  }

  async deleteFolder(id: string): Promise<boolean> {
    try {
      await this.prisma.folder.delete({ where: { id } });
      return true;
    } catch {
      return false;
    }
  }

  async listBoards(
    query: ListBoardsQuery = {},
    userId?: string
  ): Promise<BoardMetadata[]> {
    const where: Prisma.BoardWhereInput = {};
    if (query.workspaceId) where.workspaceId = query.workspaceId;
    if (query.folderId !== undefined && query.folderId !== null) {
      where.folderId = query.folderId;
    }
    if (query.filter === 'favorites') where.isFavorite = true;
    if (query.search?.trim()) {
      where.OR = [
        { title: { contains: query.search.trim(), mode: 'insensitive' } },
        { description: { contains: query.search.trim(), mode: 'insensitive' } },
      ];
    }
    if (userId) {
      where.AND = [
        {
          OR: [{ ownerId: userId }, { members: { some: { userId } } }],
        },
      ];
    }

    const orderBy: Prisma.BoardOrderByWithRelationInput =
      query.filter === 'recent' || query.sort === 'openedDesc'
        ? { lastOpenedAt: 'desc' }
        : query.sort === 'titleAsc'
          ? { title: 'asc' }
          : query.sort === 'createdDesc'
            ? { createdAt: 'desc' }
            : { updatedAt: 'desc' };

    const rows = await this.prisma.board.findMany({
      where,
      orderBy,
      include: { members: userId ? { where: { userId } } : false },
    });
    return rows.map((r) => {
      const role: BoardRole =
        !userId || r.ownerId === userId
          ? 'OWNER'
          : ((r.members?.[0]?.role as BoardRole | undefined) ?? 'VIEWER');
      return this.toMetadata(r, role);
    });
  }

  async getBoardWithDocument(
    id: string,
    viewerRole: BoardRole = 'OWNER'
  ): Promise<BoardWithDocument | null> {
    const row = await this.prisma.board.findUnique({ where: { id } });
    if (!row) return null;
    const objects =
      row.documentJson &&
      typeof row.documentJson === 'object' &&
      !Array.isArray(row.documentJson)
        ? (row.documentJson as unknown as Record<string, BoardObject>)
        : {};
    return {
      board: this.toMetadata(row, viewerRole),
      document: {
        boardId: row.id,
        schemaVersion: 1,
        objects,
        updatedAt: row.updatedAt.toISOString(),
      },
    };
  }

  async createBoard(input: CreateBoardInput): Promise<BoardWithDocument> {
    const templateId: TemplateId = input.templateId ?? 'blank';
    const tpl = TEMPLATE_META_MAP[templateId] ?? TEMPLATE_META_MAP.blank;
    const objects = input.initialObjects ?? buildTemplateDocumentObjects(templateId);

    const created = await this.prisma.board.create({
      data: {
        ...(input.id ? { id: input.id } : {}),
        workspaceId: input.workspaceId,
        ownerId: input.ownerId ?? DEFAULT_OWNER.id,
        folderId: input.folderId ?? null,
        title:
          input.title?.trim() ||
          (templateId === 'blank' ? 'Untitled Board' : tpl.name),
        description: input.description?.trim() ?? tpl.description,
        templateId,
        thumbnailAccent: tpl.accentColor,
        thumbnailBlocks: tpl.previewBlocks as unknown as Prisma.InputJsonValue,
        objectCount: Object.keys(objects).length,
        documentJson: objects as unknown as Prisma.InputJsonValue,
      },
    });
    return {
      board: this.toMetadata(created, 'OWNER'),
      document: {
        boardId: created.id,
        schemaVersion: 1,
        objects,
        updatedAt: created.updatedAt.toISOString(),
      },
    };
  }

  async updateBoard(
    id: string,
    patch: UpdateBoardInput
  ): Promise<BoardMetadata | null> {
    try {
      const updated = await this.prisma.board.update({
        where: { id },
        data: {
          ...(patch.title !== undefined
            ? { title: patch.title.trim() || 'Untitled Board' }
            : {}),
          ...(patch.description !== undefined
            ? { description: patch.description.trim() }
            : {}),
          ...(patch.folderId !== undefined ? { folderId: patch.folderId } : {}),
          ...(patch.isFavorite !== undefined ? { isFavorite: patch.isFavorite } : {}),
          ...(patch.lastOpenedAt !== undefined
            ? { lastOpenedAt: new Date(patch.lastOpenedAt) }
            : {}),
        },
      });
      return this.toMetadata(updated);
    } catch {
      return null;
    }
  }

  async duplicateBoard(
    id: string,
    newOwnerId?: string | null
  ): Promise<BoardWithDocument | null> {
    const src = await this.getBoardWithDocument(id);
    if (!src) return null;
    return this.createBoard({
      workspaceId: src.board.workspaceId,
      ownerId: newOwnerId ?? DEFAULT_OWNER.id,
      folderId: src.board.folderId,
      title: `${src.board.title} (Copy)`,
      description: src.board.description,
      templateId: src.board.templateId,
      initialObjects: src.document.objects,
    });
  }

  async deleteBoard(id: string): Promise<boolean> {
    try {
      await this.prisma.board.delete({ where: { id } });
      return true;
    } catch {
      return false;
    }
  }

  async saveBoardDocument(
    boardId: string,
    objects: Record<string, BoardObject>
  ): Promise<{ boardId: string; objectCount: number; updatedAt: string } | null> {
    try {
      const objectCount = Object.keys(objects).length;
      const updated = await this.prisma.board.update({
        where: { id: boardId },
        data: {
          documentJson: objects as unknown as Prisma.InputJsonValue,
          objectCount,
        },
      });
      return {
        boardId: updated.id,
        objectCount: updated.objectCount,
        updatedAt: updated.updatedAt.toISOString(),
      };
    } catch {
      return null;
    }
  }

  // --- RBAC, Members & Share Links ---
  async resolveBoardAccess(
    boardId: string,
    userId: string | null,
    shareToken?: string
  ): Promise<BoardAccessResult | null> {
    const board = await this.prisma.board.findUnique({
      where: { id: boardId },
      select: { id: true, ownerId: true },
    });
    if (!board) return null;

    let bestRole: BoardRole | null = null;
    let isGuest = false;

    if (userId) {
      if (board.ownerId === userId) {
        return { role: 'OWNER', isGuest: false };
      }
      const member = await this.prisma.boardMember.findUnique({
        where: { boardId_userId: { boardId, userId } },
      });
      if (member) {
        bestRole = member.role as BoardRole;
      }
    }

    if (shareToken) {
      const link = await this.prisma.boardShareLink.findUnique({
        where: { token: shareToken },
      });
      const valid =
        link &&
        link.boardId === boardId &&
        !link.revokedAt &&
        (!link.expiresAt || link.expiresAt > new Date()) &&
        (userId !== null || link.allowGuests);

      if (valid && link) {
        const linkRole = link.role as BoardRole;
        if (!bestRole || BOARD_ROLE_RANK[linkRole] > BOARD_ROLE_RANK[bestRole]) {
          bestRole = linkRole;
          isGuest = userId === null;
        }
      }
    }

    return bestRole ? { role: bestRole, isGuest } : null;
  }

  async listBoardMembers(boardId: string): Promise<BoardMemberInfo[]> {
    const board = await this.prisma.board.findUnique({
      where: { id: boardId },
      include: {
        owner: true,
        members: { include: { user: true }, orderBy: { createdAt: 'asc' } },
      },
    });
    if (!board) return [];
    const list: BoardMemberInfo[] = [];
    if (board.owner) {
      list.push({
        boardId,
        userId: board.owner.id,
        email: board.owner.email,
        displayName: board.owner.displayName,
        initials: deriveInitials(board.owner.displayName),
        accentColor: board.owner.accentColor,
        role: 'OWNER',
        createdAt: board.createdAt.toISOString(),
      });
    }
    for (const m of board.members) {
      if (m.userId === board.ownerId) continue;
      list.push({
        boardId,
        userId: m.userId,
        email: m.user.email,
        displayName: m.user.displayName,
        initials: deriveInitials(m.user.displayName),
        accentColor: m.user.accentColor,
        role: m.role as BoardRole,
        createdAt: m.createdAt.toISOString(),
      });
    }
    return list;
  }

  async upsertBoardMember(
    boardId: string,
    userId: string,
    role: BoardRole
  ): Promise<BoardMemberInfo | null> {
    const user = await this.findUserById(userId);
    const board = await this.prisma.board.findUnique({
      where: { id: boardId },
      select: { ownerId: true },
    });
    if (!user || !board || board.ownerId === userId) return null;

    const m = await this.prisma.boardMember.upsert({
      where: { boardId_userId: { boardId, userId } },
      create: { boardId, userId, role },
      update: { role },
    });
    return {
      boardId,
      userId,
      email: user.email,
      displayName: user.displayName,
      initials: user.initials,
      accentColor: user.accentColor,
      role: m.role as BoardRole,
      createdAt: m.createdAt.toISOString(),
    };
  }

  async removeBoardMember(boardId: string, userId: string): Promise<boolean> {
    try {
      await this.prisma.boardMember.delete({
        where: { boardId_userId: { boardId, userId } },
      });
      return true;
    } catch {
      return false;
    }
  }

  async listShareLinks(boardId: string): Promise<BoardShareLinkInfo[]> {
    const links = await this.prisma.boardShareLink.findMany({
      where: { boardId, revokedAt: null },
      orderBy: { createdAt: 'desc' },
    });
    return links.map((l) => ({
      id: l.id,
      boardId: l.boardId,
      token: l.token,
      role: l.role as BoardRole,
      allowGuests: l.allowGuests,
      expiresAt: l.expiresAt?.toISOString() ?? null,
      createdAt: l.createdAt.toISOString(),
    }));
  }

  async createShareLink(
    boardId: string,
    input: { role: BoardRole; allowGuests: boolean; expiresAt?: string | null }
  ): Promise<BoardShareLinkInfo | null> {
    try {
      const l = await this.prisma.boardShareLink.create({
        data: {
          boardId,
          token: generateOpaqueToken(24),
          role: input.role,
          allowGuests: input.allowGuests,
          expiresAt: input.expiresAt ? new Date(input.expiresAt) : null,
        },
      });
      return {
        id: l.id,
        boardId: l.boardId,
        token: l.token,
        role: l.role as BoardRole,
        allowGuests: l.allowGuests,
        expiresAt: l.expiresAt?.toISOString() ?? null,
        createdAt: l.createdAt.toISOString(),
      };
    } catch {
      return null;
    }
  }

  async revokeShareLink(boardId: string, linkId: string): Promise<boolean> {
    const res = await this.prisma.boardShareLink.updateMany({
      where: { id: linkId, boardId, revokedAt: null },
      data: { revokedAt: new Date() },
    });
    return res.count > 0;
  }

  // --- Yjs CRDT Persistence ---
  async getBoardYjsState(boardId: string): Promise<Uint8Array | null> {
    const b = await this.prisma.board.findUnique({
      where: { id: boardId },
      select: { yjsState: true },
    });
    if (!b?.yjsState) return null;
    return new Uint8Array(b.yjsState);
  }

  async saveBoardYjsState(
    boardId: string,
    state: Uint8Array,
    objectsMirror: Record<string, BoardObject>
  ): Promise<boolean> {
    try {
      await this.prisma.board.update({
        where: { id: boardId },
        data: {
          yjsState: Buffer.from(state),
          documentJson: objectsMirror as unknown as Prisma.InputJsonValue,
          objectCount: Object.keys(objectsMirror).length,
        },
      });
      return true;
    } catch {
      return false;
    }
  }

  // --- Assets ---
  async createAsset(record: Omit<AssetRecord, 'createdAt'>): Promise<AssetRecord> {
    const a = await this.prisma.asset.create({
      data: {
        id: record.id,
        boardId: record.boardId,
        storageKey: record.storageKey,
        fileName: record.fileName,
        mimeType: record.mimeType,
        byteSize: record.byteSize,
      },
    });
    return {
      id: a.id,
      boardId: a.boardId,
      storageKey: a.storageKey,
      fileName: a.fileName,
      mimeType: a.mimeType,
      byteSize: a.byteSize,
      createdAt: a.createdAt.toISOString(),
    };
  }

  async getAsset(id: string): Promise<AssetRecord | null> {
    const a = await this.prisma.asset.findUnique({ where: { id } });
    if (!a) return null;
    return {
      id: a.id,
      boardId: a.boardId,
      storageKey: a.storageKey,
      fileName: a.fileName,
      mimeType: a.mimeType,
      byteSize: a.byteSize,
      createdAt: a.createdAt.toISOString(),
    };
  }

  // --- Comments & Reactions ---
  private mapPrismaComment(
    c: {
      id: string;
      boardId: string;
      parentId: string | null;
      authorId: string | null;
      authorName: string;
      authorColor: string;
      targetObjectId: string | null;
      worldX: number;
      worldY: number;
      body: string;
      resolvedAt: Date | null;
      createdAt: Date;
      updatedAt: Date;
      reactions: Array<{ emoji: string; actorKey: string }>;
    },
    actorKey: string
  ): BoardComment {
    const grouped = new Map<string, string[]>();
    for (const r of c.reactions) {
      const list = grouped.get(r.emoji) ?? [];
      list.push(r.actorKey);
      grouped.set(r.emoji, list);
    }
    const reactions: CommentReactionInfo[] = Array.from(grouped.entries()).map(
      ([emoji, userIds]) => ({
        emoji,
        count: userIds.length,
        reactedByMe: userIds.includes(actorKey),
        userIds,
      })
    );
    return {
      id: c.id,
      boardId: c.boardId,
      parentId: c.parentId,
      authorId: c.authorId,
      authorName: c.authorName,
      authorInitials: deriveInitials(c.authorName),
      authorColor: c.authorColor,
      targetObjectId: c.targetObjectId,
      worldX: c.worldX,
      worldY: c.worldY,
      body: c.body,
      resolvedAt: c.resolvedAt?.toISOString() ?? null,
      reactions,
      createdAt: c.createdAt.toISOString(),
      updatedAt: c.updatedAt.toISOString(),
    };
  }

  async listComments(boardId: string, actorKey: string): Promise<BoardComment[]> {
    const rows = await this.prisma.comment.findMany({
      where: { boardId },
      include: { reactions: { orderBy: { createdAt: 'asc' } } },
      orderBy: { createdAt: 'asc' },
    });
    return rows.map((c) => this.mapPrismaComment(c, actorKey));
  }

  async getCommentById(
    boardId: string,
    commentId: string,
    actorKey: string
  ): Promise<BoardComment | null> {
    const c = await this.prisma.comment.findFirst({
      where: { id: commentId, boardId },
      include: { reactions: { orderBy: { createdAt: 'asc' } } },
    });
    return c ? this.mapPrismaComment(c, actorKey) : null;
  }

  async createComment(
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
  ): Promise<BoardComment | null> {
    try {
      const c = await this.prisma.comment.create({
        data: {
          boardId,
          parentId: input.parentId ?? null,
          authorId: input.authorId,
          authorName: input.authorName,
          authorColor: input.authorColor,
          targetObjectId: input.targetObjectId ?? null,
          worldX: input.worldX,
          worldY: input.worldY,
          body: input.body.trim(),
        },
        include: { reactions: true },
      });
      return this.mapPrismaComment(c, input.authorId ?? input.authorName);
    } catch {
      return null;
    }
  }

  async updateComment(
    boardId: string,
    commentId: string,
    patch: { body?: string; resolved?: boolean },
    actorKey: string
  ): Promise<BoardComment | null> {
    const existing = await this.prisma.comment.findFirst({
      where: { id: commentId, boardId },
    });
    if (!existing) return null;

    const c = await this.prisma.comment.update({
      where: { id: commentId },
      data: {
        ...(patch.body !== undefined
          ? { body: patch.body.trim() || existing.body }
          : {}),
        ...(patch.resolved !== undefined
          ? { resolvedAt: patch.resolved ? new Date() : null }
          : {}),
      },
      include: { reactions: { orderBy: { createdAt: 'asc' } } },
    });
    return this.mapPrismaComment(c, actorKey);
  }

  async deleteComment(boardId: string, commentId: string): Promise<boolean> {
    const res = await this.prisma.comment.deleteMany({
      where: {
        boardId,
        OR: [{ id: commentId }, { parentId: commentId }],
      },
    });
    return res.count > 0;
  }

  async toggleCommentReaction(
    boardId: string,
    commentId: string,
    emoji: string,
    actorKey: string
  ): Promise<BoardComment | null> {
    const existing = await this.prisma.comment.findFirst({
      where: { id: commentId, boardId },
      select: { id: true },
    });
    if (!existing) return null;

    const found = await this.prisma.commentReaction.findUnique({
      where: { commentId_actorKey_emoji: { commentId, actorKey, emoji } },
    });

    if (found) {
      await this.prisma.commentReaction.delete({
        where: { commentId_actorKey_emoji: { commentId, actorKey, emoji } },
      });
    } else {
      await this.prisma.commentReaction.create({
        data: { commentId, actorKey, emoji },
      });
    }
    return this.getCommentById(boardId, commentId, actorKey);
  }

  // --- Voting Sessions ---
  private mapPrismaVotingSession(
    s: {
      id: string;
      boardId: string;
      createdBy: string | null;
      title: string;
      votesPerUser: number;
      isAnonymous: boolean;
      status: string;
      closedAt: Date | null;
      createdAt: Date;
      votes: Array<{ actorKey: string; targetObjectId: string }>;
    },
    actorKey: string
  ): VotingSessionInfo {
    const tallies: Record<string, number> = {};
    const myVotes: Record<string, number> = {};
    let myTotalVotes = 0;

    for (const v of s.votes) {
      tallies[v.targetObjectId] = (tallies[v.targetObjectId] ?? 0) + 1;
      if (v.actorKey === actorKey) {
        myVotes[v.targetObjectId] = (myVotes[v.targetObjectId] ?? 0) + 1;
        myTotalVotes += 1;
      }
    }

    return {
      id: s.id,
      boardId: s.boardId,
      title: s.title,
      votesPerUser: s.votesPerUser,
      isAnonymous: s.isAnonymous,
      status: s.status === 'closed' ? 'closed' : 'active',
      createdBy: s.createdBy,
      createdAt: s.createdAt.toISOString(),
      closedAt: s.closedAt?.toISOString() ?? null,
      tallies,
      myVotes,
      myTotalVotes,
      totalVotes: s.votes.length,
    };
  }

  async listVotingSessions(
    boardId: string,
    actorKey: string
  ): Promise<VotingSessionInfo[]> {
    const sessions = await this.prisma.votingSession.findMany({
      where: { boardId },
      include: { votes: true },
      orderBy: { createdAt: 'desc' },
      take: 20,
    });
    return sessions.map((s) => this.mapPrismaVotingSession(s, actorKey));
  }

  async createVotingSession(
    boardId: string,
    input: {
      title: string;
      votesPerUser: number;
      isAnonymous: boolean;
      createdBy: string | null;
    },
    actorKey: string
  ): Promise<VotingSessionInfo | null> {
    try {
      await this.prisma.votingSession.updateMany({
        where: { boardId, status: 'active' },
        data: { status: 'closed', closedAt: new Date() },
      });

      const created = await this.prisma.votingSession.create({
        data: {
          boardId,
          createdBy: input.createdBy,
          title: input.title.trim() || 'Team Voting',
          votesPerUser: Math.max(1, Math.min(20, Math.round(input.votesPerUser))),
          isAnonymous: input.isAnonymous,
          status: 'active',
        },
        include: { votes: true },
      });
      return this.mapPrismaVotingSession(created, actorKey);
    } catch {
      return null;
    }
  }

  async castVote(
    boardId: string,
    sessionId: string,
    targetObjectId: string,
    actorKey: string,
    action: 'add' | 'remove' | 'toggle'
  ): Promise<
    | { ok: true; session: VotingSessionInfo; added: boolean }
    | { ok: false; code: 'NOT_FOUND' | 'SESSION_CLOSED' | 'VOTE_LIMIT_REACHED' }
  > {
    const session = await this.prisma.votingSession.findFirst({
      where: { id: sessionId, boardId },
      include: { votes: true },
    });
    if (!session) return { ok: false, code: 'NOT_FOUND' };
    if (session.status !== 'active') return { ok: false, code: 'SESSION_CLOSED' };

    const existingOnTarget = session.votes.find(
      (v) => v.actorKey === actorKey && v.targetObjectId === targetObjectId
    );
    const shouldRemove =
      action === 'remove' || (action === 'toggle' && Boolean(existingOnTarget));

    if (shouldRemove) {
      if (existingOnTarget) {
        await this.prisma.vote.delete({ where: { id: existingOnTarget.id } });
      }
      const updated = await this.prisma.votingSession.findUniqueOrThrow({
        where: { id: sessionId },
        include: { votes: true },
      });
      return {
        ok: true,
        session: this.mapPrismaVotingSession(updated, actorKey),
        added: false,
      };
    }

    const totalMine = session.votes.filter((v) => v.actorKey === actorKey).length;
    if (totalMine >= session.votesPerUser) {
      return { ok: false, code: 'VOTE_LIMIT_REACHED' };
    }

    await this.prisma.vote.create({
      data: { sessionId, actorKey, targetObjectId },
    });
    const updated = await this.prisma.votingSession.findUniqueOrThrow({
      where: { id: sessionId },
      include: { votes: true },
    });
    return {
      ok: true,
      session: this.mapPrismaVotingSession(updated, actorKey),
      added: true,
    };
  }

  async closeVotingSession(
    boardId: string,
    sessionId: string,
    actorKey: string
  ): Promise<VotingSessionInfo | null> {
    const existing = await this.prisma.votingSession.findFirst({
      where: { id: sessionId, boardId },
    });
    if (!existing) return null;

    const updated = await this.prisma.votingSession.update({
      where: { id: sessionId },
      data: { status: 'closed', closedAt: existing.closedAt ?? new Date() },
      include: { votes: true },
    });
    return this.mapPrismaVotingSession(updated, actorKey);
  }

  // --- Version History & Restoration ---
  async listBoardVersions(boardId: string): Promise<BoardVersionSummary[]> {
    const rows = await this.prisma.boardSnapshot.findMany({
      where: { boardId },
      orderBy: { version: 'desc' },
      take: 50,
    });
    return rows.map((r) => ({
      id: r.id,
      boardId: r.boardId,
      version: r.version,
      label: r.label ?? `Version ${r.version}`,
      createdByName: r.createdByName,
      objectCount: r.objectCount,
      createdAt: r.createdAt.toISOString(),
    }));
  }

  async createBoardVersion(
    boardId: string,
    input: { label: string; createdByName: string }
  ): Promise<BoardVersionSummary | null> {
    const board = await this.prisma.board.findUnique({
      where: { id: boardId },
      select: { documentJson: true, objectCount: true },
    });
    if (!board) return null;

    const latest = await this.prisma.boardSnapshot.findFirst({
      where: { boardId },
      orderBy: { version: 'desc' },
      select: { version: true },
    });
    const nextVersion = (latest?.version ?? 0) + 1;
    const label = input.label.trim() || `Version ${nextVersion}`;
    const docObj =
      board.documentJson && typeof board.documentJson === 'object'
        ? (board.documentJson as unknown as Record<string, BoardObject>)
        : {};
    const objectCount = Object.keys(docObj).length;

    const created = await this.prisma.boardSnapshot.create({
      data: {
        boardId,
        version: nextVersion,
        label,
        createdByName: input.createdByName,
        objectCount,
        jsonBackup: docObj as unknown as Prisma.InputJsonValue,
      },
    });
    return {
      id: created.id,
      boardId: created.boardId,
      version: created.version,
      label: created.label ?? label,
      createdByName: created.createdByName,
      objectCount: created.objectCount,
      createdAt: created.createdAt.toISOString(),
    };
  }

  async restoreBoardVersion(
    boardId: string,
    versionId: string,
    restoredByName: string
  ): Promise<{
    restoredVersion: BoardVersionSummary;
    safetySnapshot: BoardVersionSummary | null;
    objects: Record<string, BoardObject>;
    updatedAt: string;
  } | null> {
    const snap = await this.prisma.boardSnapshot.findFirst({
      where: { id: versionId, boardId },
    });
    if (!snap) return null;

    const safetySnapshot = await this.createBoardVersion(boardId, {
      label: `Auto-backup before restoring v${snap.version}`,
      createdByName: restoredByName,
    });

    const objects =
      snap.jsonBackup && typeof snap.jsonBackup === 'object'
        ? (snap.jsonBackup as unknown as Record<string, BoardObject>)
        : {};
    const objectCount = Object.keys(objects).length;

    const updated = await this.prisma.board.update({
      where: { id: boardId },
      data: {
        documentJson: objects as unknown as Prisma.InputJsonValue,
        objectCount,
        yjsState: null,
      },
      select: { updatedAt: true },
    });

    return {
      restoredVersion: {
        id: snap.id,
        boardId: snap.boardId,
        version: snap.version,
        label: snap.label ?? `Version ${snap.version}`,
        createdByName: snap.createdByName,
        objectCount,
        createdAt: snap.createdAt.toISOString(),
      },
      safetySnapshot,
      objects,
      updatedAt: updated.updatedAt.toISOString(),
    };
  }
}
