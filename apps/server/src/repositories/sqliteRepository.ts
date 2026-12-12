import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import {
  BOARD_ROLE_RANK,
  type BoardComment,
  type BoardDocument,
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

export const DEMO_USER_EMAIL = 'alex@openboard.local';
export const DEMO_USER_PASSWORD = 'OpenBoard123!';

function makeId(prefix: string): string {
  return `${prefix}-${crypto.randomUUID().slice(0, 8)}`;
}

function slugify(name: string): string {
  const base = name
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/(^-|-$)/g, '');
  return `${base || 'workspace'}-${crypto.randomUUID().slice(0, 4)}`;
}

interface BoardRow {
  id: string;
  workspace_id: string;
  folder_id: string | null;
  owner_id: string | null;
  title: string;
  description: string;
  template_id: string;
  is_favorite: number;
  thumbnail_accent: string;
  thumbnail_blocks_json: string;
  object_count: number;
  document_json: string;
  created_at: string;
  updated_at: string;
  last_opened_at: string;
}

interface UserRow {
  id: string;
  email: string;
  password_hash: string;
  display_name: string;
  accent_color: string;
  avatar_url: string | null;
  created_at: string;
}

export class SqliteBoardRepository implements BoardRepository {
  readonly engine = 'sqlite' as const;
  private db: DatabaseSync | null = null;
  private readonly dbPath: string;

  constructor(dbPath: string) {
    this.dbPath = dbPath;
  }

  private getDb(): DatabaseSync {
    if (!this.db) {
      throw new Error('SQLite repository is not initialized');
    }
    return this.db;
  }

  private userRowToStored(row: UserRow): StoredUser {
    return {
      id: row.id,
      email: row.email,
      passwordHash: row.password_hash,
      displayName: row.display_name,
      initials: deriveInitials(row.display_name),
      accentColor: row.accent_color,
      avatarUrl: row.avatar_url,
      createdAt: row.created_at,
    };
  }

  private userRowToProfile(row: UserRow): UserProfile {
    const stored = this.userRowToStored(row);
    const { passwordHash: _omit, ...profile } = stored;
    return profile;
  }

  async init(): Promise<void> {
    if (this.dbPath !== ':memory:') {
      fs.mkdirSync(path.dirname(path.resolve(this.dbPath)), { recursive: true });
    }
    this.db = new DatabaseSync(this.dbPath);
    this.db.exec('PRAGMA foreign_keys = ON;');
    if (this.dbPath !== ':memory:') {
      this.db.exec('PRAGMA journal_mode = WAL;');
    }

    this.db.exec(`
      CREATE TABLE IF NOT EXISTS users (
        id TEXT PRIMARY KEY,
        email TEXT NOT NULL UNIQUE,
        password_hash TEXT NOT NULL,
        display_name TEXT NOT NULL,
        accent_color TEXT NOT NULL DEFAULT '#4f46e5',
        avatar_url TEXT NULL,
        created_at TEXT NOT NULL
      );

      CREATE TABLE IF NOT EXISTS sessions (
        id TEXT PRIMARY KEY,
        user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        token_hash TEXT NOT NULL UNIQUE,
        expires_at TEXT NOT NULL,
        revoked_at TEXT NULL,
        created_at TEXT NOT NULL
      );

      CREATE TABLE IF NOT EXISTS password_reset_tokens (
        id TEXT PRIMARY KEY,
        user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        token_hash TEXT NOT NULL UNIQUE,
        expires_at TEXT NOT NULL,
        used_at TEXT NULL,
        created_at TEXT NOT NULL
      );

      CREATE TABLE IF NOT EXISTS workspaces (
        id TEXT PRIMARY KEY,
        name TEXT NOT NULL,
        slug TEXT NOT NULL UNIQUE,
        accent_color TEXT NOT NULL,
        created_at TEXT NOT NULL
      );

      CREATE TABLE IF NOT EXISTS workspace_members (
        workspace_id TEXT NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
        user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        role TEXT NOT NULL DEFAULT 'OWNER',
        joined_at TEXT NOT NULL,
        PRIMARY KEY (workspace_id, user_id)
      );

      CREATE TABLE IF NOT EXISTS folders (
        id TEXT PRIMARY KEY,
        workspace_id TEXT NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
        name TEXT NOT NULL,
        color TEXT NOT NULL,
        created_at TEXT NOT NULL
      );

      CREATE TABLE IF NOT EXISTS boards (
        id TEXT PRIMARY KEY,
        workspace_id TEXT NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
        folder_id TEXT NULL REFERENCES folders(id) ON DELETE SET NULL,
        owner_id TEXT NULL REFERENCES users(id) ON DELETE SET NULL,
        title TEXT NOT NULL,
        description TEXT NOT NULL DEFAULT '',
        template_id TEXT NOT NULL DEFAULT 'blank',
        is_favorite INTEGER NOT NULL DEFAULT 0,
        thumbnail_accent TEXT NOT NULL DEFAULT '#4f46e5',
        thumbnail_blocks_json TEXT NOT NULL DEFAULT '[]',
        object_count INTEGER NOT NULL DEFAULT 0,
        document_json TEXT NOT NULL DEFAULT '{}',
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL,
        last_opened_at TEXT NOT NULL
      );

      CREATE TABLE IF NOT EXISTS board_members (
        board_id TEXT NOT NULL REFERENCES boards(id) ON DELETE CASCADE,
        user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        role TEXT NOT NULL,
        created_at TEXT NOT NULL,
        PRIMARY KEY (board_id, user_id)
      );

      CREATE TABLE IF NOT EXISTS board_share_links (
        id TEXT PRIMARY KEY,
        board_id TEXT NOT NULL REFERENCES boards(id) ON DELETE CASCADE,
        token TEXT NOT NULL UNIQUE,
        role TEXT NOT NULL,
        allow_guests INTEGER NOT NULL DEFAULT 1,
        expires_at TEXT NULL,
        revoked_at TEXT NULL,
        created_at TEXT NOT NULL
      );

      CREATE TABLE IF NOT EXISTS board_yjs_states (
        board_id TEXT PRIMARY KEY REFERENCES boards(id) ON DELETE CASCADE,
        yjs_state BLOB NOT NULL,
        updated_at TEXT NOT NULL
      );

      CREATE TABLE IF NOT EXISTS assets (
        id TEXT PRIMARY KEY,
        board_id TEXT NOT NULL REFERENCES boards(id) ON DELETE CASCADE,
        storage_key TEXT NOT NULL UNIQUE,
        file_name TEXT NOT NULL,
        mime_type TEXT NOT NULL,
        byte_size INTEGER NOT NULL,
        created_at TEXT NOT NULL
      );

      CREATE TABLE IF NOT EXISTS comments (
        id TEXT PRIMARY KEY,
        board_id TEXT NOT NULL REFERENCES boards(id) ON DELETE CASCADE,
        parent_id TEXT NULL,
        author_id TEXT NULL,
        author_name TEXT NOT NULL,
        author_color TEXT NOT NULL DEFAULT '#4f46e5',
        target_object_id TEXT NULL,
        world_x REAL NOT NULL,
        world_y REAL NOT NULL,
        body TEXT NOT NULL,
        resolved_at TEXT NULL,
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL
      );

      CREATE TABLE IF NOT EXISTS comment_reactions (
        comment_id TEXT NOT NULL REFERENCES comments(id) ON DELETE CASCADE,
        actor_key TEXT NOT NULL,
        emoji TEXT NOT NULL,
        created_at TEXT NOT NULL,
        PRIMARY KEY (comment_id, actor_key, emoji)
      );

      CREATE TABLE IF NOT EXISTS voting_sessions (
        id TEXT PRIMARY KEY,
        board_id TEXT NOT NULL REFERENCES boards(id) ON DELETE CASCADE,
        created_by TEXT NULL,
        title TEXT NOT NULL,
        votes_per_user INTEGER NOT NULL DEFAULT 3,
        is_anonymous INTEGER NOT NULL DEFAULT 0,
        status TEXT NOT NULL DEFAULT 'active',
        closed_at TEXT NULL,
        created_at TEXT NOT NULL
      );

      CREATE TABLE IF NOT EXISTS votes (
        id TEXT PRIMARY KEY,
        session_id TEXT NOT NULL REFERENCES voting_sessions(id) ON DELETE CASCADE,
        actor_key TEXT NOT NULL,
        target_object_id TEXT NOT NULL,
        created_at TEXT NOT NULL
      );

      CREATE TABLE IF NOT EXISTS board_snapshots (
        id TEXT PRIMARY KEY,
        board_id TEXT NOT NULL REFERENCES boards(id) ON DELETE CASCADE,
        version INTEGER NOT NULL,
        label TEXT NOT NULL,
        created_by_name TEXT NOT NULL DEFAULT 'System',
        object_count INTEGER NOT NULL DEFAULT 0,
        json_backup TEXT NOT NULL,
        created_at TEXT NOT NULL
      );

      CREATE INDEX IF NOT EXISTS idx_sessions_user ON sessions(user_id);
      CREATE INDEX IF NOT EXISTS idx_folders_workspace ON folders(workspace_id);
      CREATE INDEX IF NOT EXISTS idx_boards_workspace_updated ON boards(workspace_id, updated_at DESC);
      CREATE INDEX IF NOT EXISTS idx_board_members_user ON board_members(user_id);
      CREATE INDEX IF NOT EXISTS idx_share_links_board ON board_share_links(board_id);
      CREATE INDEX IF NOT EXISTS idx_assets_board ON assets(board_id);
      CREATE INDEX IF NOT EXISTS idx_comments_board ON comments(board_id, created_at ASC);
      CREATE INDEX IF NOT EXISTS idx_voting_board ON voting_sessions(board_id, created_at DESC);
      CREATE INDEX IF NOT EXISTS idx_votes_session ON votes(session_id, actor_key);
      CREATE INDEX IF NOT EXISTS idx_snapshots_board ON board_snapshots(board_id, version DESC);
    `);

    // Forward-migrate Phase 3 SQLite DB if `owner_id` column didn't exist yet
    const cols = this.db.prepare('PRAGMA table_info(boards)').all() as Array<{
      name: string;
    }>;
    if (!cols.some((c) => c.name === 'owner_id')) {
      this.db.exec('ALTER TABLE boards ADD COLUMN owner_id TEXT NULL;');
    }

    // Ensure default demo owner account exists
    const userCount = this.db
      .prepare('SELECT COUNT(*) as cnt FROM users')
      .get() as { cnt: number };
    if (userCount.cnt === 0) {
      const now = new Date().toISOString();
      this.db
        .prepare(
          'INSERT INTO users (id, email, password_hash, display_name, accent_color, avatar_url, created_at) VALUES (?, ?, ?, ?, ?, NULL, ?)'
        )
        .run(
          DEFAULT_OWNER.id,
          DEMO_USER_EMAIL,
          hashPasswordSync(DEMO_USER_PASSWORD),
          DEFAULT_OWNER.name,
          DEFAULT_OWNER.color,
          now
        );
    }

    const wsCount = this.db
      .prepare('SELECT COUNT(*) as cnt FROM workspaces')
      .get() as { cnt: number };
    if (wsCount.cnt === 0) {
      this.seedDefaults();
    }

    // Ensure existing workspaces & boards from Phase 3 are owned by default user
    const now = new Date().toISOString();
    this.db
      .prepare('UPDATE boards SET owner_id = ? WHERE owner_id IS NULL')
      .run(DEFAULT_OWNER.id);

    const allWs = this.db
      .prepare('SELECT id FROM workspaces')
      .all() as Array<{ id: string }>;
    const insertWsMember = this.db.prepare(
      'INSERT OR IGNORE INTO workspace_members (workspace_id, user_id, role, joined_at) VALUES (?, ?, ?, ?)'
    );
    for (const ws of allWs) {
      insertWsMember.run(ws.id, DEFAULT_OWNER.id, 'OWNER', now);
    }
  }

  private seedDefaults(): void {
    const db = this.getDb();
    const seed = createInitialSeedBundle();

    const insertWs = db.prepare(
      'INSERT INTO workspaces (id, name, slug, accent_color, created_at) VALUES (?, ?, ?, ?, ?)'
    );
    const insertWsMember = db.prepare(
      'INSERT OR IGNORE INTO workspace_members (workspace_id, user_id, role, joined_at) VALUES (?, ?, ?, ?)'
    );
    for (const ws of seed.workspaces) {
      insertWs.run(ws.id, ws.name, ws.slug, ws.accentColor, ws.createdAt);
      insertWsMember.run(ws.id, DEFAULT_OWNER.id, 'OWNER', ws.createdAt);
    }

    const insertFolder = db.prepare(
      'INSERT INTO folders (id, workspace_id, name, color, created_at) VALUES (?, ?, ?, ?, ?)'
    );
    for (const f of seed.folders) {
      insertFolder.run(f.id, f.workspaceId, f.name, f.color, f.createdAt);
    }

    const insertBoard = db.prepare(`
      INSERT INTO boards (
        id, workspace_id, folder_id, owner_id, title, description, template_id,
        is_favorite, thumbnail_accent, thumbnail_blocks_json, object_count,
        document_json, created_at, updated_at, last_opened_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `);

    for (const { meta, document } of seed.boards) {
      insertBoard.run(
        meta.id,
        meta.workspaceId,
        meta.folderId,
        DEFAULT_OWNER.id,
        meta.title,
        meta.description,
        meta.templateId,
        meta.isFavorite ? 1 : 0,
        meta.thumbnailAccent,
        JSON.stringify(meta.thumbnailBlocks),
        meta.objectCount,
        JSON.stringify(document.objects),
        meta.createdAt,
        meta.updatedAt,
        meta.lastOpenedAt
      );
    }
  }

  async close(): Promise<void> {
    if (this.db) {
      this.db.close();
      this.db = null;
    }
  }

  // --- Auth & Users ---
  async createUser(input: {
    email: string;
    passwordHash: string;
    displayName: string;
    accentColor?: string;
  }): Promise<StoredUser> {
    const id = makeId('usr');
    const email = input.email.trim().toLowerCase();
    const displayName = input.displayName.trim();
    const palette = ['#4f46e5', '#0ea5e9', '#10b981', '#f59e0b', '#ec4899', '#8b5cf6'];
    const accentColor =
      input.accentColor ??
      palette[Math.floor(Math.random() * palette.length)] ??
      '#4f46e5';
    const createdAt = new Date().toISOString();

    this.getDb()
      .prepare(
        'INSERT INTO users (id, email, password_hash, display_name, accent_color, avatar_url, created_at) VALUES (?, ?, ?, ?, ?, NULL, ?)'
      )
      .run(id, email, input.passwordHash, displayName, accentColor, createdAt);

    // Give every newly registered user a personal workspace ready to use
    await this.createWorkspace(`${displayName}'s Workspace`, accentColor, id);

    return {
      id,
      email,
      passwordHash: input.passwordHash,
      displayName,
      initials: deriveInitials(displayName),
      accentColor,
      avatarUrl: null,
      createdAt,
    };
  }

  async findUserByEmail(email: string): Promise<StoredUser | null> {
    const row = this.getDb()
      .prepare('SELECT * FROM users WHERE email = ?')
      .get(email.trim().toLowerCase()) as unknown as UserRow | undefined;
    return row ? this.userRowToStored(row) : null;
  }

  async findUserById(id: string): Promise<StoredUser | null> {
    const row = this.getDb()
      .prepare('SELECT * FROM users WHERE id = ?')
      .get(id) as unknown as UserRow | undefined;
    return row ? this.userRowToStored(row) : null;
  }

  async updateUserProfile(
    userId: string,
    patch: { displayName?: string; accentColor?: string }
  ): Promise<UserProfile | null> {
    const existing = await this.findUserById(userId);
    if (!existing) return null;
    const displayName = patch.displayName?.trim() || existing.displayName;
    const accentColor = patch.accentColor || existing.accentColor;
    this.getDb()
      .prepare('UPDATE users SET display_name = ?, accent_color = ? WHERE id = ?')
      .run(displayName, accentColor, userId);

    const updated = this.getDb()
      .prepare('SELECT * FROM users WHERE id = ?')
      .get(userId) as unknown as UserRow | undefined;
    return updated ? this.userRowToProfile(updated) : null;
  }

  async updateUserPassword(userId: string, passwordHash: string): Promise<boolean> {
    const res = this.getDb()
      .prepare('UPDATE users SET password_hash = ? WHERE id = ?')
      .run(passwordHash, userId);
    return Number(res.changes) > 0;
  }

  async createSession(
    userId: string,
    tokenHash: string,
    expiresAt: Date
  ): Promise<void> {
    this.getDb()
      .prepare(
        'INSERT INTO sessions (id, user_id, token_hash, expires_at, revoked_at, created_at) VALUES (?, ?, ?, ?, NULL, ?)'
      )
      .run(
        makeId('ses'),
        userId,
        tokenHash,
        expiresAt.toISOString(),
        new Date().toISOString()
      );
  }

  async findUserBySessionTokenHash(tokenHash: string): Promise<UserProfile | null> {
    const row = this.getDb()
      .prepare(`
        SELECT u.* FROM sessions s
        JOIN users u ON u.id = s.user_id
        WHERE s.token_hash = ?
          AND s.revoked_at IS NULL
          AND s.expires_at > ?
      `)
      .get(tokenHash, new Date().toISOString()) as unknown as UserRow | undefined;
    return row ? this.userRowToProfile(row) : null;
  }

  async revokeSession(tokenHash: string): Promise<void> {
    this.getDb()
      .prepare('UPDATE sessions SET revoked_at = ? WHERE token_hash = ?')
      .run(new Date().toISOString(), tokenHash);
  }

  async revokeAllUserSessions(userId: string): Promise<void> {
    this.getDb()
      .prepare(
        'UPDATE sessions SET revoked_at = ? WHERE user_id = ? AND revoked_at IS NULL'
      )
      .run(new Date().toISOString(), userId);
  }

  async createPasswordResetToken(
    userId: string,
    tokenHash: string,
    expiresAt: Date
  ): Promise<void> {
    this.getDb()
      .prepare(
        'INSERT INTO password_reset_tokens (id, user_id, token_hash, expires_at, used_at, created_at) VALUES (?, ?, ?, ?, NULL, ?)'
      )
      .run(
        makeId('rst'),
        userId,
        tokenHash,
        expiresAt.toISOString(),
        new Date().toISOString()
      );
  }

  async consumePasswordResetToken(tokenHash: string): Promise<string | null> {
    const now = new Date().toISOString();
    const row = this.getDb()
      .prepare(
        'SELECT id, user_id FROM password_reset_tokens WHERE token_hash = ? AND used_at IS NULL AND expires_at > ?'
      )
      .get(tokenHash, now) as { id: string; user_id: string } | undefined;
    if (!row) return null;
    this.getDb()
      .prepare('UPDATE password_reset_tokens SET used_at = ? WHERE id = ?')
      .run(now, row.id);
    return row.user_id;
  }

  // --- Metadata helpers ---
  private rowToMetadata(row: BoardRow, role: BoardRole = 'OWNER'): BoardMetadata {
    let blocks: ThumbnailCardPreview[] = [];
    try {
      blocks = JSON.parse(row.thumbnail_blocks_json) as ThumbnailCardPreview[];
    } catch {
      blocks = [];
    }
    const owner = row.owner_id
      ? (this.getDb()
          .prepare('SELECT id, display_name, accent_color FROM users WHERE id = ?')
          .get(row.owner_id) as
          | { id: string; display_name: string; accent_color: string }
          | undefined)
      : undefined;

    const memberRows = this.getDb()
      .prepare(`
        SELECT u.id, u.display_name, u.accent_color, bm.role
        FROM board_members bm
        JOIN users u ON u.id = bm.user_id
        WHERE bm.board_id = ?
      `)
      .all(row.id) as Array<{
      id: string;
      display_name: string;
      accent_color: string;
      role: BoardRole;
    }>;

    const collaborators = [];
    if (owner) {
      collaborators.push({
        id: owner.id,
        name: owner.display_name,
        initials: deriveInitials(owner.display_name),
        color: owner.accent_color,
        role: 'OWNER' as BoardRole,
        isOnline: false,
      });
    } else {
      collaborators.push(DEFAULT_OWNER);
    }
    for (const m of memberRows) {
      if (m.id === owner?.id) continue;
      collaborators.push({
        id: m.id,
        name: m.display_name,
        initials: deriveInitials(m.display_name),
        color: m.accent_color,
        role: m.role,
        isOnline: false,
      });
    }

    return {
      id: row.id,
      workspaceId: row.workspace_id,
      folderId: row.folder_id,
      title: row.title,
      description: row.description,
      templateId: (row.template_id as TemplateId) || 'blank',
      isFavorite: row.is_favorite === 1,
      role,
      objectCount: row.object_count,
      collaborators,
      thumbnailAccent: row.thumbnail_accent,
      thumbnailBlocks: blocks,
      createdAt: row.created_at,
      updatedAt: row.updated_at,
      lastOpenedAt: row.last_opened_at,
    };
  }

  private rowToBoardWithDocument(
    row: BoardRow,
    role: BoardRole = 'OWNER'
  ): BoardWithDocument {
    let objects: Record<string, BoardObject> = {};
    try {
      objects = JSON.parse(row.document_json) as Record<string, BoardObject>;
    } catch {
      objects = {};
    }
    const board = this.rowToMetadata(row, role);
    const document: BoardDocument = {
      boardId: row.id,
      schemaVersion: 1,
      objects,
      updatedAt: row.updated_at,
    };
    return { board, document };
  }

  // --- Workspaces & Folders ---
  async listWorkspaces(userId?: string): Promise<Workspace[]> {
    const rows = (
      userId
        ? this.getDb()
            .prepare(`
              SELECT DISTINCT w.id, w.name, w.slug, w.accent_color, w.created_at
              FROM workspaces w
              LEFT JOIN workspace_members wm ON wm.workspace_id = w.id
              LEFT JOIN boards b ON b.workspace_id = w.id
              LEFT JOIN board_members bm ON bm.board_id = b.id
              WHERE wm.user_id = ? OR b.owner_id = ? OR bm.user_id = ?
              ORDER BY w.created_at ASC
            `)
            .all(userId, userId, userId)
        : this.getDb()
            .prepare(
              'SELECT id, name, slug, accent_color, created_at FROM workspaces ORDER BY created_at ASC'
            )
            .all()
    ) as Array<{
      id: string;
      name: string;
      slug: string;
      accent_color: string;
      created_at: string;
    }>;

    return rows.map((r) => ({
      id: r.id,
      name: r.name,
      slug: r.slug,
      accentColor: r.accent_color,
      createdAt: r.created_at,
    }));
  }

  async createWorkspace(
    name: string,
    accentColor?: string,
    ownerUserId?: string
  ): Promise<Workspace> {
    const existing = await this.listWorkspaces();
    const palette = ['#4f46e5', '#0ea5e9', '#10b981', '#f59e0b', '#ec4899', '#8b5cf6'];
    const ws: Workspace = {
      id: makeId('ws'),
      name: name.trim() || 'Untitled Workspace',
      slug: slugify(name),
      accentColor: accentColor ?? palette[existing.length % palette.length] ?? '#4f46e5',
      createdAt: new Date().toISOString(),
    };
    this.getDb()
      .prepare(
        'INSERT INTO workspaces (id, name, slug, accent_color, created_at) VALUES (?, ?, ?, ?, ?)'
      )
      .run(ws.id, ws.name, ws.slug, ws.accentColor, ws.createdAt);

    if (ownerUserId) {
      this.getDb()
        .prepare(
          'INSERT OR IGNORE INTO workspace_members (workspace_id, user_id, role, joined_at) VALUES (?, ?, ?, ?)'
        )
        .run(ws.id, ownerUserId, 'OWNER', ws.createdAt);
    }
    return ws;
  }

  async renameWorkspace(id: string, name: string): Promise<Workspace | null> {
    const cleaned = name.trim();
    if (!cleaned) return null;
    const res = this.getDb()
      .prepare('UPDATE workspaces SET name = ? WHERE id = ?')
      .run(cleaned, id);
    if (res.changes === 0) return null;
    const row = this.getDb()
      .prepare('SELECT id, name, slug, accent_color, created_at FROM workspaces WHERE id = ?')
      .get(id) as
      | { id: string; name: string; slug: string; accent_color: string; created_at: string }
      | undefined;
    if (!row) return null;
    return {
      id: row.id,
      name: row.name,
      slug: row.slug,
      accentColor: row.accent_color,
      createdAt: row.created_at,
    };
  }

  async listFolders(workspaceId?: string, userId?: string): Promise<Folder[]> {
    const allowedWsIds = userId
      ? new Set((await this.listWorkspaces(userId)).map((w) => w.id))
      : null;

    const rows = (
      workspaceId
        ? this.getDb()
            .prepare(
              'SELECT id, workspace_id, name, color, created_at FROM folders WHERE workspace_id = ? ORDER BY created_at ASC'
            )
            .all(workspaceId)
        : this.getDb()
            .prepare(
              'SELECT id, workspace_id, name, color, created_at FROM folders ORDER BY created_at ASC'
            )
            .all()
    ) as Array<{
      id: string;
      workspace_id: string;
      name: string;
      color: string;
      created_at: string;
    }>;

    return rows
      .filter((r) => !allowedWsIds || allowedWsIds.has(r.workspace_id))
      .map((r) => ({
        id: r.id,
        workspaceId: r.workspace_id,
        name: r.name,
        color: r.color,
        createdAt: r.created_at,
      }));
  }

  async createFolder(
    workspaceId: string,
    name: string,
    color = '#4f46e5'
  ): Promise<Folder | null> {
    const ws = this.getDb()
      .prepare('SELECT id FROM workspaces WHERE id = ?')
      .get(workspaceId);
    if (!ws) return null;

    const folder: Folder = {
      id: makeId('fld'),
      workspaceId,
      name: name.trim() || 'New Folder',
      color,
      createdAt: new Date().toISOString(),
    };
    this.getDb()
      .prepare(
        'INSERT INTO folders (id, workspace_id, name, color, created_at) VALUES (?, ?, ?, ?, ?)'
      )
      .run(folder.id, folder.workspaceId, folder.name, folder.color, folder.createdAt);
    return folder;
  }

  async updateFolder(
    id: string,
    patch: { name?: string; color?: string }
  ): Promise<Folder | null> {
    const existing = this.getDb()
      .prepare('SELECT id, workspace_id, name, color, created_at FROM folders WHERE id = ?')
      .get(id) as
      | { id: string; workspace_id: string; name: string; color: string; created_at: string }
      | undefined;
    if (!existing) return null;

    const nextName = patch.name?.trim() || existing.name;
    const nextColor = patch.color || existing.color;
    this.getDb()
      .prepare('UPDATE folders SET name = ?, color = ? WHERE id = ?')
      .run(nextName, nextColor, id);
    return {
      id: existing.id,
      workspaceId: existing.workspace_id,
      name: nextName,
      color: nextColor,
      createdAt: existing.created_at,
    };
  }

  async deleteFolder(id: string): Promise<boolean> {
    const res = this.getDb().prepare('DELETE FROM folders WHERE id = ?').run(id);
    return Number(res.changes) > 0;
  }

  // --- Boards ---
  async listBoards(
    query: ListBoardsQuery = {},
    userId?: string
  ): Promise<BoardMetadata[]> {
    const clauses: string[] = [];
    const params: Array<string | number> = [];

    if (query.workspaceId) {
      clauses.push('b.workspace_id = ?');
      params.push(query.workspaceId);
    }
    if (query.folderId !== undefined && query.folderId !== null) {
      clauses.push('b.folder_id = ?');
      params.push(query.folderId);
    }
    if (query.filter === 'favorites') {
      clauses.push('b.is_favorite = 1');
    }
    if (query.search && query.search.trim().length > 0) {
      clauses.push('(LOWER(b.title) LIKE ? OR LOWER(b.description) LIKE ?)');
      const term = `%${query.search.trim().toLowerCase()}%`;
      params.push(term, term);
    }
    if (userId) {
      clauses.push(
        '(b.owner_id = ? OR EXISTS (SELECT 1 FROM board_members bm WHERE bm.board_id = b.id AND bm.user_id = ?))'
      );
      params.push(userId, userId);
    }

    const where = clauses.length > 0 ? `WHERE ${clauses.join(' AND ')}` : '';
    let orderBy = 'ORDER BY b.updated_at DESC';
    if (query.filter === 'recent' || query.sort === 'openedDesc') {
      orderBy = 'ORDER BY b.last_opened_at DESC';
    } else if (query.sort === 'titleAsc') {
      orderBy = 'ORDER BY LOWER(b.title) ASC';
    } else if (query.sort === 'createdDesc') {
      orderBy = 'ORDER BY b.created_at DESC';
    }

    const rows = this.getDb()
      .prepare(`SELECT b.* FROM boards b ${where} ${orderBy}`)
      .all(...params) as unknown as BoardRow[];

    const result: BoardMetadata[] = [];
    for (const row of rows) {
      let role: BoardRole = 'OWNER';
      if (userId && row.owner_id !== userId) {
        const member = this.getDb()
          .prepare('SELECT role FROM board_members WHERE board_id = ? AND user_id = ?')
          .get(row.id, userId) as { role: BoardRole } | undefined;
        role = member?.role ?? 'VIEWER';
      }
      result.push(this.rowToMetadata(row, role));
    }
    return result;
  }

  async getBoardWithDocument(
    id: string,
    viewerRole: BoardRole = 'OWNER'
  ): Promise<BoardWithDocument | null> {
    const row = this.getDb()
      .prepare('SELECT * FROM boards WHERE id = ?')
      .get(id) as unknown as BoardRow | undefined;
    if (!row) return null;
    return this.rowToBoardWithDocument(row, viewerRole);
  }

  async createBoard(input: CreateBoardInput): Promise<BoardWithDocument> {
    const templateId: TemplateId = input.templateId ?? 'blank';
    const tpl = TEMPLATE_META_MAP[templateId] ?? TEMPLATE_META_MAP.blank;
    const objects = input.initialObjects ?? buildTemplateDocumentObjects(templateId);
    const now = new Date().toISOString();
    const id = input.id?.trim() || makeId('brd');
    const ownerId = input.ownerId ?? DEFAULT_OWNER.id;

    const title =
      input.title?.trim() ||
      (templateId === 'blank' ? 'Untitled Board' : tpl.name);
    const description = input.description?.trim() ?? tpl.description;

    this.getDb()
      .prepare(`
        INSERT INTO boards (
          id, workspace_id, folder_id, owner_id, title, description, template_id,
          is_favorite, thumbnail_accent, thumbnail_blocks_json, object_count,
          document_json, created_at, updated_at, last_opened_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      `)
      .run(
        id,
        input.workspaceId,
        input.folderId ?? null,
        ownerId,
        title,
        description,
        templateId,
        0,
        tpl.accentColor,
        JSON.stringify(tpl.previewBlocks),
        Object.keys(objects).length,
        JSON.stringify(objects),
        now,
        now,
        now
      );

    const created = await this.getBoardWithDocument(id, 'OWNER');
    if (!created) {
      throw new Error('Failed to load newly created board');
    }
    return created;
  }

  async updateBoard(
    id: string,
    patch: UpdateBoardInput
  ): Promise<BoardMetadata | null> {
    const existing = this.getDb()
      .prepare('SELECT * FROM boards WHERE id = ?')
      .get(id) as unknown as BoardRow | undefined;
    if (!existing) return null;

    const now = new Date().toISOString();
    const title =
      patch.title !== undefined ? patch.title.trim() || 'Untitled Board' : existing.title;
    const description =
      patch.description !== undefined ? patch.description.trim() : existing.description;
    const folderId = patch.folderId !== undefined ? patch.folderId : existing.folder_id;
    const isFavorite =
      patch.isFavorite !== undefined ? (patch.isFavorite ? 1 : 0) : existing.is_favorite;
    const lastOpenedAt = patch.lastOpenedAt ?? existing.last_opened_at;

    const onlyOpened =
      patch.lastOpenedAt !== undefined &&
      patch.title === undefined &&
      patch.description === undefined &&
      patch.folderId === undefined &&
      patch.isFavorite === undefined;
    const updatedAt = onlyOpened ? existing.updated_at : now;

    this.getDb()
      .prepare(`
        UPDATE boards
        SET title = ?, description = ?, folder_id = ?, is_favorite = ?,
            updated_at = ?, last_opened_at = ?
        WHERE id = ?
      `)
      .run(title, description, folderId, isFavorite, updatedAt, lastOpenedAt, id);

    const updated = this.getDb()
      .prepare('SELECT * FROM boards WHERE id = ?')
      .get(id) as unknown as BoardRow | undefined;
    return updated ? this.rowToMetadata(updated) : null;
  }

  async duplicateBoard(
    id: string,
    newOwnerId?: string | null
  ): Promise<BoardWithDocument | null> {
    const source = await this.getBoardWithDocument(id);
    if (!source) return null;

    const existingRow = this.getDb()
      .prepare('SELECT owner_id FROM boards WHERE id = ?')
      .get(id) as { owner_id: string | null } | undefined;

    return this.createBoard({
      workspaceId: source.board.workspaceId,
      ownerId: newOwnerId ?? existingRow?.owner_id ?? DEFAULT_OWNER.id,
      folderId: source.board.folderId,
      title: `${source.board.title} (Copy)`,
      description: source.board.description,
      templateId: source.board.templateId,
      initialObjects: source.document.objects,
    });
  }

  async deleteBoard(id: string): Promise<boolean> {
    const res = this.getDb().prepare('DELETE FROM boards WHERE id = ?').run(id);
    return Number(res.changes) > 0;
  }

  async saveBoardDocument(
    boardId: string,
    objects: Record<string, BoardObject>
  ): Promise<{ boardId: string; objectCount: number; updatedAt: string } | null> {
    const updatedAt = new Date().toISOString();
    const objectCount = Object.keys(objects).length;
    const res = this.getDb()
      .prepare(
        'UPDATE boards SET document_json = ?, object_count = ?, updated_at = ? WHERE id = ?'
      )
      .run(JSON.stringify(objects), objectCount, updatedAt, boardId);

    if (Number(res.changes) === 0) return null;
    return { boardId, objectCount, updatedAt };
  }

  // --- RBAC, Members & Share Links ---
  async resolveBoardAccess(
    boardId: string,
    userId: string | null,
    shareToken?: string
  ): Promise<BoardAccessResult | null> {
    const board = this.getDb()
      .prepare('SELECT id, owner_id FROM boards WHERE id = ?')
      .get(boardId) as { id: string; owner_id: string | null } | undefined;
    if (!board) return null;

    let bestRole: BoardRole | null = null;
    let isGuest = false;

    if (userId) {
      if (board.owner_id === userId) {
        return { role: 'OWNER', isGuest: false };
      }
      const member = this.getDb()
        .prepare('SELECT role FROM board_members WHERE board_id = ? AND user_id = ?')
        .get(boardId, userId) as { role: BoardRole } | undefined;
      if (member) {
        bestRole = member.role;
      }
    }

    if (shareToken) {
      const link = this.getDb()
        .prepare(`
          SELECT role, allow_guests, expires_at
          FROM board_share_links
          WHERE board_id = ? AND token = ? AND revoked_at IS NULL
        `)
        .get(boardId, shareToken) as
        | { role: BoardRole; allow_guests: number; expires_at: string | null }
        | undefined;

      const notExpired =
        !link?.expires_at || link.expires_at > new Date().toISOString();

      if (link && notExpired && (userId !== null || link.allow_guests === 1)) {
        if (!bestRole || BOARD_ROLE_RANK[link.role] > BOARD_ROLE_RANK[bestRole]) {
          bestRole = link.role;
          isGuest = userId === null;
        }
      }
    }

    return bestRole ? { role: bestRole, isGuest } : null;
  }

  async listBoardMembers(boardId: string): Promise<BoardMemberInfo[]> {
    const board = this.getDb()
      .prepare('SELECT owner_id, created_at FROM boards WHERE id = ?')
      .get(boardId) as { owner_id: string | null; created_at: string } | undefined;
    if (!board) return [];

    const result: BoardMemberInfo[] = [];

    if (board.owner_id) {
      const owner = await this.findUserById(board.owner_id);
      if (owner) {
        result.push({
          boardId,
          userId: owner.id,
          email: owner.email,
          displayName: owner.displayName,
          initials: owner.initials,
          accentColor: owner.accentColor,
          role: 'OWNER',
          createdAt: board.created_at,
        });
      }
    }

    const rows = this.getDb()
      .prepare(`
        SELECT bm.board_id, bm.user_id, bm.role, bm.created_at,
               u.email, u.display_name, u.accent_color
        FROM board_members bm
        JOIN users u ON u.id = bm.user_id
        WHERE bm.board_id = ?
        ORDER BY bm.created_at ASC
      `)
      .all(boardId) as Array<{
      board_id: string;
      user_id: string;
      role: BoardRole;
      created_at: string;
      email: string;
      display_name: string;
      accent_color: string;
    }>;

    for (const r of rows) {
      if (r.user_id === board.owner_id) continue;
      result.push({
        boardId: r.board_id,
        userId: r.user_id,
        email: r.email,
        displayName: r.display_name,
        initials: deriveInitials(r.display_name),
        accentColor: r.accent_color,
        role: r.role,
        createdAt: r.created_at,
      });
    }
    return result;
  }

  async upsertBoardMember(
    boardId: string,
    userId: string,
    role: BoardRole
  ): Promise<BoardMemberInfo | null> {
    const user = await this.findUserById(userId);
    const board = this.getDb()
      .prepare('SELECT owner_id FROM boards WHERE id = ?')
      .get(boardId) as { owner_id: string | null } | undefined;
    if (!user || !board || board.owner_id === userId) return null;

    const now = new Date().toISOString();
    this.getDb()
      .prepare(`
        INSERT INTO board_members (board_id, user_id, role, created_at)
        VALUES (?, ?, ?, ?)
        ON CONFLICT(board_id, user_id) DO UPDATE SET role = excluded.role
      `)
      .run(boardId, userId, role, now);

    return {
      boardId,
      userId: user.id,
      email: user.email,
      displayName: user.displayName,
      initials: user.initials,
      accentColor: user.accentColor,
      role,
      createdAt: now,
    };
  }

  async removeBoardMember(boardId: string, userId: string): Promise<boolean> {
    const res = this.getDb()
      .prepare('DELETE FROM board_members WHERE board_id = ? AND user_id = ?')
      .run(boardId, userId);
    return Number(res.changes) > 0;
  }

  async listShareLinks(boardId: string): Promise<BoardShareLinkInfo[]> {
    const rows = this.getDb()
      .prepare(`
        SELECT id, board_id, token, role, allow_guests, expires_at, created_at
        FROM board_share_links
        WHERE board_id = ? AND revoked_at IS NULL
        ORDER BY created_at DESC
      `)
      .all(boardId) as Array<{
      id: string;
      board_id: string;
      token: string;
      role: BoardRole;
      allow_guests: number;
      expires_at: string | null;
      created_at: string;
    }>;

    return rows.map((r) => ({
      id: r.id,
      boardId: r.board_id,
      token: r.token,
      role: r.role,
      allowGuests: r.allow_guests === 1,
      expiresAt: r.expires_at,
      createdAt: r.created_at,
    }));
  }

  async createShareLink(
    boardId: string,
    input: { role: BoardRole; allowGuests: boolean; expiresAt?: string | null }
  ): Promise<BoardShareLinkInfo | null> {
    const board = this.getDb()
      .prepare('SELECT id FROM boards WHERE id = ?')
      .get(boardId);
    if (!board) return null;

    const link: BoardShareLinkInfo = {
      id: makeId('lnk'),
      boardId,
      token: generateOpaqueToken(24),
      role: input.role,
      allowGuests: input.allowGuests,
      expiresAt: input.expiresAt ?? null,
      createdAt: new Date().toISOString(),
    };

    this.getDb()
      .prepare(`
        INSERT INTO board_share_links (id, board_id, token, role, allow_guests, expires_at, revoked_at, created_at)
        VALUES (?, ?, ?, ?, ?, ?, NULL, ?)
      `)
      .run(
        link.id,
        link.boardId,
        link.token,
        link.role,
        link.allowGuests ? 1 : 0,
        link.expiresAt,
        link.createdAt
      );
    return link;
  }

  async revokeShareLink(boardId: string, linkId: string): Promise<boolean> {
    const res = this.getDb()
      .prepare(
        'UPDATE board_share_links SET revoked_at = ? WHERE id = ? AND board_id = ? AND revoked_at IS NULL'
      )
      .run(new Date().toISOString(), linkId, boardId);
    return Number(res.changes) > 0;
  }

  // --- Yjs CRDT Persistence ---
  async getBoardYjsState(boardId: string): Promise<Uint8Array | null> {
    const row = this.getDb()
      .prepare('SELECT yjs_state FROM board_yjs_states WHERE board_id = ?')
      .get(boardId) as { yjs_state: Uint8Array } | undefined;
    if (!row?.yjs_state) return null;
    return new Uint8Array(row.yjs_state);
  }

  async saveBoardYjsState(
    boardId: string,
    state: Uint8Array,
    objectsMirror: Record<string, BoardObject>
  ): Promise<boolean> {
    const now = new Date().toISOString();
    const objectCount = Object.keys(objectsMirror).length;
    const upd = this.getDb()
      .prepare(
        'UPDATE boards SET document_json = ?, object_count = ?, updated_at = ? WHERE id = ?'
      )
      .run(JSON.stringify(objectsMirror), objectCount, now, boardId);
    if (Number(upd.changes) === 0) return false;

    this.getDb()
      .prepare(`
        INSERT INTO board_yjs_states (board_id, yjs_state, updated_at)
        VALUES (?, ?, ?)
        ON CONFLICT(board_id) DO UPDATE SET yjs_state = excluded.yjs_state, updated_at = excluded.updated_at
      `)
      .run(boardId, Buffer.from(state), now);
    return true;
  }

  // --- Assets ---
  async createAsset(record: Omit<AssetRecord, 'createdAt'>): Promise<AssetRecord> {
    const createdAt = new Date().toISOString();
    this.getDb()
      .prepare(`
        INSERT INTO assets (id, board_id, storage_key, file_name, mime_type, byte_size, created_at)
        VALUES (?, ?, ?, ?, ?, ?, ?)
      `)
      .run(
        record.id,
        record.boardId,
        record.storageKey,
        record.fileName,
        record.mimeType,
        record.byteSize,
        createdAt
      );
    return { ...record, createdAt };
  }

  async getAsset(id: string): Promise<AssetRecord | null> {
    const row = this.getDb()
      .prepare(
        'SELECT id, board_id, storage_key, file_name, mime_type, byte_size, created_at FROM assets WHERE id = ?'
      )
      .get(id) as
      | {
          id: string;
          board_id: string;
          storage_key: string;
          file_name: string;
          mime_type: string;
          byte_size: number;
          created_at: string;
        }
      | undefined;

    if (!row) return null;
    return {
      id: row.id,
      boardId: row.board_id,
      storageKey: row.storage_key,
      fileName: row.file_name,
      mimeType: row.mime_type,
      byteSize: row.byte_size,
      createdAt: row.created_at,
    };
  }

  // --- Comments & Reactions ---
  private hydrateCommentRow(
    row: {
      id: string;
      board_id: string;
      parent_id: string | null;
      author_id: string | null;
      author_name: string;
      author_color: string;
      target_object_id: string | null;
      world_x: number;
      world_y: number;
      body: string;
      resolved_at: string | null;
      created_at: string;
      updated_at: string;
    },
    reactionRows: Array<{ emoji: string; actor_key: string }>,
    actorKey: string
  ): BoardComment {
    const grouped = new Map<string, string[]>();
    for (const r of reactionRows) {
      const list = grouped.get(r.emoji) ?? [];
      list.push(r.actor_key);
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
      id: row.id,
      boardId: row.board_id,
      parentId: row.parent_id,
      authorId: row.author_id,
      authorName: row.author_name,
      authorInitials: deriveInitials(row.author_name),
      authorColor: row.author_color,
      targetObjectId: row.target_object_id,
      worldX: row.world_x,
      worldY: row.world_y,
      body: row.body,
      resolvedAt: row.resolved_at,
      reactions,
      createdAt: row.created_at,
      updatedAt: row.updated_at,
    };
  }

  async listComments(boardId: string, actorKey: string): Promise<BoardComment[]> {
    const rows = this.getDb()
      .prepare('SELECT * FROM comments WHERE board_id = ? ORDER BY created_at ASC')
      .all(boardId) as Array<{
      id: string;
      board_id: string;
      parent_id: string | null;
      author_id: string | null;
      author_name: string;
      author_color: string;
      target_object_id: string | null;
      world_x: number;
      world_y: number;
      body: string;
      resolved_at: string | null;
      created_at: string;
      updated_at: string;
    }>;

    const allReactions = this.getDb()
      .prepare(
        `SELECT cr.comment_id, cr.emoji, cr.actor_key
         FROM comment_reactions cr
         JOIN comments c ON c.id = cr.comment_id
         WHERE c.board_id = ?
         ORDER BY cr.created_at ASC`
      )
      .all(boardId) as Array<{
      comment_id: string;
      emoji: string;
      actor_key: string;
    }>;

    const byComment = new Map<string, Array<{ emoji: string; actor_key: string }>>();
    for (const r of allReactions) {
      const list = byComment.get(r.comment_id) ?? [];
      list.push({ emoji: r.emoji, actor_key: r.actor_key });
      byComment.set(r.comment_id, list);
    }

    return rows.map((row) =>
      this.hydrateCommentRow(row, byComment.get(row.id) ?? [], actorKey)
    );
  }

  async getCommentById(
    boardId: string,
    commentId: string,
    actorKey: string
  ): Promise<BoardComment | null> {
    const row = this.getDb()
      .prepare('SELECT * FROM comments WHERE id = ? AND board_id = ?')
      .get(commentId, boardId) as
      | {
          id: string;
          board_id: string;
          parent_id: string | null;
          author_id: string | null;
          author_name: string;
          author_color: string;
          target_object_id: string | null;
          world_x: number;
          world_y: number;
          body: string;
          resolved_at: string | null;
          created_at: string;
          updated_at: string;
        }
      | undefined;
    if (!row) return null;
    const reactions = this.getDb()
      .prepare(
        'SELECT emoji, actor_key FROM comment_reactions WHERE comment_id = ? ORDER BY created_at ASC'
      )
      .all(commentId) as Array<{ emoji: string; actor_key: string }>;
    return this.hydrateCommentRow(row, reactions, actorKey);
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
    const board = this.getDb()
      .prepare('SELECT id FROM boards WHERE id = ?')
      .get(boardId);
    if (!board) return null;

    const id = makeId('cmt');
    const now = new Date().toISOString();
    this.getDb()
      .prepare(`
        INSERT INTO comments (
          id, board_id, parent_id, author_id, author_name, author_color,
          target_object_id, world_x, world_y, body, resolved_at, created_at, updated_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, NULL, ?, ?)
      `)
      .run(
        id,
        boardId,
        input.parentId ?? null,
        input.authorId,
        input.authorName,
        input.authorColor,
        input.targetObjectId ?? null,
        input.worldX,
        input.worldY,
        input.body.trim(),
        now,
        now
      );

    return this.getCommentById(boardId, id, input.authorId ?? input.authorName);
  }

  async updateComment(
    boardId: string,
    commentId: string,
    patch: { body?: string; resolved?: boolean },
    actorKey: string
  ): Promise<BoardComment | null> {
    const existing = this.getDb()
      .prepare('SELECT id, body, resolved_at FROM comments WHERE id = ? AND board_id = ?')
      .get(commentId, boardId) as
      | { id: string; body: string; resolved_at: string | null }
      | undefined;
    if (!existing) return null;

    const now = new Date().toISOString();
    const nextBody =
      patch.body !== undefined ? patch.body.trim() || existing.body : existing.body;
    const nextResolved =
      patch.resolved !== undefined
        ? patch.resolved
          ? now
          : null
        : existing.resolved_at;

    this.getDb()
      .prepare(
        'UPDATE comments SET body = ?, resolved_at = ?, updated_at = ? WHERE id = ? AND board_id = ?'
      )
      .run(nextBody, nextResolved, now, commentId, boardId);

    return this.getCommentById(boardId, commentId, actorKey);
  }

  async deleteComment(boardId: string, commentId: string): Promise<boolean> {
    const res = this.getDb()
      .prepare('DELETE FROM comments WHERE board_id = ? AND (id = ? OR parent_id = ?)')
      .run(boardId, commentId, commentId);
    return Number(res.changes) > 0;
  }

  async toggleCommentReaction(
    boardId: string,
    commentId: string,
    emoji: string,
    actorKey: string
  ): Promise<BoardComment | null> {
    const existing = this.getDb()
      .prepare('SELECT id FROM comments WHERE id = ? AND board_id = ?')
      .get(commentId, boardId);
    if (!existing) return null;

    const existingReaction = this.getDb()
      .prepare(
        'SELECT comment_id FROM comment_reactions WHERE comment_id = ? AND actor_key = ? AND emoji = ?'
      )
      .get(commentId, actorKey, emoji);

    if (existingReaction) {
      this.getDb()
        .prepare(
          'DELETE FROM comment_reactions WHERE comment_id = ? AND actor_key = ? AND emoji = ?'
        )
        .run(commentId, actorKey, emoji);
    } else {
      this.getDb()
        .prepare(
          'INSERT INTO comment_reactions (comment_id, actor_key, emoji, created_at) VALUES (?, ?, ?, ?)'
        )
        .run(commentId, actorKey, emoji, new Date().toISOString());
    }

    return this.getCommentById(boardId, commentId, actorKey);
  }

  // --- Voting Sessions ---
  private buildVotingSessionInfo(
    row: {
      id: string;
      board_id: string;
      created_by: string | null;
      title: string;
      votes_per_user: number;
      is_anonymous: number;
      status: string;
      closed_at: string | null;
      created_at: string;
    },
    actorKey: string
  ): VotingSessionInfo {
    const votes = this.getDb()
      .prepare('SELECT actor_key, target_object_id FROM votes WHERE session_id = ?')
      .all(row.id) as Array<{ actor_key: string; target_object_id: string }>;

    const tallies: Record<string, number> = {};
    const myVotes: Record<string, number> = {};
    let myTotalVotes = 0;

    for (const v of votes) {
      tallies[v.target_object_id] = (tallies[v.target_object_id] ?? 0) + 1;
      if (v.actor_key === actorKey) {
        myVotes[v.target_object_id] = (myVotes[v.target_object_id] ?? 0) + 1;
        myTotalVotes += 1;
      }
    }

    return {
      id: row.id,
      boardId: row.board_id,
      title: row.title,
      votesPerUser: row.votes_per_user,
      isAnonymous: row.is_anonymous === 1,
      status: row.status === 'closed' ? 'closed' : 'active',
      createdBy: row.created_by,
      createdAt: row.created_at,
      closedAt: row.closed_at,
      tallies,
      myVotes,
      myTotalVotes,
      totalVotes: votes.length,
    };
  }

  async listVotingSessions(
    boardId: string,
    actorKey: string
  ): Promise<VotingSessionInfo[]> {
    const rows = this.getDb()
      .prepare(
        'SELECT * FROM voting_sessions WHERE board_id = ? ORDER BY created_at DESC LIMIT 20'
      )
      .all(boardId) as Array<{
      id: string;
      board_id: string;
      created_by: string | null;
      title: string;
      votes_per_user: number;
      is_anonymous: number;
      status: string;
      closed_at: string | null;
      created_at: string;
    }>;
    return rows.map((row) => this.buildVotingSessionInfo(row, actorKey));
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
    const board = this.getDb()
      .prepare('SELECT id FROM boards WHERE id = ?')
      .get(boardId);
    if (!board) return null;

    const now = new Date().toISOString();
    // Auto-close any prior active session on this board
    this.getDb()
      .prepare(
        "UPDATE voting_sessions SET status = 'closed', closed_at = ? WHERE board_id = ? AND status = 'active'"
      )
      .run(now, boardId);

    const id = makeId('vote');
    const votesPerUser = Math.max(1, Math.min(20, Math.round(input.votesPerUser)));
    this.getDb()
      .prepare(`
        INSERT INTO voting_sessions (
          id, board_id, created_by, title, votes_per_user, is_anonymous, status, closed_at, created_at
        ) VALUES (?, ?, ?, ?, ?, ?, 'active', NULL, ?)
      `)
      .run(
        id,
        boardId,
        input.createdBy,
        input.title.trim() || 'Team Voting',
        votesPerUser,
        input.isAnonymous ? 1 : 0,
        now
      );

    const row = this.getDb()
      .prepare('SELECT * FROM voting_sessions WHERE id = ?')
      .get(id) as {
      id: string;
      board_id: string;
      created_by: string | null;
      title: string;
      votes_per_user: number;
      is_anonymous: number;
      status: string;
      closed_at: string | null;
      created_at: string;
    };
    return this.buildVotingSessionInfo(row, actorKey);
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
    const row = this.getDb()
      .prepare('SELECT * FROM voting_sessions WHERE id = ? AND board_id = ?')
      .get(sessionId, boardId) as
      | {
          id: string;
          board_id: string;
          created_by: string | null;
          title: string;
          votes_per_user: number;
          is_anonymous: number;
          status: string;
          closed_at: string | null;
          created_at: string;
        }
      | undefined;

    if (!row) return { ok: false, code: 'NOT_FOUND' };
    if (row.status !== 'active') return { ok: false, code: 'SESSION_CLOSED' };

    const existingOnTarget = this.getDb()
      .prepare(
        'SELECT id FROM votes WHERE session_id = ? AND actor_key = ? AND target_object_id = ? ORDER BY created_at DESC LIMIT 1'
      )
      .get(sessionId, actorKey, targetObjectId) as { id: string } | undefined;

    const shouldRemove =
      action === 'remove' || (action === 'toggle' && Boolean(existingOnTarget));

    if (shouldRemove) {
      if (existingOnTarget) {
        this.getDb()
          .prepare('DELETE FROM votes WHERE id = ?')
          .run(existingOnTarget.id);
      }
      return {
        ok: true,
        session: this.buildVotingSessionInfo(row, actorKey),
        added: false,
      };
    }

    const totalMine = this.getDb()
      .prepare('SELECT COUNT(*) as cnt FROM votes WHERE session_id = ? AND actor_key = ?')
      .get(sessionId, actorKey) as { cnt: number };

    if (totalMine.cnt >= row.votes_per_user) {
      return { ok: false, code: 'VOTE_LIMIT_REACHED' };
    }

    this.getDb()
      .prepare(
        'INSERT INTO votes (id, session_id, actor_key, target_object_id, created_at) VALUES (?, ?, ?, ?, ?)'
      )
      .run(makeId('v'), sessionId, actorKey, targetObjectId, new Date().toISOString());

    return {
      ok: true,
      session: this.buildVotingSessionInfo(row, actorKey),
      added: true,
    };
  }

  async closeVotingSession(
    boardId: string,
    sessionId: string,
    actorKey: string
  ): Promise<VotingSessionInfo | null> {
    const now = new Date().toISOString();
    const res = this.getDb()
      .prepare(
        "UPDATE voting_sessions SET status = 'closed', closed_at = COALESCE(closed_at, ?) WHERE id = ? AND board_id = ?"
      )
      .run(now, sessionId, boardId);
    if (Number(res.changes) === 0) return null;

    const row = this.getDb()
      .prepare('SELECT * FROM voting_sessions WHERE id = ?')
      .get(sessionId) as {
      id: string;
      board_id: string;
      created_by: string | null;
      title: string;
      votes_per_user: number;
      is_anonymous: number;
      status: string;
      closed_at: string | null;
      created_at: string;
    };
    return this.buildVotingSessionInfo(row, actorKey);
  }

  // --- Version History & Restoration ---
  async listBoardVersions(boardId: string): Promise<BoardVersionSummary[]> {
    const rows = this.getDb()
      .prepare(
        'SELECT id, board_id, version, label, created_by_name, object_count, created_at FROM board_snapshots WHERE board_id = ? ORDER BY version DESC LIMIT 50'
      )
      .all(boardId) as Array<{
      id: string;
      board_id: string;
      version: number;
      label: string;
      created_by_name: string;
      object_count: number;
      created_at: string;
    }>;

    return rows.map((r) => ({
      id: r.id,
      boardId: r.board_id,
      version: r.version,
      label: r.label,
      createdByName: r.created_by_name,
      objectCount: r.object_count,
      createdAt: r.created_at,
    }));
  }

  async createBoardVersion(
    boardId: string,
    input: { label: string; createdByName: string }
  ): Promise<BoardVersionSummary | null> {
    const board = this.getDb()
      .prepare('SELECT document_json, object_count FROM boards WHERE id = ?')
      .get(boardId) as { document_json: string; object_count: number } | undefined;
    if (!board) return null;

    const maxRow = this.getDb()
      .prepare('SELECT COALESCE(MAX(version), 0) as max_ver FROM board_snapshots WHERE board_id = ?')
      .get(boardId) as { max_ver: number };
    const nextVersion = maxRow.max_ver + 1;
    const id = makeId('ver');
    const createdAt = new Date().toISOString();
    const label = input.label.trim() || `Version ${nextVersion}`;

    let objectCount = board.object_count;
    try {
      const parsed = JSON.parse(board.document_json) as Record<string, BoardObject>;
      objectCount = Object.keys(parsed).length;
    } catch {
      // Keep stored count
    }

    this.getDb()
      .prepare(`
        INSERT INTO board_snapshots (
          id, board_id, version, label, created_by_name, object_count, json_backup, created_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?)
      `)
      .run(
        id,
        boardId,
        nextVersion,
        label,
        input.createdByName,
        objectCount,
        board.document_json,
        createdAt
      );

    return {
      id,
      boardId,
      version: nextVersion,
      label,
      createdByName: input.createdByName,
      objectCount,
      createdAt,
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
    const snap = this.getDb()
      .prepare('SELECT * FROM board_snapshots WHERE id = ? AND board_id = ?')
      .get(versionId, boardId) as
      | {
          id: string;
          board_id: string;
          version: number;
          label: string;
          created_by_name: string;
          object_count: number;
          json_backup: string;
          created_at: string;
        }
      | undefined;
    if (!snap) return null;

    // Create an automatic non-destructive safety snapshot of the pre-restore state
    const safetySnapshot = await this.createBoardVersion(boardId, {
      label: `Auto-backup before restoring v${snap.version}`,
      createdByName: restoredByName,
    });

    let objects: Record<string, BoardObject> = {};
    try {
      objects = JSON.parse(snap.json_backup) as Record<string, BoardObject>;
    } catch {
      objects = {};
    }

    const updatedAt = new Date().toISOString();
    const objectCount = Object.keys(objects).length;

    this.getDb()
      .prepare(
        'UPDATE boards SET document_json = ?, object_count = ?, updated_at = ? WHERE id = ?'
      )
      .run(JSON.stringify(objects), objectCount, updatedAt, boardId);

    // Clear persisted Yjs blob so any newly loaded room hydrates cleanly from restored objects
    this.getDb()
      .prepare('DELETE FROM board_yjs_states WHERE board_id = ?')
      .run(boardId);

    return {
      restoredVersion: {
        id: snap.id,
        boardId: snap.board_id,
        version: snap.version,
        label: snap.label,
        createdByName: snap.created_by_name,
        objectCount,
        createdAt: snap.created_at,
      },
      safetySnapshot,
      objects,
      updatedAt,
    };
  }
}
