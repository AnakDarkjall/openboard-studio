# OpenBoard Studio — Phased Development Plan

## 1. Repository & Safety Decision

Inspection of the parent workspace (`Gemini Neon Project`) identified an existing standalone static HTML/CSS/JS portfolio website (`index.html`, `PANDUAN_EDIT.md`, `assets/`, `css/`, `data/`, `js/`) with no Git repository or Node.js project files.

To preserve existing user files untouched while keeping **OpenBoard Studio** clean, modular, and self-contained, all OpenBoard Studio code and documentation live inside `openboard-studio/`.

---

## 2. Phase Overview

| Phase | Focus | Key Deliverables | Status |
|---|---|---|---|
| **Phase 1** | Foundation | Architecture docs, strict TS monorepo, responsive dashboard, workspace layout, Konva infinite canvas engine with pan/zoom/grid/minimap/context menu | **Active** |
| **Phase 2** | Whiteboard Engine | Sticky notes, rich text, shapes, smart connectors, freehand drawing, images, selection/marquee/transform, grouping, clipboard, object undo/redo | Pending approval |
| **Phase 3** | Persistence | Fastify backend, PostgreSQL + Prisma schema, board/folder/workspace APIs, autosave, MinIO/S3 assets, PNG/SVG/PDF/JSON export & JSON import, Docker Compose | Pending approval |
| **Phase 4** | Collaboration & Auth | Registration/login/sessions/password reset, guest access, backend RBAC (Owner/Admin/Editor/Commenter/Viewer), Yjs + `y-websocket`, live cursors, presence, crash recovery | Pending approval |
| **Phase 5** | Advanced Features | Frames, comments, reactions, voting, workshop timer, templates, presentation mode, board version history & restore, object locking, in-board search | Pending approval |
| **Phase 6** | Optimization & QA | Large board benchmarks (2,000+ nodes), viewport culling, Konva caching, Playwright E2E suite, security testing, WCAG accessibility, responsive refinements | Pending approval |
| **Phase 7** | Optional AI | Optional provider-agnostic AI plugin (Ollama / OpenAI-compatible): mind maps, sticky generation & clustering, brainstorming summary, flowcharts | Pending approval |

---

## 3. Phase 1 — Foundation (Detailed Execution Plan)

### Objectives
Deliver a rock-solid, tested, desktop-first whiteboard foundation and responsive board dashboard with zero dead controls and accurate infinite-canvas coordinate mathematics.

### Task Breakdown
1. **Monorepo & Strict TypeScript Toolchain**
   - npm workspaces: `@openboard/shared` (`packages/shared`), `@openboard/web` (`apps/web`), plus documented `apps/server` placeholder for Phase 3.
   - Strict TypeScript (`strict: true`, `noUncheckedIndexedAccess: true`), Vite 8, Tailwind CSS v4, Konva 10 + React-Konva 19, Zustand 5, Vitest 5.
2. **Shared Domain Contracts & Geometry Engine (`@openboard/shared`)**
   - Domain types for workspaces, folders, boards, templates, permissions, viewport state, canvas settings, and Phase 2 whiteboard objects.
   - Pure unit-tested viewport math: `screenToWorld`, `worldToScreen`, `zoomAtPoint`, `clampZoom`, `getNextZoomStep`, `snapValue`, `snapPoint`, `getVisibleWorldBounds`, `computeAdaptiveGridStep`, `fitBoundsToViewport`, `centerViewportOnPoint`.
3. **Theme System & Responsive Dashboard**
   - Light & Dark themes with system preference detection and `localStorage` persistence.
   - Workspace switcher & creation, folder creation/filtering/deletion, All / Recent / Favorites views, live `Ctrl+K` search, sort modes, Grid & List views.
   - Template gallery (5 blueprints with schematic SVG previews).
   - Full board lifecycle: Create, Open, Rename, Duplicate, Favorite, Move to Folder, Delete (with confirmation modal), empty states, and toast feedback.
4. **Application Layout & Infinite Canvas Engine**
   - **Top Navigation**: Back to dashboard, logo, inline-editable board title, favorite toggle, real Save Status indicator (`Saved`, `Saving...`, `Offline`, `Save failed`), viewport Undo/Redo, collaborator avatar presence, Share modal, theme toggle, properties panel toggle.
   - **Left Toolbar**: Complete 10-tool vertical floating bar (`Select`, `Hand/Pan`, `Sticky Note`, `Text`, `Shape`, `Connector`, `Freehand`, `Upload Image`, `Frame`, `Comment`) with keyboard shortcuts and transparent Phase 2/5 indicator banners for upcoming authoring tools.
   - **Infinite Canvas (`Konva` + `React-Konva`)**:
     - Adaptive infinite dot/line grid (`listening={false}`) + toggleable `(0, 0)` origin axes.
     - Smooth panning via Hand tool (`H`), `Space + Drag`, middle-mouse drag, and trackpad two-finger scroll.
     - Smooth cursor-centered zooming via pinch (`Ctrl/Cmd + Wheel`), discrete mouse wheel, zoom buttons, preset dropdown, slider, and keyboard shortcuts (`Ctrl + / - / 0`, `Shift + 1`).
     - Live snap-to-grid visual reticle and coordinate readout.
     - Starter template blueprint rendered in world space so zoom/pan/fit/minimap navigation is immediately verifiable.
   - **Zoom Controls HUD, Interactive Minimap & Context Menu**:
     - Click/drag minimap navigation synced with viewport bounds.
     - Right-click canvas context menu with world coordinates, center/zoom actions, grid/snap toggles, and copy coordinates.
   - **Contextual Properties Panel**:
     - Live camera controls (zoom slider, center X/Y jump inputs, cursor readout, wheel mode selector, grid style/spacing, snap-to-grid, origin axes, canvas tint) plus structured Object Inspector ready for Phase 2 bindings.

### Phase 1 Acceptance & Verification Gates
- `npm run typecheck` passes with 0 errors across `@openboard/shared` and `@openboard/web`.
- `npm run test` passes all geometry unit tests and React component/store tests.
- `npm run build` produces clean production bundles.
- Live verification in Chromium confirms Dashboard workflows, Light/Dark theme, opening a board, smooth pan & cursor-centered zoom, minimap click-pan, context menu, and zero runtime console errors.

---

## 4. Phase 2–7 High-Level Milestones (Awaiting Phase 1 Approval)

### Phase 2 — Whiteboard Engine
- Normalized `boardDocumentStore` with command-based Undo/Redo and local board snapshot persistence.
- Full creation, editing, multi-selection marquee, Konva `Transformer` resize/rotate, grouping/ungrouping, layering, clipboard (copy/cut/paste/duplicate), and Properties Panel binding for: Sticky Notes, Rich Text, 9 Shapes, Smart Connectors (straight/elbow/curved + dynamic attachment), Freehand (pen/highlighter/eraser), and Images (upload/drag-drop/clipboard paste/crop).

### Phase 3 — Persistence & Self-Hosted Backend
- Fastify + TypeScript API in `apps/server`, Prisma ORM + PostgreSQL migrations matching `DATABASE_SCHEMA.md`.
- MinIO/S3 presigned asset pipeline + local filesystem fallback for Docker-less local dev.
- Debounced autosave with offline queue & error recovery, plus lossless PNG, SVG, PDF, and JSON export/import.
- Production `Dockerfile` and `docker-compose.yml` (`web`, `server`, `postgres`, `minio`).

### Phase 4 — Real-Time Collaboration & Authentication
- Argon2id auth, HTTP-only sessions, password reset flow, user profile, and guest links.
- Yjs `Y.Doc` + `y-websocket` server with PostgreSQL incremental update logging & snapshot compaction.
- Live collaborator cursors, presence avatars, real-time text editing, and strict server-side RBAC (`Owner`, `Admin`, `Editor`, `Commenter`, `Viewer`).

### Phase 5 — Advanced Workshop Features
- Navigable Frames (auto-capturing and moving contained objects), anchored Comments & Reactions, Voting sessions, shared Countdown Timer, Presentation mode, Board Version History with restore, Object Locking, and In-Board Search.

### Phase 6 — Optimization, Security & Accessibility
- Stress-testing with 2,000+ objects, quadtree/bounds viewport culling, Konva node caching, Playwright E2E test suite, RBAC penetration tests, keyboard accessibility, and responsive layout hardening.

### Phase 7 — Optional AI Features
- Opt-in AI module disabled by default; supports self-hosted local models (Ollama) or user-supplied OpenAI-compatible endpoints to generate mind maps, sticky clusters, flowcharts, and board summaries.
