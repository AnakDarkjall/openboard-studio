# OpenBoard Studio

**OpenBoard Studio** is an open-source, self-hostable collaborative infinite-canvas whiteboard platform built with React, TypeScript, Konva, Zustand, Fastify, PostgreSQL/SQLite, Prisma ORM, Yjs, and MinIO/S3.

> **Status**: **v1.0.0 — All 7 Development Phases Completed & Verified** (Infinite Canvas Engine, Full Whiteboard Authoring Suite, Fastify + Prisma/SQLite Persistence, Auth & 5-Tier RBAC, Yjs Real-Time Collaboration, Frames, Threaded Comments & Reactions, Dot-Voting, Synced Workshop Timer, Presentation Mode, Version History & Restoration, 2,200+ Object Viewport Culling, Security Hardening, WCAG 2.1 AA Accessibility, Playwright E2E Suite, and Optional Zero-Dependency AI Studio).

---

## Documentation

- [ARCHITECTURE.md](./ARCHITECTURE.md) — System design, canvas coordinate math, layer hierarchy, and technical decisions
- [DEVELOPMENT_PLAN.md](./DEVELOPMENT_PLAN.md) — Complete 7-phase implementation roadmap
- [FEATURE_STATUS.md](./FEATURE_STATUS.md) — Complete checklist of all delivered and verified capabilities
- [DATABASE_SCHEMA.md](./DATABASE_SCHEMA.md) — PostgreSQL Prisma ORM & local SQLite WAL persistence schema
- [API_DOCUMENTATION.md](./API_DOCUMENTATION.md) — REST, AI Studio, and Yjs WebSocket API specification
- [CHANGELOG.md](./CHANGELOG.md) — Complete release history (`0.1.0` → `1.0.0`)

---

## Tech Stack

| Layer | Technology |
|---|---|
| Frontend | React 19, TypeScript (strict), Vite 8, Tailwind CSS v4, Konva.js, React-Konva, Zustand, Lucide Icons, lazy-loaded `jsPDF` |
| Backend | Node.js, Fastify 5, TypeScript (strict), Prisma ORM 6, PostgreSQL (production) + built-in `node:sqlite` WAL (zero-Docker local dev), Zod |
| Realtime Collaboration | Yjs, `y-websocket`, `y-protocols`, `@fastify/websocket`, Awareness live cursors & presence |
| Object Storage | MinIO / S3-compatible storage (`@aws-sdk/client-s3`) + local filesystem driver |
| Optional AI Studio | Built-in free offline NLP & layout engine (default) + optional self-hosted Ollama / OpenAI-compatible adapter |
| Testing | Vitest, React Testing Library, Playwright Chromium E2E |
| Infrastructure | Docker, Docker Compose, Nginx reverse proxy |

---

## Getting Started (Local Development)

### Prerequisites
- Node.js `>= 20` (tested on `v24.21.0`)
- npm `>= 10` (tested on `v11.19.0`)

### Install & Run
```bash
cd openboard-studio
npm install
npm run prisma:generate

# Terminal 1 — Fastify API & Yjs WebSocket Server (http://localhost:4000)
npm run dev:server

# Terminal 2 — Vite React Frontend (http://localhost:5173)
npm run dev
```

Default seeded local demo owner credentials:
- **Email**: `alex@openboard.local`
- **Password**: `OpenBoard123!`

### Self-Hosted Production Deployment (Docker Compose)
```bash
cp .env.example .env
docker compose up --build -d
```

### Verification Scripts
```bash
npm run typecheck   # Strict TypeScript check across shared, server, and web
npm run test        # Run all 58 Vitest unit, API, security, and UI tests
npm run build       # Build shared library, Fastify server, and code-split web bundle
npm run test:e2e    # Run Playwright Chromium E2E & 2,200-object stress tests
```

---

## Core Keyboard Shortcuts

| Shortcut | Action |
|---|---|
| `V` / `H` / `Space` (hold) | Select tool / Hand pan tool / Temporary pan |
| `N` / `T` / `S` / `L` / `D` / `I` / `F` / `C` | Sticky Note / Text / Shape / Connector / Pen / Image / Frame / Comment |
| `Ctrl/Cmd + Z` / `Ctrl/Cmd + Shift + Z` | Undo / Redo (atomic Undo across edits & AI actions) |
| `Ctrl/Cmd + C / X / V / D` | Copy / Cut / Paste / Duplicate |
| `Ctrl/Cmd + G` / `Ctrl/Cmd + Shift + G` | Group / Ungroup selection |
| `Ctrl/Cmd + F` | In-board search across stickies, text, shapes, connectors & frames |
| `Ctrl/Cmd + + / - / 0` / `Shift + 1` | Zoom in / Zoom out / Reset 100% / Fit board to view |
| `G` / `Shift + G` / `M` / `P` | Cycle grid / Toggle snap / Toggle minimap / Toggle properties |
| `?` / `Esc` | Open Keyboard Shortcuts & Accessibility modal / Exit mode or clear selection |
