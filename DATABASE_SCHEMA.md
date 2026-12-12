# OpenBoard Studio — Database Schema Blueprint

> **Target Implementation**: Phase 3 (Persistence) & Phase 4–5 (Collaboration, Auth, Advanced Features)  
> **Database**: PostgreSQL 16+ via Prisma ORM

## 1. Entity Relationship Overview

```mermaid
erDiagram
    USERS ||--o{ SESSIONS : has
    USERS ||--o{ WORKSPACE_MEMBERS : joins
    WORKSPACES ||--o{ WORKSPACE_MEMBERS : contains
    WORKSPACES ||--o{ FOLDERS : organizes
    WORKSPACES ||--o{ BOARDS : owns
    FOLDERS ||--o{ BOARDS : groups
    BOARDS ||--o{ BOARD_MEMBERS : grants
    BOARDS ||--o{ BOARD_SHARE_LINKS : shares
    BOARDS ||--o{ BOARD_SNAPSHOTS : checkpoints
    BOARDS ||--o{ BOARD_UPDATES : logs
    BOARDS ||--o{ ASSETS : stores
    BOARDS ||--o{ COMMENTS : hosts
    COMMENTS ||--o{ COMMENT_REACTIONS : receives
    BOARDS ||--o{ VOTING_SESSIONS : runs
    VOTING_SESSIONS ||--o{ VOTES : records
```

## 2. Core Tables

### `users`
| Column | Type | Constraints | Notes |
|---|---|---|---|
| `id` | `UUID` | PK, default `gen_random_uuid()` | |
| `email` | `VARCHAR(255)` | UNIQUE, NOT NULL | Lowercased normalized email |
| `password_hash` | `TEXT` | NOT NULL | Argon2id hash |
| `display_name` | `VARCHAR(120)` | NOT NULL | Shown on cursors & avatars |
| `avatar_url` | `TEXT` | NULL | Optional S3/MinIO object key |
| `accent_color` | `VARCHAR(16)` | NOT NULL | Collaborator cursor/avatar color |
| `created_at` | `TIMESTAMPTZ` | NOT NULL, default `now()` | |
| `updated_at` | `TIMESTAMPTZ` | NOT NULL | |

### `sessions` & `password_reset_tokens`
- `sessions(id UUID PK, user_id UUID FK, token_hash TEXT UNIQUE, expires_at TIMESTAMPTZ, revoked_at TIMESTAMPTZ, user_agent TEXT, ip_address TEXT, created_at TIMESTAMPTZ)`
- `password_reset_tokens(id UUID PK, user_id UUID FK, token_hash TEXT UNIQUE, expires_at TIMESTAMPTZ, used_at TIMESTAMPTZ, created_at TIMESTAMPTZ)`

### `workspaces` & `workspace_members`
- `workspaces(id UUID PK, name VARCHAR(120), slug VARCHAR(120) UNIQUE, owner_id UUID FK, created_at, updated_at)`
- `workspace_members(workspace_id UUID FK, user_id UUID FK, role WorkspaceRole, joined_at TIMESTAMPTZ)` — composite PK `(workspace_id, user_id)`.

### `folders`
- `folders(id UUID PK, workspace_id UUID FK, parent_id UUID FK NULL, name VARCHAR(120), color VARCHAR(16), sort_order INT, created_at, updated_at)`

### `boards`
| Column | Type | Constraints | Notes |
|---|---|---|---|
| `id` | `UUID` | PK | |
| `workspace_id` | `UUID` | FK → `workspaces.id`, NOT NULL | |
| `folder_id` | `UUID` | FK → `folders.id`, NULL | Nullable for root boards |
| `owner_id` | `UUID` | FK → `users.id`, NOT NULL | |
| `title` | `VARCHAR(200)` | NOT NULL | Default `"Untitled Board"` |
| `description` | `TEXT` | NULL | |
| `template_key` | `VARCHAR(64)` | NULL | Origin template identifier |
| `thumbnail_key` | `TEXT` | NULL | MinIO object key |
| `is_archived` | `BOOLEAN` | NOT NULL, default `false` | |
| `last_opened_at` | `TIMESTAMPTZ` | NOT NULL | Indexed for "Recent Boards" |
| `created_at` | `TIMESTAMPTZ` | NOT NULL | |
| `updated_at` | `TIMESTAMPTZ` | NOT NULL | |

### `board_favorites`
- `board_favorites(user_id UUID FK, board_id UUID FK, created_at TIMESTAMPTZ)` — composite PK `(user_id, board_id)` so favorites are per-user.

### `board_members` & `board_share_links`
- Enum `BoardRole`: `OWNER`, `ADMIN`, `EDITOR`, `COMMENTER`, `VIEWER`.
- `board_members(board_id UUID FK, user_id UUID FK, role BoardRole, created_at, updated_at)` — composite PK `(board_id, user_id)`.
- `board_share_links(id UUID PK, board_id UUID FK, token_hash TEXT UNIQUE, role BoardRole, allow_guests BOOLEAN, expires_at TIMESTAMPTZ NULL, created_by UUID FK, revoked_at TIMESTAMPTZ NULL, created_at)`.

### `board_snapshots` & `board_updates` (CRDT + Version History)
- `board_snapshots(id UUID PK, board_id UUID FK, version INT, label VARCHAR(120) NULL, yjs_state BYTEA NOT NULL, json_backup JSONB NULL, created_by UUID FK NULL, created_at TIMESTAMPTZ)`
- `board_updates(id BIGSERIAL PK, board_id UUID FK, snapshot_version INT, update_data BYTEA NOT NULL, actor_id UUID FK NULL, created_at TIMESTAMPTZ)`
- **Recovery flow**: Load latest `board_snapshots.yjs_state` for `board_id`, then apply all `board_updates` where `snapshot_version = latest.version` ordered by `id ASC`. Compact periodically when tail update count exceeds 200.

### `assets`
- `assets(id UUID PK, board_id UUID FK, uploaded_by UUID FK, storage_key TEXT UNIQUE, mime_type VARCHAR(100), byte_size BIGINT, width INT NULL, height INT NULL, created_at TIMESTAMPTZ)`

### `comments`, `comment_reactions`, `voting_sessions`, `votes` (Phase 5 — Implemented)
- `comments(id UUID PK, board_id UUID FK, parent_id UUID NULL, author_id UUID NULL, author_name TEXT, author_color TEXT, target_object_id VARCHAR(64) NULL, world_x DOUBLE PRECISION, world_y DOUBLE PRECISION, body TEXT NOT NULL, resolved_at TIMESTAMPTZ NULL, created_at, updated_at)`
- `comment_reactions(comment_id UUID FK, actor_key TEXT, emoji VARCHAR(32), created_at)` — composite PK `(comment_id, actor_key, emoji)`.
- `voting_sessions(id UUID PK, board_id UUID FK, created_by UUID NULL, title VARCHAR(160), votes_per_user INT, is_anonymous BOOLEAN, status VARCHAR(24), closed_at TIMESTAMPTZ NULL, created_at)`
- `votes(id UUID PK, session_id UUID FK, actor_key TEXT, target_object_id VARCHAR(64), created_at)`
- `board_snapshots` additionally stores `created_by_name` and `object_count` alongside `version`, `label`, and `json_backup` for fast Version History listings and non-destructive restores.

## 3. Indexing Strategy
- `boards(workspace_id, is_archived, updated_at DESC)` for fast dashboard listing.
- `boards` GIN trigram index on `title` for fast board search.
- `board_updates(board_id, snapshot_version, id)` for fast Yjs room hydration.
- `board_snapshots(board_id, version DESC)` for version history and latest snapshot lookup.
- `comments(board_id, resolved_at)` for active board comment loading.
