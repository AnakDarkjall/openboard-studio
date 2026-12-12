# OpenBoard Studio — Technical Architecture

## 1. Overview

**OpenBoard Studio** is an open-source, self-hostable collaborative infinite-canvas whiteboard platform designed for high-frequency visual thinking, diagramming, and real-time multi-user workshops.

This architecture prioritizes:
1. **60 FPS Canvas Performance**: Strict separation between canvas rendering layers, imperative/memoized Konva primitives, and minimal React reconciliation during high-frequency interactions (pan, zoom, drag, freehand strokes).
2. **Strict Type Safety**: End-to-end TypeScript (`strict: true`, `noUncheckedIndexedAccess: true`) with shared domain contracts in `packages/shared`.
3. **CRDT-Ready Data Modeling**: Whiteboard objects are modeled as flat, ID-indexed records (`Record<string, BoardObject>`) with deterministic z-order (`zIndex` / fractional ordering) so Phase 4 Yjs synchronization (`Y.Map`) maps cleanly without structural rewrites.
4. **Zero Mandatory Paid Dependencies**: 100% open-source runtime stack (React, Konva, Zustand, Fastify, Prisma, PostgreSQL, Yjs, MinIO).
5. **Backend-Enforced Security**: All board, folder, and workspace permissions are validated on the Fastify API and WebSocket server; frontend UI controls only mirror server capabilities.

---

## 2. Repository Structure

Because the parent workspace (`Gemini Neon Project`) contains an existing static portfolio site (`index.html`, `assets/`, `css/`, `data/`, `js/`, `PANDUAN_EDIT.md`), **OpenBoard Studio** is cleanly isolated in `openboard-studio/` using **npm workspaces**:

```text
openboard-studio/
├── package.json                  # Workspace root & unified scripts
├── .env.example                  # Environment variable template
├── README.md                     # Quick start & project guide
├── ARCHITECTURE.md               # System architecture & technical risks
├── DEVELOPMENT_PLAN.md           # Phased implementation roadmap
├── DATABASE_SCHEMA.md            # PostgreSQL / Prisma schema blueprint
├── API_DOCUMENTATION.md          # REST & WebSocket API specification
├── FEATURE_STATUS.md             # Live feature completion tracker
├── CHANGELOG.md                  # Release & milestone history
├── packages/
│   └── shared/                   # Shared TypeScript types & viewport/geometry math
└── apps/
    ├── web/                      # React + Vite + Tailwind CSS + Konva + Zustand frontend
    └── server/                   # Fastify + Prisma + Yjs backend (Phase 3–4)
```

---

## 3. High-Level System Architecture

```mermaid
flowchart LR
    subgraph Client["Browser Client (apps/web)"]
        UI["React UI Shell<br/>(Dashboard, Toolbars, Properties)"]
        Store["Zustand Stores<br/>(Theme, Dashboard, Viewport, Selection)"]
        Canvas["Konva / React-Konva<br/>Infinite Canvas Engine"]
        YClient["Yjs Doc + y-websocket<br/>(Phase 4)"]
    end

    subgraph Server["Backend Services (apps/server — Phase 3–4)"]
        API["Fastify REST API<br/>(Auth, Boards, Folders, Export)"]
        WS["Yjs WebSocket Gateway<br/>(Auth + RBAC + Presence)"]
        Prisma["Prisma ORM"]
    end

    subgraph Storage["Self-Hosted Infrastructure"]
        PG[("PostgreSQL<br/>Metadata + Yjs Snapshots")]
        S3[("MinIO / S3<br/>Images & Thumbnails")]
    end

    UI <--> Store
    Store <--> Canvas
    Canvas <--> YClient
    UI -->|HTTPS JSON| API
    YClient <-->|WSS CRDT + Awareness| WS
    API --> Prisma
    WS --> Prisma
    Prisma --> PG
    API -->|Presigned URLs| S3
```

---

## 4. Infinite Canvas Engine Architecture

### 4.1 Coordinate System
The canvas operates in two coordinate spaces:
- **Screen space** `(sx, sy)`: Pixel coordinates relative to the Konva stage container top-left.
- **World space** `(wx, wy)`: Infinite logical whiteboard coordinates (in world units; at `scale = 1`, 1 world unit = 1 CSS pixel).

Viewport state is represented as `{ x: number, y: number, scale: number }`, where `(x, y)` is the screen-space position of world origin `(0, 0)`:

- **Screen → World**: `wx = (sx - x) / scale`, `wy = (sy - y) / scale`
- **World → Screen**: `sx = wx * scale + x`, `sy = wy * scale + y`
- **Cursor-Centered Zoom**: Given pointer `(px, py)` and new clamped scale `s'`, keep world point `w = screenToWorld(p)` fixed under the pointer:
  - `x' = px - wx * s'`
  - `y' = py - wy * s'`

Zoom bounds are clamped to `[0.05, 8.0]` (5% to 800%) with smooth logarithmic stepping for trackpad pinch (`ctrlKey` + `wheel`) and deterministic zoom stops for toolbar buttons / shortcuts.

### 4.2 Konva Layer Hierarchy
To avoid unnecessary canvas redraws and hit-graph recomputations, the Stage is separated into dedicated layers:

1. **Grid Layer (`listening={false}`)**:
   - Renders adaptive dot or line grid using Konva custom `Shape` `sceneFunc` directly from the current viewport bounds.
   - Dynamically scales grid spacing (`major` / `minor` subdivisions) as the user zooms out so the grid never becomes visually noisy or expensive to draw.
   - Zero hit-testing overhead (`listening={false}`).
2. **Board Content Layer** *(Phase 1: demo/reference canvas anchor & Phase 2: frames, shapes, sticky notes, text, freehand strokes, images, connectors)*:
   - Each object is a memoized Konva component keyed by `id`.
   - Object transforms commit back to store on drag/transform end (with live visual transform handled inside Konva's scene graph) to prevent React re-render storms.
3. **Interaction & Overlay Layer** *(Phase 2 & 4)*:
   - Selection marquee box, Konva `Transformer`, connector anchor handles, snapping alignment guides, and remote collaborator cursors.

### 4.3 Navigation Controls
- **Wheel / Trackpad Pan**: Two-finger scroll pans smoothly (`deltaX`, `deltaY`).
- **Wheel / Pinch Zoom**: `Ctrl/Cmd + Wheel` (standard trackpad pinch-to-zoom) or bare vertical scroll (configurable zoom mode; default cursor-centered zoom on `Ctrl/Cmd + Wheel` or mouse wheel when wheel-zoom mode is enabled, plus intuitive pinch/pan detection).
- **Hand Tool (`H`) & Spacebar Temporary Pan (`Space + Drag`) & Middle-Mouse Drag**: Dragging anywhere pans the viewport without disturbing object selection.
- **Minimap**: Real-time interactive viewport indicator supporting click-to-jump and drag-to-pan across world bounds.

---

## 5. Frontend State Management

Zustand stores are cleanly partitioned by update frequency and persistence lifecycle:

| Store | Responsibility | Persistence |
|---|---|---|
| `themeStore` | Light / dark theme preference + DOM `dark` class sync | `localStorage` |
| `dashboardStore` | Workspaces, folders, boards metadata, favorites, templates, search/filter/sort | `localStorage` (Phase 1–2) → Fastify REST API (Phase 3) |
| `canvasStore` | Active board viewport `(x, y, scale)`, active tool, grid style/visibility, snap-to-grid, minimap & properties panel state, save status, context menu state | Per-board viewport persisted in `localStorage` (Phase 1); synced with board document later |
| `boardDocumentStore` *(Phase 2)* | Flat `objects` map, selection set, clipboard, undo/redo history stack | Local persistence (Phase 2) → PostgreSQL + Yjs CRDT (Phase 3–4) |

---

## 6. Backend, Persistence & Collaboration Blueprint (Phases 3–4)

- **Fastify + TypeScript**: Schema-validated REST endpoints using Zod/JSON Schema, Helmet security headers, CORS, rate limiting, and structured Pino logging.
- **Authentication**: Argon2id password hashing (`argon2`), HTTP-only `SameSite=Lax` signed session cookies backed by PostgreSQL `sessions` table (instant revocation), plus time-limited password reset tokens and scoped guest tokens for public-link boards.
- **Persistence**:
  - Board metadata (`boards`, `folders`, `workspaces`, `board_members`) in PostgreSQL via Prisma.
  - Yjs state persisted via append-only binary update log (`board_updates`) periodically compacted into `board_snapshots` to guarantee crash recovery and version history.
  - Binary assets (images, thumbnails) uploaded directly to MinIO/S3 via backend-authorized presigned URLs after MIME & size validation.
- **RBAC Enforcement**:
  - Roles: `OWNER > ADMIN > EDITOR > COMMENTER > VIEWER`.
  - Every HTTP handler and WebSocket connection resolves effective role from `board_members`, workspace membership, or share link permissions before allowing read, comment, mutate, or admin operations.

---

## 7. Technical Risks & Mitigations

| # | Risk | Impact | Likelihood | Mitigation |
|---|---|---|---|---|
| 1 | **Canvas performance degradation with 1,000+ objects** | High | Medium | Separate static/grid Konva layers (`listening={false}`), memoize object nodes, keep transient drag coordinates inside Konva nodes before committing, implement viewport culling & layer caching in Phase 6. |
| 2 | **React 19 + `react-konva` reconciler compatibility** | High | Low | Use `react-konva@^19.3.2` paired with `react@^19.3.1` and `konva@^10.11.0`, verified with unit & browser tests in Phase 1. |
| 3 | **Cross-platform trackpad vs mouse wheel behavior** | Medium | High | Handle `e.evt.ctrlKey` (pinch-zoom on Windows/macOS trackpads) separately from pan deltas, normalize `deltaMode` (pixel vs line vs page), and provide a canvas input mode toggle (Auto / Mouse Zoom / Trackpad Pan) plus explicit zoom controls and keyboard shortcuts. |
| 4 | **Rich text / sticky note editing overlay misalignment at arbitrary zoom/pan** | High | Medium | Compute HTML `<textarea>` / editor overlay geometry exclusively via `worldToScreen()` + CSS `transform: scale(viewport.scale)` anchored to `transform-origin: top left`, re-synced on viewport change. |
| 5 | **Docker not installed on current local dev host** | Medium | High (Confirmed) | Keep Phase 1–2 frontend 100% runnable via `npm run dev` with zero container requirements. In Phase 3, ship production `Dockerfile` & `docker-compose.yml` alongside clear native PostgreSQL / local filesystem fallback storage adapter for Docker-less local development. |
| 6 | **Yjs document growth & server restart data loss (Phase 4)** | High | Medium | Persist every Yjs incremental update transactionally to PostgreSQL (`board_updates`), compact into periodic `board_snapshots`, and replay snapshot + tail updates on room hydration. |
| 7 | **Existing unrelated files in workspace root** | Medium | Mitigated | Isolate OpenBoard Studio inside `openboard-studio/` so the existing static portfolio site in the parent folder remains completely untouched. |
