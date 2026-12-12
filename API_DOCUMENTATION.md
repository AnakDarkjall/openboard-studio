# OpenBoard Studio — API & Realtime Protocol Documentation

> **Target Implementation**: Phase 3 (REST API & Storage) & Phase 4 (Auth & Yjs WebSocket)  
> **Base Path**: `/api/v1` · **WebSocket**: `/ws/boards/:boardId`

## 1. Conventions
- Request & response bodies use `application/json` (except multipart/binary asset uploads and PNG/SVG/PDF export streams).
- Error format:
  ```json
  {
    "error": {
      "code": "FORBIDDEN",
      "message": "You do not have permission to edit this board.",
      "details": {}
    }
  }
  ```
- Authentication uses HTTP-only `SameSite=Lax` session cookies (`obs_session`), plus optional scoped guest token headers/query for public share links.

---

## 2. Permission Matrix (Backend Enforced)

| Action | Owner | Admin | Editor | Commenter | Viewer |
|---|:---:|:---:|:---:|:---:|:---:|
| View board & export | Yes | Yes | Yes | Yes | Yes |
| Add comments / reactions / vote | Yes | Yes | Yes | Yes | No |
| Create / edit / delete canvas objects | Yes | Yes | Yes | No | No |
| Manage share links & member roles | Yes | Yes | No | No | No |
| Delete board / transfer ownership | Yes | No | No | No | No |

---

## 3. REST Endpoints

### Authentication (`/api/v1/auth`)
- `POST /auth/register` — Create user account (Argon2id hash), issue session cookie.
- `POST /auth/login` — Authenticate credentials, issue session cookie.
- `POST /auth/logout` — Revoke current session and clear cookie.
- `GET /auth/me` — Return current authenticated user profile.
- `PATCH /auth/profile` — Update display name, avatar, or cursor accent color.
- `POST /auth/password-reset/request` — Generate time-limited reset token.
- `POST /auth/password-reset/confirm` — Validate token and update password.

### Workspaces & Folders (`/api/v1/workspaces`, `/api/v1/folders`)
- `GET /workspaces` — List workspaces the user belongs to.
- `POST /workspaces` — Create a workspace.
- `PATCH /workspaces/:workspaceId` — Rename workspace.
- `GET /workspaces/:workspaceId/folders` — List folders in a workspace.
- `POST /workspaces/:workspaceId/folders` — Create a folder.
- `PATCH /folders/:folderId` — Rename/recolor/move a folder.
- `DELETE /folders/:folderId` — Delete folder (moves contained boards to workspace root).

### Boards (`/api/v1/boards`)
- `GET /boards` — Query boards by `workspaceId`, `folderId`, `filter` (`all|recent|favorites`), `search`, `sort`.
- `POST /boards` — Create board (blank or from template).
- `GET /boards/:boardId` — Retrieve board metadata, caller's effective role, and latest document state.
- `PATCH /boards/:boardId` — Update title, folder, description, or favorite flag.
- `POST /boards/:boardId/duplicate` — Deep-copy board metadata & latest Yjs/JSON state.
- `DELETE /boards/:boardId` — Permanently delete board (`OWNER` only).
- `PUT /boards/:boardId/document` — Autosave checkpoint endpoint (Phase 3 before Yjs cutover, and JSON fallback).

### Sharing & Permissions (`/api/v1/boards/:boardId/sharing`)
- `GET /boards/:boardId/members` — List members and active share links (`ADMIN+`).
- `POST /boards/:boardId/members` — Invite user by email with role (`ADMIN+`).
- `PATCH /boards/:boardId/members/:userId` — Update role (`ADMIN+`; cannot demote `OWNER`).
- `DELETE /boards/:boardId/members/:userId` — Remove member (`ADMIN+`).
- `POST /boards/:boardId/share-links` — Generate shareable link with role & optional expiry.
- `DELETE /boards/:boardId/share-links/:linkId` — Revoke share link.

### Assets, Import & Export
- `POST /boards/:boardId/assets/presign` — Validate MIME/size and return MinIO presigned PUT URL (`EDITOR+`).
- `GET /assets/:assetId` — Authorized redirect/stream for board image assets.
- `GET /boards/:boardId/export?format=json|svg|png|pdf` — Export board representation.
- `POST /boards/:boardId/import/json` — Validate and import JSON board payload (`EDITOR+`).

### History, Comments & Voting (Phase 5 — Implemented)
- `GET /boards/:boardId/comments` — List all comments and grouped emoji reactions (`VIEWER+`).
- `POST /boards/:boardId/comments` — Create a pinned comment thread or reply (`COMMENTER+`).
- `PATCH /boards/:boardId/comments/:commentId` — Edit comment body (author/`ADMIN+`) or resolve/reopen (`COMMENTER+`).
- `DELETE /boards/:boardId/comments/:commentId` — Delete comment and child replies (author/`ADMIN+`).
- `POST /boards/:boardId/comments/:commentId/reactions` — Toggle emoji reaction (`COMMENTER+`).
- `GET /boards/:boardId/voting` — List active and past voting sessions with tallies & caller votes (`VIEWER+`).
- `POST /boards/:boardId/voting` — Start a new dot-voting session (`EDITOR+`; auto-closes prior active session).
- `POST /boards/:boardId/voting/:sessionId/vote` — Add/remove/toggle vote on an object (`COMMENTER+`; enforces `votesPerUser` limit).
- `POST /boards/:boardId/voting/:sessionId/close` — Close voting session and lock leaderboard results (`EDITOR+`).
- `GET /boards/:boardId/versions` — List saved board snapshots (`VIEWER+`).
- `POST /boards/:boardId/versions` — Flush live Yjs state and create a named version checkpoint (`EDITOR+`).
- `POST /boards/:boardId/versions/:versionId/restore` — Auto-create a pre-restore safety backup, restore board objects, and broadcast immediately to live Yjs rooms (`ADMIN+`).

### Optional AI Studio (Phase 7 — Implemented)
- `GET /ai/status` — Returns whether optional AI is enabled, active default provider (`local` | `ollama` | `openai-compatible`), configured model, and supported actions (`mindmap`, `stickies`, `summarize`, `flowchart`, `cluster`).
- `POST /boards/:boardId/ai/generate` — Requires `EDITOR+` RBAC. Generates structured Mind Maps, Sticky Notes, Flowcharts, Executive Summary Frames, or Sticky Note Clusters (`patches` + `newFrames`). Supports optional per-request `providerOverride` with transparent fallback to the built-in free local engine.

---

## 4. Realtime WebSocket Protocol (`/ws/boards/:boardId`)

- **Handshake Authentication**: Validates `obs_session` cookie or `?shareToken=...` query against PostgreSQL. Rejects unauthorized connections with close code `4401` / `4403`.
- **Role-Gated Framing**:
  - `VIEWER`: Receives Yjs sync updates and Awareness (cursors/presence). Any inbound Yjs document mutation frame is dropped and logged.
  - `COMMENTER`: Same as `VIEWER` on canvas objects; allowed to publish comment/awareness updates.
  - `EDITOR+`: Full bidirectional Yjs document sync (`y-protocols/sync`) + Awareness (`y-protocols/awareness`).
- **Awareness Payload**:
  ```ts
  interface CollaboratorAwareness {
    user: { id: string; name: string; color: string; avatarUrl?: string };
    cursor: { x: number; y: number } | null;
    selectedIds: string[];
    activeTool: string;
  }
  ```
