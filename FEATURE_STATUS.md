# OpenBoard Studio — Feature Status

Last updated: 2026-11-29  
Active Phase: **v1.3.0 — Stickers, Emojis, Live Animated GIFs & Custom Sticker Maker (Completed & Verified)**

Status legend: `[ ]` Not Started · `[~]` In Progress · `[x]` Completed & Verified

---

## Phase 1 — Foundation
- [x] Workspace inspection & existing project safety isolation (`openboard-studio/`)
- [x] Core project documentation (`ARCHITECTURE.md`, `DEVELOPMENT_PLAN.md`, `DATABASE_SCHEMA.md`, `API_DOCUMENTATION.md`, `FEATURE_STATUS.md`, `README.md`, `CHANGELOG.md`)
- [x] Monorepo setup (`packages/shared`, `apps/web`, `apps/server`) & strict TypeScript config
- [x] Shared viewport & geometry math library with unit tests
- [x] Light & dark theme system with persistence
- [x] Responsive dashboard (workspaces, folders, recent/all/favorites, search, sort, board CRUD, duplicate, rename, empty states)
- [x] Starter template gallery (5 blueprints with schematic SVG previews)
- [x] Workspace layout (Top Navigation, Left 10-tool Toolbar, Contextual Properties Panel)
- [x] Infinite Canvas Engine (Konva + React-Konva): smooth pan, cursor-centered zoom, trackpad/mouse wheel handling, spacebar/hand/middle-click pan
- [x] Adaptive grid background (dots/lines/none) & snap-to-grid toggle with live reticle
- [x] Zoom controls HUD & interactive click/drag Minimap navigation
- [x] Canvas context menu & keyboard shortcuts
- [x] Phase 1 verification

---

## Phase 2 — Whiteboard Engine
- [x] Board document store (`boardDocumentStore`) with 60-step Undo/Redo history stack (`Ctrl+Z` / `Ctrl+Shift+Z` / `Ctrl+Y`)
- [x] Starter template real object seeding
- [x] Sticky notes (8-color palette, folded corner styling, inline world-projected editing, font size, alignment, resize, drag, duplicate, delete)
- [x] Rich text boxes (font family, font size, bold/italic, text color, alignment, resizable bounding box, inline editing)
- [x] Shapes — all 9 kinds (rectangle, rounded rectangle, circle, ellipse, triangle, diamond, polygon, line, arrow) + inline shape labels
- [x] Smart connectors (straight, elbow, curved Bezier, 4 arrowhead types, magnetic anchor ports, 60fps live rerouting, labels, safe detachment)
- [x] Freehand drawing (Pen, translucent Highlighter, interactive stroke Eraser)
- [x] Images (file upload, OS drag-and-drop, clipboard paste `Ctrl+V`, resize, rotate, interactive Crop overlay)
- [x] Multi-selection marquee box, Transformer resize/rotate, Grouping/Ungrouping, Copy/Cut/Paste/Duplicate, Alignment, Layer ordering, Locking
- [x] Live Minimap & live Properties Panel binding
- [x] Phase 2 verification

---

## Phase 3 — Persistence & Backend
- [x] Fastify 5 + TypeScript backend (`apps/server`) with CORS, Multipart uploads, Zod validation, structured errors
- [x] Production PostgreSQL Prisma ORM schema + `PrismaPostgresRepository` + local SQLite WAL repository
- [x] Full Workspaces, Folders, Boards, Duplicate, Document Autosave, and Asset REST APIs (`/api/v1/*`)
- [x] Reliable frontend API integration, deep-link reload hydration, debounced autosave with `keepalive` unload flush, clear save states
- [x] MinIO / S3-compatible object storage (`S3AssetStorage`) + local disk storage (`LocalFileAssetStorage`)
- [x] Lossless Export & Import: PNG (2× Retina), SVG Vector, PDF (`jsPDF`), JSON Export, and JSON Import
- [x] Docker & Docker Compose infrastructure
- [x] Phase 3 verification

---

## Phase 4 — Real-Time Collaboration & Auth
- [x] User registration, login, logout, salted `scrypt` password hashing, HTTP-only signed session cookies (`obs_session`) with instant server revocation
- [x] User profile modal (display name, live cursor accent color, sign out) & full Password Reset request + token confirm flow
- [x] Private board protection (`401`/`403` on HTTP, `4401`/`4403` on WebSocket) & scoped Guest access via revocable share links
- [x] Backend-enforced 5-tier RBAC (`Owner > Admin > Editor > Commenter > Viewer`) validated on every HTTP route and WebSocket Yjs sync frame
- [x] Real Share & Permissions modal (invite registered users by email, update/remove roles, generate/copy/revoke share links with guest toggle)
- [x] Yjs CRDT synchronization + Fastify `@fastify/websocket` server (`/ws/boards/:boardId`) + `y-websocket` `WebsocketProvider` client
- [x] Live collaborator cursors, remote selection rings, real-time streaming text updates, clickable online presence avatars, and connection/reconnection badges
- [x] Persistent CRDT recovery across server restarts (`board_yjs_states` + `boards.document_json` sync)
- [x] Phase 4 verification (strict TypeScript check across all 3 workspaces, 39/39 unit/API/WebSocket/UI tests passing, full production builds, live multi-tab Chromium QA)

---

## Phase 5 — Advanced Features
- [x] Frames (create via `F` click or drag with aspect presets, inline & inspector rename, resize, automatic contained-object drag/nudge movement, SVG/PNG/PDF export & Minimap support, Frames Navigator drawer)
- [x] Comments & reactions (Comment tool `C`, world-projected canvas pins, threaded replies, 6-emoji reaction toggles, resolve/reopen, delete, Open/Resolved/All drawer filters, backend-enforced `COMMENTER+` RBAC)
- [x] Voting sessions (start configurable dot-voting sessions, floating canvas `+`/`-` vote badges, server-enforced `votesPerUser` limits, close session & ranked Top-Voted Leaderboard with click-to-focus)
- [x] Workshop timer (preset durations, live `MM:SS` countdown pill, progress bar, start/pause/reset, Web Audio chime, live Yjs peer sync via `doc.getMap('workshop')`)
- [x] Templates (new **Sprint Retrospective Deck** 3-Frame blueprint + in-board Templates drawer to drop starter templates at viewport center)
- [x] Presentation mode (distraction-free full-screen Frame slide walkthrough, auto-camera framing, Prev/Next/dot strip controls, keyboard `ArrowLeft`/`ArrowRight`/`Space`/`Esc`)
- [x] Board version history & restoration (named version checkpoints persisted in SQLite/PostgreSQL, non-destructive restoration with automatic pre-restore safety backup, live Yjs room broadcast, `ADMIN+` RBAC)
- [x] Object locking & in-board search (`Ctrl+F` floating search bar matching stickies, text, shapes, connectors, frames, and images with `Prev`/`Next` cycling and camera centering)
- [x] Phase 5 verification (strict TypeScript check across all 3 workspaces, 46/46 unit/API/WebSocket/UI tests passing, full production builds, live Chromium QA with 0 console/HTTP errors)

---

## Phase 6 — Optimization & Quality Hardening
- [x] Large board stress testing (2,200+ objects verified in Vitest + real Chromium Playwright E2E) & spatial viewport culling (`cullObjectsToBounds` culling >91% of off-screen nodes while preserving active transforms)
- [x] Memory & rendering optimization (HiDPI 2D `<canvas>` Minimap replacing per-object SVG DOM nodes, Konva `perfectDrawEnabled={false}` + `shadowForStrokeEnabled={false}` + adaptive `lowDetailMode`, adaptive Undo history depth bounds, lazy-loaded `jsPDF` & Vite vendor chunk splitting reducing entry bundle by 75%)
- [x] Playwright E2E test suite (`apps/web/e2e/openboard.spec.ts` + `npm run test:e2e`, 3/3 Chromium specs passing)
- [x] Security hardening & RBAC audit tests (defensive HTTP security headers, sliding-window auth rate limiting with `429 RATE_LIMITED`, upload magic-byte verification, SVG XSS sanitization + sandbox CSP header, strict `path.relative` traversal guard, 5 dedicated security audit tests)
- [x] Accessibility (WCAG 2.1 AA) & responsive polish (global `:focus-visible` outlines, `prefers-reduced-motion` support, Skip-to-Canvas landmark link, `<main>` landmark, `aria-live="polite"` status announcer, Keyboard Shortcuts & Accessibility modal (`?`), fixed nested `<button>` in `BoardCard`, inline SVG favicon, tablet `<960px` auto-collapse of `PropertiesPanel`)
- [x] Phase 6 verification (0 TS errors, 54/54 Vitest tests passing, clean code-split builds, 3/3 Playwright Chromium E2E tests passing with 0 console errors)

---

## Phase 7 — Optional AI Integration
- [x] Optional provider-agnostic AI adapter (`apps/server/src/ai/providerAdapter.ts`): free offline built-in local engine active by default + optional self-hosted Ollama / OpenAI-compatible endpoint support with automatic graceful fallback and `EDITOR+` backend RBAC
- [x] Mind map generation from text/outlines (radial collision-free shapes + curved smart connectors)
- [x] Sticky note generation from descriptions & automatic thematic clustering into color-coded Frames (non-destructive, 1-click atomic Undo)
- [x] Brainstorming summarization (extracts themes & action items onto a canvas Summary Frame)
- [x] Flowchart generation (start/end pills, process steps, decision diamonds with `Yes`/`No` routed connectors)
- [x] Phase 7 verification (0 TS errors, 58/58 Vitest tests passing, clean production builds, 4/4 Playwright Chromium E2E tests passing with 0 console errors)

---

## Formats & Flows — Tahap F1 (Interactive Canvas Formats)
- [x] **Formats & Flows** launcher menu (`FormatsMenuPopover.tsx`) integrated into `LeftToolbar.tsx` with clear Tahap F2 roadmap items (`Engage activities`, `Talktrack`, `Flows`)
- [x] **Doc** (`DocFormatWidget.tsx`): collaborative Markdown/Preview doc on canvas with live interactive task checklists (`- [ ]`/`- [x]`), word/task counters, and 1-click **Extract** into canvas Sticky Notes
- [x] **Table ↔ Kanban ↔ Timeline Live Cross-Format Sync** (`TableFormatWidget.tsx`, `KanbanFormatWidget.tsx`, `TimelineFormatWidget.tsx`): shared `datasetId` synchronization (`syncDatasetRecords`, `spawnLinkedDatasetView`), `Synced (N)` badges, CSV export, 4-column Kanban card movement, interactive Gantt duration/shift bars, and single-step atomic Undo/Redo + Yjs CRDT sync
- [x] **Matrix** (`MatrixFormatWidget.tsx`): interactive `Impact × Effort`, `SWOT`, `Eisenhower`, and `3×3` prioritization grids with editable axis labels, per-cell quick items, and automatic detection of canvas sticky notes dropped over quadrants
- [x] **Prototype** (`PrototypeFormatWidget.tsx`): interactive Mobile/Desktop UI wireframes with multi-screen tabs, element builder (`navbar`, `hero`, `card`, `input`, `button`, `text`, `image-placeholder`), hotspot screen linking, and live click-through **Preview Mode** with Back navigation history
- [x] **Diagram & Slides** (`formatFactories.ts`): 1-click editable decision flowchart generator & 3-slide 16:9 presentation deck ready for Presentation Mode
- [x] Full platform integration: Konva backing cards & smart connector magnetic ports (`BoardObjectNode.tsx`, `InfiniteCanvas.tsx`), spatial viewport culling, `PropertiesPanel`, HiDPI `Minimap`, `Ctrl+F` search, lossless SVG/PNG/PDF/JSON export & import, and SQLite/PostgreSQL persistence
- [x] Tahap F1 verification (0 TS errors, 61/61 Vitest tests passing, clean production builds, 5/5 Playwright Chromium E2E tests passing with 0 console errors)

## Formats & Flows — Tahap F2 (Engage Activities, Talktrack & Visual AI Flows)
- [x] **Engage activities** (`EngageFormatWidget.tsx`): interactive **Live Poll** (real-time animated percentage bars, toggleable per-participant voting, add/remove options, close/reopen/reset), animated **Spinner Wheel** (colorful SVG wheel with smooth deterministic landing & segment editor), and **Quick Quiz** (multi-question quiz with live response tallies & Reveal Answer highlight)
- [x] **Talktrack** (`TalktrackFormatWidget.tsx`): asynchronous audio + camera walkthrough recorder using browser `MediaRecorder API` persisted to `/api/v1/boards/:id/assets` (with strict audio binary magic-byte validation for WebM/OGG/WAV/MP3/M4A), mic-free Guided View Tour recorder, audio file upload, and timed **Camera Walkthrough Chapters** that automatically glide the canvas viewport during playback
- [x] **Visual AI Flows** (`FlowNodeFormatWidget.tsx`, `flowRunner.ts`, `flowExecutor.ts`): canvas Flow Step Nodes with visual Input/Output ports, connected upstream context resolution (`ConnectorObject` inputs & upstream generated outputs), per-step Task Bar (prompt, 10 native output formats, local/Ollama/OpenAI-compatible engine selector), `POST /api/v1/boards/:id/flows/execute` (`EDITOR+` RBAC), sequential **Run Flow** chained execution, `+ Next Step` builder, and 1-click **3-Step Visual AI Flow** starter (`Doc → Matrix → Table`)
- [x] Full platform integration across `FormatsMenuPopover` (unobstructed canvas center placement + auto-fit for multi-step flows & slide decks), Konva backing cards & smart connectors, `PropertiesPanel`, HiDPI `Minimap`, `Ctrl+F` search, SVG/PNG/PDF/JSON export & import, Yjs real-time sync, and SQLite/PostgreSQL persistence
- [x] Tahap F2 verification (0 TS errors, 64/64 Vitest tests passing, clean production builds, 6/6 Playwright Chromium E2E tests passing with 0 console errors)

---

## Document / PDF-to-Mind Map, Visual Summarization & Free AI Hub (v1.2.0)
- [x] **Multi-Format Document Parser** (`apps/server/src/ai/documentParser.ts`): extracts text & heading hierarchy safely from **PDF (`.pdf` via `unpdf`)**, **Word (`.docx` via `mammoth`)**, **Markdown (`.md`)**, **Plain Text (`.txt`)**, **Paste Long Text**, and **1-Click Canvas Doc (`→ Mind Map`)** with strict binary magic-byte checks (`%PDF-`, ZIP/OOXML, UTF-8), scanned-PDF warnings, and Indonesian/English local structure & TF-IDF NLP extraction
- [x] **All 4 Visual Summarization Layouts** (`apps/server/src/ai/documentVisualizer.ts`): **Radial Mind Map**, **Horizontal Tree Mind Map**, **Visual Executive Summary** (Summary Frame + Key Takeaways Stickies + interactive Action Checklist `Doc`), and **Study Concept Cards** (per-chapter themed Frames + Sticky Notes) with **Ringkas / Standar / Detail** depth controls and 1-click atomic Undo
- [x] **Multi-Provider Free AI Hub** (`apps/server/src/ai/providerAdapter.ts`, `aiSettingsStore.ts`): built-in **100% Free Offline Local Engine** (default) + native **Google Gemini Free Tier API** (`gemini-2.5-flash`), **OpenRouter Free Models** (`openrouter/free` incl. DeepSeek/Llama/Gemma), **Groq Free Tier** (`llama-3.3-70b-versatile`), **Local Ollama**, plus BYOK **DeepSeek**, **ChatGPT (OpenAI)**, **Claude (Anthropic)**, and custom endpoints — all with automatic graceful fallback to local engine
- [x] **Free Web AI Bridge (0 API Key)** (`DocumentToMindMapPanel.tsx`, `documentClientFallback.ts`): 1-click **Copy Smart Prompt** for free **ChatGPT / Claude / Gemini / DeepSeek** web chats + paste JSON/Markdown reply directly onto the canvas
- [x] v1.2.0 verification (0 TS errors, 66/66 Vitest tests passing, clean production builds, 7/7 Playwright Chromium E2E tests passing with 0 console errors)

---

## Stickers, Emojis, Live Animated GIFs & Custom Sticker Maker (v1.3.0)
- [x] **Stickers, Emojis & GIFs Popover** (`StickersPopover.tsx`, `LeftToolbar.tsx`): searchable `All`, `Stickers`, `Emojis`, and `GIFs` tabs right in the left toolbar
- [x] **Die-Cut Vector Stickers & 80+ Curated Emojis** (`stickerCatalog.ts`): 20 original white-bordered die-cut SVG stickers + searchable categorized emoji stamps rendered sharply at any zoom with full 360° Konva Transformer rotation & scaling
- [x] **Live Animated GIFs on Infinite Canvas** (`AnimatedMediaOverlay.tsx`, `InfiniteCanvas.tsx`, `BoardObjectNode.tsx`): world-projected animated `<img>` overlay synced to Konva hit-targets so GIFs play live at 60fps while supporting drag, resize, rotate, grouping, Undo/Redo, and Yjs sync — plus local `.gif` upload, paste GIF URL, built-in offline animated reactions, and optional free live GIPHY search
- [x] **Custom Sticker Maker (`+ Buat Sticker`)** (`CustomStickerModal.tsx`, `stickerProcessor.ts`, `customStickerStore.ts`): upload PNG/JPG/WebP/GIF/SVG, live checkerboard preview, cutout shapes (`Original`, `Rounded`, `Circle`, `Badge`) with tight portrait/landscape bounding boxes, **Magic Remove Background** flood-fill with tolerance slider, contour-hugging **White Die-Cut Sticker Border**, optional caption typography, and persistent **My Stickers** library synced across boards
- [x] **Aspect Ratio Lock (`Ratio Locked` / `Free Size`)** (`objects.ts`, `PropertiesPanel.tsx`, `InfiniteCanvas.tsx`, `imageUpload.ts`): enabled by default on all Stickers, Emojis, GIFs, Custom Stickers, and Uploaded Images (and toggleable on any resizable object) — locks Konva Transformer to 4 proportional corner handles and keeps `Width`/`Height` edits strictly proportional until unlocked
- [x] **Text Box Zero-Stretch Live Reflow & Rich Typography** (`InfiniteCanvas.tsx`, `BoardObjectNode.tsx`, `InlineTextEditor.tsx`, `PropertiesPanel.tsx`, `textLayout.ts`, `textListHelper.ts`): 17 categorized font families, Smart Selection-Aware Auto-List with true hanging indent & marker spacing (both canvas & SVG export), ghost empty-box prevention, custom Line Spacing (`0.80–3.00`) + Letter Spacing + Case (`Aa`/`AA`/`aa`), Underline/Strikethrough, plus Highlight Background Studio (Rainbow Hue slider, Lightness/Opacity sliders, custom color picker, and 9 styles incl. Custom Image fill)
- [x] **Persistent Settings, Workspace Profiles & Saved Text Styles** (`userSettingsStore.ts`, `boardDocumentStore.ts`, `PropertiesPanel.tsx`): auto-remembers all last-used Text, Pen, Sticky, Shape, Connector, Grid, Theme & Custom Background settings across sessions + 1-click Save All Settings, named Workspace Profiles, and reusable Text Style Presets
- [x] **Stabilized Smooth Pen Engine** (`strokeSmoothing.ts`, `InfiniteCanvas.tsx`, `ToolOptionsBar.tsx`): flicker-free imperative Konva drawing with velocity-adaptive lazy-brush stabilizer (`Smooth 0%–85%`, default `60%`), zoom-aware sampling, single-tap dot support, and Chaikin C1 curve smoothing
- [x] **Custom Canvas Background Studio & Auto-Safe Photo Rules** (`BackgroundStudioModal.tsx`, `CanvasBackgroundLayer.tsx`, `backgroundProcessor.ts`, `GridLayer.tsx`): adds **Isometric** & **Cross** grid patterns, 11 curated gradient/seamless texture presets, custom solid colors, and Smart Photo Upload (`JPG/PNG/WebP`, max 10MB, HD normalization, dominant color & busyness detection, **Smart Cover**, **Ambient Contain**, **Soft Frame**, **Seamless 2×2 Mirror Tile**, plus live Blur / Readability Veil / Saturation controls)
- [x] **Connector Pro Variants & Custom Connector JSON/SVG Code Template Studio** (`ConnectorNode.tsx`, `CustomConnectorModal.tsx`, `customConnectorStore.ts`, `ToolOptionsBar.tsx`, `PropertiesPanel.tsx`, `exportImport.ts`): 5 path geometries (`Straight`, `Elbow`, `Rounded Elbow`, `Curved`, `Double` parallel rails) + draggable midpoint bend handle, 5 line styles (`Solid`, `Dashed`, `Dotted`, `Dash-Dot`, `Custom` dash array) + imperative `Animated Flow`, 10 Start/End arrowheads (incl. `Stealth`, `Hollow Circle`, `Diamond`, `Hollow Diamond`, `Bar`, `Crow's Foot ERD`) + Custom SVG `d="..."` arrowheads + 1-click `⇄ Swap Direction`, 3 label badge styles (`Pill`, `Solid`, `Plain`), full SVG export, and 2-way **Visual Builder ↔ Template Code (JSON)** studio with strict safe validator & persistent **My Connectors** library
- [x] **GIPHY Pro & Unified Image/Text Surface Effects** (`StickersPopover.tsx`, `SurfaceEffectsSection.tsx`, `surfaceStyle.ts`, `AnimatedMediaOverlay.tsx`, `BoardObjectNode.tsx`, `PropertiesPanel.tsx`, `exportImport.ts`): 24-item GIPHY pagination (`+24 Load More`), transparent `GIPHY Stickers` mode, 7 category chips, `G/PG/PG-13` rating picker & 10-min cache; plus unified **Highlight Frame**, **Border/Stroke** (`Solid/Dashed/Dotted`), **Corner Radius (`0–Bulat`)**, and **Shadow & Glow (`Off/Soft/Lifted/Hard/Glow`)** across both **Image** (including live animated GIFs!) and **Text Box** panels with SVG export and saved presets
- [x] **Multi-Select Drag Stability & Rigid Connector Translation** (`InfiniteCanvas.tsx`, `boardDocumentStore.ts`): single-leader multi-drag safe against `Konva.Transformer._proxyDrag` secondary events, plus 60fps live preview & atomic translation for selected connectors' free endpoints, manual `controlPoint` bends, and interactive formats
- [x] **Hand-Drawn Vector Doodles & Custom Doodle Studio** (`doodleCatalog.ts`, `customDoodleStore.ts`, `CustomDoodleModal.tsx`, `StickersPopover.tsx`): 32 sketchy hand-drawn SVG vector doodles across 4 categories with live dynamic ink color picker + Custom Doodle Studio (**Sketch Pad** freehand-to-SVG, **Upload SVG/Sketch** with auto white-paper cleanup, and **SVG Path Code**) saved to persistent **My Doodles**
- [x] **Redesigned Dashboard Hero, Bespoke Template Blueprints & Live Board Previews** (`DashboardLayout.tsx`, `TemplateGallery.tsx`, `BoardLivePreview.tsx`, `BoardCard.tsx`): modern Workspace Hero Banner + stats, bespoke vector previews across all 6 templates, and true live project previews rendering actual board objects & screenshots inside every **All Boards** card
- [x] **Miro/Figma Directional Shape Authoring** (`shapeDraft.ts`, `InfiniteCanvas.tsx`): accurate live Konva preview per shape kind, 360° directional `Line`/`Arrow` drag angles (`Shift` 15° snap), and 4-quadrant / 1:1 `Circle`/`Shift` authoring
- [x] **Pro Direct-Drag Image Crop Studio & Zero-Distortion Engine** (`imageCrop.ts`, `ImageCropOverlay.tsx`, `BoardObjectNode.tsx`, `AnimatedMediaOverlay.tsx`, `PropertiesPanel.tsx`, `exportImport.ts`, `BoardLivePreview.tsx`): lossless natural aspect-ratio crop resizing & world anchoring (zero stretched/"lonjong" output + 1-click auto-heal for already-distorted images), direct on-canvas border & corner dragging (8 handles + interior pan + full original dimmed ghost for non-destructive re-cropping + collision-free 4-side toolbar), aspect ratio presets (`Bebas`, `Asli`, `1:1`, `4:3`, `16:9`, `9:16`, `4:5`, `↔` swap), 5 geometric crop masks (`Kotak`, `Rounded`, `Bulat`, `Diamond`, `Hexagon`), Flip H/V, Rotate 90°, Zoom slider, Rule-of-Thirds 3×3 grid, double-click image to crop, and full parity across Konva, animated GIFs, SVG/PNG/PDF export & All Boards live previews
- [x] **Figma-Style Layers Panel** (`LayersPanel.tsx`, `WorkshopDrawer.tsx`, `TopNavigation.tsx`, `boardDocumentStore.ts`): collapsible Layers drawer (`Alt+L` / top-bar Layers button), Frame & Group tree hierarchy, live search + 8 type filters, direct drag-and-drop `zIndex` reordering, inline double-click rename, per-layer Hide/Show (`👁️`) & Lock/Unlock (`🔒`) synced across canvas, Minimap, Dashboard Live Preview & SVG export
- [x] **Sticky Note Pro** (`BoardObjectNode.tsx`, `InlineTextEditor.tsx`, `ToolOptionsBar.tsx`, `PropertiesPanel.tsx`, `exportImport.ts`): 12 colors + custom contrast-aware picker, 7 card styles (*Classic, Taped, Lined, Paper, Gradient, Glass, Neon*), 4 shape/aspect presets, 17 fonts + Bold/Italic + Smart Checklist (`☐`/`☑`), Header Priority Badges, Emoji Reactions, `#tag` chips, Author attribution, and 1-click sibling note creation
- [x] **Pen Pro Engine** (`smartInk.ts`, `InfiniteCanvas.tsx`, `BoardObjectNode.tsx`, `ToolOptionsBar.tsx`, `PropertiesPanel.tsx`, `exportImport.ts`): 7 modes (**Pen**, **Calligraphy** variable-width ribbon, **Highlighter**, **Marker**, **Neon** glowing ink, fading **Laser Pointer**, **Eraser**), 10 colors + custom picker, dynamic **Taper**, **Arrow Tip (`↗`)**, **Solid/Dashed/Dotted**, **`Shift`-Ruler 15° straight lines**, and **Smart Ink `Auto-Shape ✨`** (auto-recognizes circles, ellipses, boxes, diamonds, triangles, lines & arrows)
- [x] **In-Canvas Smart Web Browser & Universal Drag-and-Drop** (`BrowserFormatWidget.tsx`, `webBrowser.ts`, `imageUpload.ts`, `InfiniteCanvas.tsx`, `LeftToolbar.tsx`): draggable/resizable canvas browser widget with **Cari Foto (Drag)** (Wikimedia + Openverse visual search), **Live Web** (`iframe` with smart YouTube/Vimeo/Figma/CodePen embed & `X-Frame-Options` fallback), **Ekstrak URL** (public webpage image extractor + Moodboard Top 6), and universal drag-and-drop onto canvas from both the In-Canvas Browser and external Chrome/Edge tabs with SSRF-protected local asset ingestion
- [x] **Windows 1-Click Desktop Launcher** (`Start-OpenBoard.bat`, `Stop-OpenBoard.bat`, `openboard-studio.ico`, `Create-Desktop-Shortcut.bat`)
- [x] v1.3.0 verification (0 TS errors, 114/114 Vitest tests passing, clean production builds, 16/16 Playwright Chromium E2E tests passing with 0 console errors)
