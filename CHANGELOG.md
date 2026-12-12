# Changelog

All notable changes to **OpenBoard Studio** will be documented in this file.

## [1.3.0] — 2026-11-29 — Stickers, Emojis, Live Animated GIFs & Custom Sticker Maker

### Added
- **Stickers, Emojis & GIFs Popover (`StickersPopover.tsx`, `LeftToolbar.tsx`, `stickerCatalog.ts`)**: Added a dedicated toolbar launcher with live search and `All`, `Stickers`, `Emojis`, and `GIFs` tabs featuring 20 original die-cut vector stickers, 80+ categorized emojis, built-in offline animated reaction stickers, local `.gif` file upload, paste GIF URL, and optional live GIPHY API search.
- **Live Animated GIF Canvas Engine (`AnimatedMediaOverlay.tsx`, `InfiniteCanvas.tsx`, `BoardObjectNode.tsx`, `imageUpload.ts`)**: Added a world-projected animated media overlay synced with Konva hit-boxes so animated GIFs and animated stickers play smoothly at 60fps on the infinite canvas while natively supporting drag, 360° rotation, resize, marquee select, connectors, Undo/Redo, Yjs sync, and persistence.
- **Custom Sticker Maker (`CustomStickerModal.tsx`, `stickerProcessor.ts`, `customStickerStore.ts`)**: Built a real-time in-browser sticker creator (`+ Buat Sticker`) supporting PNG/JPG/WebP/GIF/SVG uploads, cutout shapes (`Asli`, `Rounded`, `Lingkaran`, `Badge`), tight portrait/landscape output bounding boxes (no excess side padding), corner-sampled **Magic Background Removal** with tolerance slider, 20-angle contour **White Die-Cut Sticker Border**, optional bold sticker captions, animated GIF passthrough, and a persistent **My Stickers** library reusable across all boards.
- **Aspect Ratio Lock (`lockAspectRatio`, `PropertiesPanel.tsx`, `InfiniteCanvas.tsx`, `imageUpload.ts`)**: Added a **Ratio Locked / Free Size** toggle (`Link2` / `Link2Off`) in `Position & Size`, enabled by default (`true`) on all Stickers, Emojis, GIFs, Custom Stickers, and Uploaded Images. Keeps `Width` and `Height` strictly proportional (with drift-free ratio tracking across multi-digit edits) and restricts Konva Transformer to 4 corner handles when locked (restoring all 8 handles when unlocked).
- **Responsive Top Navigation Polish (`TopNavigation.tsx`)**: Prevented `Saved` and `Live` status pills from overlapping toolbar buttons on narrow/medium browser widths.
- **Text Box Zero-Stretch Live Reflow & Rich Typography (`InfiniteCanvas.tsx`, `BoardObjectNode.tsx`, `InlineTextEditor.tsx`, `PropertiesPanel.tsx`, `textLayout.ts`, `textListHelper.ts`, `index.html`)**: Fixed the Konva scaling bug where resizing a Text Box stretched/squashed letters and prevented invisible empty ghost Text Boxes on canvas click-away; added live `onTransform` width/height reflow (`scaleX=1, scaleY=1`), auto-growing height, Transformer detachment on tool switch, **17 categorized fonts**, **Smart Selection-Aware Auto-List** (formats ONLY highlighted/cursor lines while editing, preserves title paragraphs above blank lines, toggles cleanly, and renders true **hanging indent** with clear marker spacing in both Konva canvas & SVG export), **Custom Line Spacing (`0.80–3.00`)**, **Letter Spacing**, **Case toggle (`Aa`/`AA`/`aa`)**, **Underline/Strikethrough**, plus a full **Highlight Background Studio** with Rainbow Hue Slider, Lightness/Opacity sliders, custom color picker, and **9 background styles** (`Solid`, `Pill`, `Outline`, `Callout`, `Marker`, `Gradient`, `Glass`, `Badge`, and **Custom Uploaded Image Fill**).
- **Persistent Last-Used Settings, Named Profiles & Saved Text Style Presets (`userSettingsStore.ts`, `boardDocumentStore.ts`, `PropertiesPanel.tsx`)**: Automatically persists all last-used Text, Pen/Smoothing, Sticky, Shape, Connector, Frame, Grid, Theme, and Custom Background settings to `localStorage` (`Ingat settingan terakhir otomatis` ON by default) so new objects and future sessions start with your exact preferences, plus 1-click **`Simpan Semua Settingan Sekarang`**, **`Jadikan Default`**, reusable **Saved Text Style Presets**, and named **Workspace Profiles**.
- **Stabilized 60–120fps Freehand Pen Engine (`strokeSmoothing.ts`, `InfiniteCanvas.tsx`, `ToolOptionsBar.tsx`)**: Replaced per-mousemove React re-renders with a flicker-free imperative Konva drawing pipeline featuring a **velocity-adaptive lazy-brush stabilizer** (`Smooth` slider `0%–85%`, default `60%`), zoom-aware sampling + `getCoalescedEvents()` support, single-click dot support, and post-stroke Ramer-Douglas-Peucker + 2-pass Chaikin curve subdivision for silky, controlled, loop-free curves.
- **Custom Canvas Background Studio & Auto-Safe Photo Rules (`BackgroundStudioModal.tsx`, `CanvasBackgroundLayer.tsx`, `backgroundProcessor.ts`, `GridLayer.tsx`, `ZoomControls.tsx`, `PropertiesPanel.tsx`)**:
  - Added two new architectural grid patterns (**Isometric 30°** and **Cross**) alongside **Dots**, **Lines**, and **None**, combinable on top of any custom background.
  - Built **Canvas Background Studio** with explicit format/size guardrails (`JPG/PNG/WebP`, max `10 MB`, auto-normalized HD `≤1600px`), automatic photo pixel analysis (dominant color, orientation, resolution, and busyness/contrast score), and **4 Smart Fit Modes** (**Smart Cover + Focal Point**, **Ambient Contain** with blurred ambient side glow for Portrait photos, **Soft Frame**, and **Seamless 2×2 Mirror Tile** synced to pan/zoom) plus live **Soft Blur**, **Readability Veil**, **Saturation**, and **Opacity** sliders with live mini-whiteboard contrast preview.
  - Added 11 built-in **Curated Gradient & Seamless Texture Presets** (*Aurora Mist*, *Sunset Pastel*, *Nordic Sage*, *Blueprint Pro*, *Midnight Studio*, *Lavender Cloud*, *Warm Craft Paper*, *Linen Studio*, *Pinboard Cork*, *Green Chalkboard*, *Soft Terrazzo*) and a **Custom Solid Color** picker.
- **Connector Pro Variants & Custom Connector JSON/SVG Code Template Studio (`ConnectorNode.tsx`, `CustomConnectorModal.tsx`, `customConnectorStore.ts`, `ToolOptionsBar.tsx`, `PropertiesPanel.tsx`, `exportImport.ts`, `packages/shared/src/utils/objects.ts`)**:
  - Added **5 Connector Path Geometries** (`Straight`, `Elbow`, `Rounded Elbow` with smooth circular-arc corners, `Curved`, and `Double` parallel rails with adjustable rail gap) plus an **interactive draggable midpoint bend handle** on canvas (drag to curve/reroute around obstacles, double-click or click **Reset Lengkungan Manual** to clear).
  - Added **5 Line Patterns** (`Solid`, `Dashed`, `Dotted`, `Dash-Dot`, and `Custom` dash array e.g. `14, 5, 3, 5`) plus flicker-free imperative **Animated Flow** (marching-ants animation along arrow direction).
  - Expanded arrowheads from 4 to **10 built-in shapes** (`No Head`, `Filled Arrow`, `Open Arrow`, `Stealth Arrow`, `Filled Dot`, `Hollow Circle`, `Filled Diamond`, `Hollow Diamond`, `Bar / Stop`, and `Crow's Foot (ERD)`) for both Start and End, plus **Head Scale (`0.6x–2.2x`)**, **Custom SVG Path `d="..."` Arrowheads**, 1-click **`⇄ Swap Direction`**, Thickness slider (`1–12 px`), custom color picker, and **3 Label Badge Styles** (`Pill`, `Solid`, `Plain`) — all faithfully exported to SVG and auto-remembered in tool defaults.
  - Built **Custom Connector & Code Template Studio (`CustomConnectorModal.tsx`)** with live 1:1 SVG preview, 2-way synced **Visual Builder ↔ Template Code (JSON)** editor, zero-`eval()` strict JSON + SVG path allowlist validator, 5 built-in remixable templates (*Neon Data Flow*, *ERD One-to-Many*, *UML Dependency*, *Double Highway*, *Custom SVG Double-Chevron*), and persistent **My Connectors** library.
- **GIPHY Pro Pagination, Stickers Mode, Categories, Rating & Query Cache (`StickersPopover.tsx`, `customStickerStore.ts`)**: Increased GIPHY fetch size to `24` per page with **`Muat Lebih Banyak (+24)`** offset pagination, added **GIFs vs GIPHY Stickers ✨ (transparent background)** switcher, 7 quick category chips (*Trending, Reactions, Memes, Work, Celebrate, Cute, Agree*), configurable content rating (`G`, `PG`, default `PG-13`), permanent `localStorage` persistence for API key/rating/mode, clear 401/429 error alerts, and a 10-minute in-memory query cache to conserve free Beta Key hourly quotas.
- **Unified Image & Text Box Surface Effects (`SurfaceEffectsSection.tsx`, `surfaceStyle.ts`, `BoardObjectNode.tsx`, `AnimatedMediaOverlay.tsx`, `PropertiesPanel.tsx`, `exportImport.ts`, `userSettingsStore.ts`)**: Added matching **Highlight Frame / Backdrop** (swatches, Rainbow Hue slider, Lightness/Opacity, 8 frame styles incl. `Polaroid`, `Gradient`, `Glass`, `Sticker`, plus Frame Padding) for `Image` (both static images AND live playing animated GIFs/stickers!), and unified **Border / Stroke** (`0–16 px`, `Solid / Dashed / Dotted`, swatches + custom color), **Corner Radius** (`0–Bulat`), and **Shadow & Neon Glow** (`Off / Soft / Lifted / Hard / Glow` + color/blur/intensity) across BOTH the **Image** and **Text Box** panels, complete with full SVG export and automatic saving into Text defaults & Saved Text Style Presets.
- **Multi-Select Drag Stability & Connector Rigid Translation Fix (`InfiniteCanvas.tsx`, `boardDocumentStore.ts`)**: Fixed a multi-select drag bug where Konva `Transformer._proxyDrag` fired secondary `dragstart`/`dragmove`/`dragend` events on peer selected nodes (overwriting `multiDragRef` and double-moving peers into scattered positions) and where selected connectors' free endpoints & manual bend `controlPoint`s were skipped during drags. Enforced a single-leader drag state machine, synchronized 60fps live preview for dragged connectors and interactive formats, and preserved exact relative spacing across repeated drags.
- **Hand-Drawn Vector Doodles & Custom Doodle Studio (`doodleCatalog.ts`, `customDoodleStore.ts`, `CustomDoodleModal.tsx`, `StickersPopover.tsx`)**: Added a dedicated **`Doodles`** tab inside the Stickers/Media hub featuring **32 original hand-drawn sketchy SVG vector doodles** across 4 categories (*Accents*, *Arrows*, *Callouts*, *Icons*) with dynamic live ink tinting (7 swatches + custom color picker), plus a **Custom Hand-Drawn Vector Studio (`+ Buat Doodle`)** supporting a smooth **Sketch Pad** (draw freehand → compiled into tightly cropped transparent SVG vector), **Upload SVG / Sketch** (auto-sanitized SVG & white-paper background cleanup for raster sketches), and **SVG Path Code** editor with persistent **My Doodles** library.
- **Redesigned Dashboard Hero, Template Artwork & Real Live Board Previews (`DashboardLayout.tsx`, `TemplateGallery.tsx`, `BoardLivePreview.tsx`, `BoardCard.tsx`)**: Added a modern gradient Workspace Studio Hero Banner with live workspace stats (`Boards`, `Favorites`, `Folders`) and quick actions, bespoke miniature vector illustrations across all 6 starter blueprints in a balanced 6-column layout, and **real live SVG project previews** inside every **All Boards** card rendering actual board objects (images/screenshots, stickies, text boxes, shapes, connectors, freehand strokes, frames, and interactive formats) with object count badges.
- **Miro/Figma Directional Shape Authoring & Accurate Live Preview (`shapeDraft.ts`, `InfiniteCanvas.tsx`)**: Fixed shape creation so live previews render the true shape geometry (`Arrow`, `Line`, `Circle`, `Ellipse`, `Triangle`, `Diamond`, `Polygon`, `Rounded Rect`, `Rect`) instead of a placeholder rectangle, `Line`/`Arrow` follow exact 360° cursor drag angles (with `Shift` snapping to 15° increments), and closed shapes anchor accurately in all 4 drag quadrants (with `Circle` and `Shift`-drag locking 1:1 proportions).
- **Pro Direct-Drag Image Crop Studio & Zero-Distortion Crop Engine (`imageCrop.ts`, `ImageCropOverlay.tsx`, `BoardObjectNode.tsx`, `AnimatedMediaOverlay.tsx`, `PropertiesPanel.tsx`, `exportImport.ts`, `BoardLivePreview.tsx`)**:
  - Fixed the stretched/"lonjong" crop distortion bug: cropping now atomically recalculates canvas `(x, y, width, height)` using a uniform pixel scale so the cropped image keeps **exact natural aspect ratio**, stays anchored in place on canvas (including rotated & Polaroid/Highlight-framed images), and auto-heals previously distorted images (`Rapikan Rasio Asli` quick button + automatic fix in Crop Studio).
  - Upgraded to **Direct On-Canvas Dragging**: dimmed full original image ghost behind the crop frame for true non-destructive re-cropping, draggable interior box to pan the crop window, **8 direct handles on the dashed border** (4 full-edge Left/Right/Top/Bottom pill grips + 4 corner L-brackets with `Shift` ratio lock), live Rule-of-Thirds 3×3 grid, floating pixel/ratio HUD pill, collision-free 4-side docked floating toolbar (never blocks tall portrait screenshot handles!), double-click image to enter Crop Studio, and keyboard shortcuts (`Enter`, `Esc`, Arrow nudge).
  - Added Pro Crop controls: **Aspect Ratio Presets** (`Bebas`, `Asli`, `1:1`, `4:3`, `16:9`, `9:16`, `4:5` + `↔` Portrait/Landscape swap), **5 Geometric Crop Mask Shapes** (`Kotak`, `Rounded`, `Bulat`, `Diamond`, `Hexagon`), **Flip H / Flip V**, **Rotate 90°**, **Smooth Crop Zoom (`1.0×–3.5×`)**, collapsible **Precision % Sliders**, lossless **Reset Crop** restoring full uncropped ratio, and full rendering/export parity across Konva canvas, live animated GIFs, SVG/PNG/PDF exports, and Dashboard All Boards live previews.
- **Figma-Style Layers Panel & Non-Destructive Layer Visibility (`LayersPanel.tsx`, `WorkshopDrawer.tsx`, `TopNavigation.tsx`, `boardDocumentStore.ts`, `InfiniteCanvas.tsx`, `exportImport.ts`, `Minimap.tsx`, `BoardLivePreview.tsx`)**: Added a collapsible **Layers** panel (accessible via the top-bar Layers icon with live count badge or `Alt+L`) with Frame & Group expand/collapse tree hierarchy, live search & 8 type filter chips, direct HTML5 drag-and-drop `zIndex` reordering (with atomic Undo), inline double-click layer renaming (`layerName`), per-layer **Hide / Show (`👁️`)** and **Lock / Unlock (`🔒`)** controls, camera focus (`Crosshair`), `Tampilkan Semua` unhide bar, and selection footer quick actions (*Front, Back, Group/Ungroup, Duplicate, Hide, Delete*). Hidden layers stay preserved in the Layers Panel while being cleanly omitted from canvas rendering, Minimap, Dashboard Live Preview, and SVG/PNG/PDF exports.
- **Sticky Note Pro (`BoardObjectNode.tsx`, `InlineTextEditor.tsx`, `ToolOptionsBar.tsx`, `PropertiesPanel.tsx`, `exportImport.ts`, `templateObjects.ts`)**: Upgraded Sticky Notes with **12 colors + auto-contrast custom color picker**, **7 card visual styles** (*Classic*, *Taped* masking-tape aesthetic, *Lined* ruled notebook, *Paper*, *Gradient*, *Glass*, *Neon* dark glow), **4 shape/proportion presets** (*Kotak*, *Lebar*, *Tinggi*, *Soft Rounded*), full **17-font typography + Bold/Italic + Smart Auto-List & Checklist (`☐`/`☑`)**, **Priority/Category Header Badges** (`💡 Ide`, `🔥 Penting`, `✅ Selesai`, `⚡ Aksi`, `⚠️ Risiko`, `📌 Catatan`), **Emoji Reactions** (`👍 ❤️ 🔥 💡 🎉 👀`), `#tag` chips, optional **Author signature**, 1-click **`+ Tambah Sticky di Samping`**, and full SVG export fidelity.
- **Pen Pro Engine (`smartInk.ts`, `InfiniteCanvas.tsx`, `BoardObjectNode.tsx`, `ToolOptionsBar.tsx`, `PropertiesPanel.tsx`, `exportImport.ts`)**: Upgraded Freehand drawing with **7 modes** (**Pen**, **Calligraphy** variable-width nib-angle ribbon, **Highlighter** translucent chisel, **Marker** bold felt-tip, **Neon** glowing inner-core ink, ephemeral **Laser Pointer** fading comet trail for presentations, and **Eraser**), **10 colors + custom color picker**, **Dynamic Pressure/Velocity Taper**, **Freehand Arrow Tip (`↗`)**, **Solid / Dashed / Dotted** stroke patterns, **`Shift`-Ruler 15° straight-line snap**, **Smart Ink `Auto-Shape ✨`** (automatically turns rough hand-drawn circles, ellipses, rectangles, diamonds, triangles, lines, and arrows into crisp vector shapes while preserving handwriting — plus 1-click retroactive **`Rapikan ke Shape`** in the inspector), and full SVG vector export.
- **In-Canvas Smart Web Browser & Universal Drag-and-Drop to Canvas (`BrowserFormatWidget.tsx`, `webBrowser.ts`, `imageUpload.ts`, `InfiniteCanvas.tsx`, `LeftToolbar.tsx`, `FormatsMenuPopover.tsx`)**:
  - Added a draggable, resizable **Smart Web Browser** directly inside the infinite canvas (launched via the dedicated Globe button in `LeftToolbar` or `Formats & Flows` menu) with Address/Search Omnibox, Back/Forward/Reload, editable Bookmarks, and **3 integrated tabs**: **Cari Foto (Drag)** (live Wikimedia Commons + Openverse public visual search with 8 quick topic chips & Load More), **Live Web** (sandboxed `iframe` with automatic YouTube/Vimeo/Figma/CodePen embed resolution + smart fallback card when a site sets `X-Frame-Options` / `CSP`), and **Ekstrak URL** (extracts Link Preview card & all public webpage images with 1-click **Moodboard Top 6**).
  - Upgraded **Drag & Drop** on `InfiniteCanvas` so users can drag photos directly out of the In-Canvas Browser OR from external Chrome/Edge browser tabs (`text/html` `<img>` & `text/uri-list`) straight onto the exact cursor position on canvas — with SSRF-protected backend ingestion (`POST /api/v1/boards/:id/assets/from-url`, `EDITOR+` RBAC, magic-byte validation & SVG sanitization) saving dropped web photos as local board assets free of CORS restrictions.
- **Windows 1-Click Desktop Launcher**: Added `Start-OpenBoard.bat`, `Stop-OpenBoard.bat`, multi-resolution `openboard-studio.ico`, and `Create-Desktop-Shortcut.bat`.

### Verified
- Strict TypeScript check (`npm run typecheck`): 0 errors across `@openboard/shared`, `@openboard/server`, and `@openboard/web`.
- Vitest test suites (`npm run test`): 114/114 passing (16 shared + 23 server incl. SSRF security tests in `webBrowser.test.ts` + 75 web incl. `webBrowser.test.ts`).
- Production builds (`npm run build`): clean builds across all 3 workspaces (`vite build` 1.33s).
- Playwright Chromium E2E (`npm run test:e2e`): 16/16 passing with 0 console/page errors (including Test 16 for In-Canvas Smart Web Browser, direct drag-drop to canvas, external tab drop, and blocked-site image extraction).

---

## [1.2.0] — 2026-11-29 — Document / PDF-to-Mind Map, Visual Summarization & Free AI Hub

### Added
- **Multi-Format Document Parser (`documentParser.ts` + `POST /api/v1/boards/:id/ai/parse-document`)**: Added real server-side parsing for **PDF (`.pdf` via `unpdf`)**, **Word (`.docx` via `mammoth`, preserving heading/bullet hierarchy)**, **Markdown (`.md`)**, **Plain Text (`.txt`)**, pasted long text, and 1-click **Canvas Doc → Mind Map** (`DocFormatWidget.tsx`), complete with binary magic-byte validation (`%PDF-`, OOXML ZIP, UTF-8), scanned-PDF warning notices, and an Indonesian/English local structural & TF-IDF outline extractor.
- **4 Visual Summarization Layouts (`documentVisualizer.ts` + `POST /api/v1/boards/:id/ai/visualize-document`)**:
  - **Radial Mind Map**: Collision-free center root with color-coded left/right chapter branches and fanned child points.
  - **Horizontal Tree Mind Map**: Left-to-right document hierarchy ideal for reading PDFs and structured reports.
  - **Visual Summary Board**: Executive Summary Frame with overview banner, Key Takeaways sticky notes, and a companion interactive Action Checklist `Doc`.
  - **Study Concept Cards**: Color-coded per-chapter Frames filled with editable Sticky Notes and chapter flow connectors.
- **Multi-Provider Free AI Hub (`providerAdapter.ts`, `aiSettingsStore.ts`, `AiAssistantPanel.tsx`, `FlowNodeFormatWidget.tsx`)**: Added native adapters and 1-click presets for **Built-in Local Engine (Free & Offline)**, **Google Gemini Free Tier API** (`gemini-2.5-flash`), **OpenRouter Free Models** (`openrouter/free`, DeepSeek/Llama/Gemma), **Groq Free Tier** (`llama-3.3-70b-versatile`), **Local Ollama**, plus BYOK **DeepSeek**, **OpenAI / ChatGPT**, **Anthropic Claude** (native Messages API), and custom endpoints — with transparent automatic fallback to the free local engine.
- **Free Web AI Bridge (`DocumentToMindMapPanel.tsx`, `documentClientFallback.ts`)**: Added 1-click **Copy Smart Prompt** + paste-back JSON/Markdown parser so users can leverage free web chats (**ChatGPT**, **Claude**, **Google Gemini**, **DeepSeek**) with zero API keys.

### Verified
- Strict TypeScript check (`npm run typecheck`): 0 errors across `@openboard/shared`, `@openboard/server`, and `@openboard/web`.
- Vitest test suites (`npm run test`): 66/66 passing (16 shared + 20 server including real binary PDF extraction, spoofed PDF rejection, all 4 visual layouts & multi-provider fallback + 30 web including Free AI presets, Document-to-Mind Map & Web AI Bridge).
- Production builds (`npm run build`): clean code-split builds across all 3 workspaces (`vite build` 1.19s).
- Playwright Chromium E2E (`npm run test:e2e`): 7/7 passing in 42.5s with 0 console/page errors (including live PDF upload in Chromium → Horizontal Tree Mind Map + Visual Summary).

---

## [1.1.0] — 2026-11-29 — Formats & Flows Complete (Tahap F1 + Tahap F2)

### Added (Tahap F2 — Engage Activities, Talktrack & Visual AI Flows)
- **Engage Activities (`EngageFormatWidget.tsx`)**: Added an interactive canvas activity format with 3 switchable workshop modes:
  - **Live Poll**: Real-time animated percentage bar charts, per-participant vote toggling synced via Yjs, add/remove options, close/reopen, and reset votes.
  - **Spinner Wheel**: Colorful SVG wheel with smooth deterministic spin physics, winner banner, and live segment management.
  - **Quick Quiz**: Multi-question multiple-choice quiz with live vote tallies and **Reveal Answer** scoring highlights.
- **Talktrack (`TalktrackFormatWidget.tsx`)**: Added asynchronous board walkthrough recording & playback powered by browser **`MediaRecorder API`** with backend audio storage (`/api/v1/boards/:id/assets` extended with strict binary magic-byte validation for WebM/OGG/WAV/MP3/M4A in `uploadValidation.ts`), mic-free Guided View Tour recording, audio upload, and timed **Camera Walkthrough Chapters** that automatically sync the canvas viewport during playback.
- **Visual AI Flows (`FlowNodeFormatWidget.tsx`, `flowRunner.ts`, `flowExecutor.ts`)**: Added Miro-Flows-inspired canvas Flow Step Nodes featuring Input/Output ports, automatic connected upstream context ingestion (from linked canvas objects or upstream Flow outputs), per-step Task Bar (prompt, 10 output formats, Local/Ollama/OpenAI-compatible engine selector), `EDITOR+`-protected `POST /api/v1/boards/:id/flows/execute`, atomic **Run Step** & sequential **Run Flow** execution generating native editable canvas Formats (`Doc`, `Table`, `Kanban`, `Timeline`, `Matrix`, `Prototype`, `Sticky Notes`, `Flowchart`, `Mind Map`, `Summary`), `+ Next Step` wiring, and a 1-click **3-Step Visual AI Flow** template (`Doc → Matrix → Table`).
- **Smart Canvas Placement**: Updated `FormatsMenuPopover.tsx` to place newly inserted Formats in the unobstructed canvas center (clear of `LeftToolbar`, `PropertiesPanel`, and `Minimap`) and auto-fit multi-step Flows and 3-Slide Decks cleanly in view.

### Verified
- Strict TypeScript check (`npm run typecheck`): 0 errors across `@openboard/shared`, `@openboard/server`, and `@openboard/web`.
- Vitest test suites (`npm run test`): 64/64 passing (16 shared + 19 server including Visual Flow API, RBAC & audio magic-byte validation + 29 web including Tahap F1 & F2 suites).
- Production builds (`npm run build`): clean code-split builds across all 3 workspaces.
- Playwright Chromium E2E (`npm run test:e2e`): 6/6 passing in 37.1s with 0 console/page errors (verifying Engage Poll/Spinner, Talktrack chapters, live chained 3-Step Visual AI Flow execution generating Doc/Matrix/Table, and SQLite reload persistence).

---

## [1.1.0-f1] — 2026-11-29 — Formats & Flows (Tahap F1: Interactive Canvas Formats)

### Added
- **Formats & Flows Popover Menu**: Added a dedicated **Formats & Flows** launcher (`LeftToolbar.tsx` + `FormatsMenuPopover.tsx`) providing 1-click creation of **Prototype**, **Diagram**, **Table**, **Timeline**, **Kanban**, **Matrix**, **Doc**, and **Slides** directly at viewport center, plus clearly labeled Tahap F2 previews (`Engage activities`, `Talktrack`, `Flows`).
- **World-Projected Interactive Formats Engine**: Built `InteractiveFormatsOverlay.tsx` and shared `FormatWidgetFrame.tsx` (60fps header dragging with live connector rerouting, double-click inline rename, world-space resize grip, lock/delete, and automatic Phase 6 spatial viewport culling).
- **Live Cross-Format Dataset Sync (`Table ↔ Kanban ↔ Timeline`)**: Implemented shared `datasetId` synchronization (`syncDatasetRecords` & `spawnLinkedDatasetView` in `boardDocumentStore.ts`) so edits in **Table**, card moves in **Kanban**, and schedule/status edits in **Timeline** update all linked views simultaneously in a single Undo/Redo snapshot and Yjs transaction, complete with `Synced (N)` badges and Table CSV export.
- **Doc, Matrix, Prototype, Diagram & Slides**:
  - **Doc**: Markdown/Preview toggle, interactive checklists, word/task metrics, and 1-click **Extract** to canvas Sticky Notes.
  - **Matrix**: Switchable presets (`Impact × Effort`, `SWOT`, `Eisenhower`, `3×3 Grid`), inline axis/cell editing, and live count of canvas stickies dropped inside quadrants.
  - **Prototype**: Mobile/Desktop wireframe screens, element editor, hotspot target screen linking, and interactive **Preview Mode** with Back navigation history.
  - **Diagram & Slides**: 1-click decision flowchart with routed connectors and 3 linked 16:9 Presentation Mode slide frames.
- **Full Platform Wiring**: Extended `@openboard/shared` object contracts, Fastify Zod validation, AI text extraction, Konva backing cards & smart connector attachment ports, `PropertiesPanel`, HiDPI `Minimap`, `Ctrl+F` in-board search, and SVG/PNG/PDF/JSON export & import.

### Verified
- Strict TypeScript check (`npm run typecheck`): 0 errors across `@openboard/shared`, `@openboard/server`, and `@openboard/web`.
- Vitest test suites (`npm run test`): 61/61 passing (16 shared + 18 server + 27 web including Tahap F1 Formats & Cross-View Sync suite).
- Production builds (`npm run build`): clean code-split builds across all 3 workspaces (`vite build` 1.23s).
- Playwright Chromium E2E (`npm run test:e2e`): 5/5 passing in 34.1s with 0 console/page errors (including live Table ↔ Kanban ↔ Timeline sync, Prototype click-through Preview, Doc checklist, and full reload SQLite persistence).

---

## [1.0.0] — 2026-11-29 — Phase 7: Optional AI Integration & Production Release (Completed & Verified)

### Added
- **Zero-Dependency Optional AI Studio**: Implemented a provider-agnostic AI engine (`apps/server/src/ai/layoutGenerators.ts`, `providerAdapter.ts`) working 100% free & offline out of the box via a deterministic local NLP & collision-free layout engine, with optional support for self-hosted **Ollama** or **OpenAI-compatible** endpoints (via `.env` or UI settings) and transparent automatic fallback.
- **Five Interactive Whiteboard AI Workflows**:
  - **Mind Map Generator**: Turns prompts or structured outlines into radial rounded-shape trees with auto-attached curved connectors.
  - **Sticky Note Generator**: Expands briefs or line items into color-coded brainstorming sticky grids.
  - **Flowchart Generator**: Parses workflows and `?` decision points into start/end pills, process rectangles, amber decision diamonds, and routed `Yes`/`No` arrows.
  - **Brainstorming Summarizer**: Extracts key themes and action items from selected or all board objects onto a canvas Executive Summary Frame.
  - **Sticky Note Organizer / Clusterer**: Non-destructively groups unlocked sticky notes into color-coded themed Frames (`applyAtomicBatch` supports 1-click atomic `Ctrl+Z` Undo and instant Yjs broadcast).
- **Backend RBAC & Frontend Integration**: Added `GET /api/v1/ai/status` and `EDITOR+`-protected `POST /api/v1/boards/:id/ai/generate`, plus `AiAssistantPanel.tsx` integrated into `WorkshopDrawer` and the top bar ✨ **AI** trigger.

### Verified
- Strict TypeScript check (`npm run typecheck`): 0 errors across `@openboard/shared`, `@openboard/server`, and `@openboard/web`.
- Vitest test suites (`npm run test`): 58/58 passing (16 shared + 18 server including AI & fallback tests + 24 web including AI Studio & atomic Undo tests).
- Production builds (`npm run build`): clean code-split builds across all 3 workspaces (`vite build` 1.03s).
- Playwright Chromium E2E (`npm run test:e2e`): 4/4 passing in 18.6s with 0 console/page errors (including live AI Mind Map, Sticky Notes, Clustering, and Summarization end-to-end).

---

## [0.6.0] — 2026-11-29 — Phase 6: Optimization & Quality Hardening (Completed & Verified)

### Added & Optimized
- **Spatial Viewport Culling & Konva Rendering Optimization**: Added `cullObjectsToBounds()` in `@openboard/shared` and integrated padded frustum culling into `InfiniteCanvas.tsx` (pinning active selection, editing, and drag targets), stable memoized callbacks for `React.memo(BoardObjectNode)`, Konva `perfectDrawEnabled={false}` + `shadowForStrokeEnabled={false}`, and adaptive `lowDetailMode` disabling drop shadows at low zoom or >250 visible nodes.
- **HiDPI Canvas Minimap & Memory Bounds**: Replaced per-object SVG DOM rendering in `Minimap.tsx` with a HiDPI 2D `<canvas>` renderer drawing 2,200+ objects in <1ms; added adaptive Undo/Redo history bounds in `boardDocumentStore.ts` (`60` / `25` / `12` snapshots by board size); lazy-loaded `jsPDF` on demand and added Rollup/Rolldown vendor chunk splitting in `vite.config.ts` reducing the initial entry bundle by 75% (`1,408 kB` → `345 kB` / `78.8 kB` gzip).
- **Security Hardening & RBAC Audit**: Added global defensive HTTP headers (`X-Content-Type-Options`, `X-Frame-Options`, `Referrer-Policy`, `Permissions-Policy`, `Cross-Origin-Opener-Policy`), in-memory sliding-window auth rate limiting (`SlidingWindowRateLimiter`, returning `429 RATE_LIMITED` + `Retry-After`), binary image magic-byte verification (`PNG`/`JPEG`/`GIF`/`WebP`), SVG XSS sanitization + `Content-Security-Policy: sandbox` header on served assets, and `path.relative` traversal guards in `LocalFileAssetStorage`.
- **WCAG 2.1 AA Accessibility & Responsive Polish**: Added global `:focus-visible` rings, `prefers-reduced-motion` support, Skip-to-Canvas link, `<main>` landmark, `aria-live="polite"` status announcer, `ShortcutsHelpModal` (`?` shortcut & Zoom HUD button), inline SVG favicon, responsive `<960px` `PropertiesPanel` auto-collapse, and eliminated invalid nested interactive `<button>` markup in `BoardCard.tsx`.
- **Playwright E2E Suite**: Configured `@playwright/test` (`apps/web/playwright.config.ts`) and added `apps/web/e2e/openboard.spec.ts` (`npm run test:e2e`) covering Auth/Dashboard/Workshop/Presentation Mode, a 2,200-object large-board stress test verifying >91% viewport culling, and responsive tablet/WCAG checks.

### Verified
- Strict TypeScript check (`npm run typecheck`): 0 errors across all 3 workspaces.
- Vitest suites (`npm run test`): 54/54 passing (16 shared + 15 server including 5 security audit tests + 23 web including 2,200-object culling & WCAG accessibility tests).
- Production builds (`npm run build`): clean output across all 3 workspaces (`vite build` 1.27s).
- Playwright Chromium E2E (`npm run test:e2e`): 3/3 passing in 16.4s with 0 console/page errors.

---

## [0.5.0] — 2026-11-29 — Phase 5: Advanced Features (Completed & Verified)

### Added
- **Frames Engine**: Full `FrameObject` authoring via Frame tool (`F`) with aspect-ratio presets (`16:9 Slide`, `4:3 Board`, `1:1 Square`, `Mobile`), background-layer rendering beneath board content, inline header renaming, contextual Frame Inspector, Minimap & SVG/PNG/PDF export support, and automatic contained-object movement (dragging or nudging a frame moves all nested objects together at 60fps with live connector rerouting).
- **Threaded Comments & Emoji Reactions**: World-projected canvas comment pins (`CommentPinsOverlay`), Comment tool (`C`) pin placement, threaded replies, 6-emoji toggleable reactions (`👍 ❤️ 🎉 🚀 👀 💡`), resolve/reopen workflow, Open/Resolved/All drawer filters, and backend persistence (`/api/v1/boards/:id/comments*`) with `COMMENTER+` RBAC enforcement.
- **Dot-Voting Sessions**: Configurable workshop voting sessions (`title`, `votesPerUser`, `isAnonymous`) backed by `/api/v1/boards/:id/voting*`, floating `+`/`-` canvas vote badges (`VotingBadgesOverlay`), server-enforced vote limits (`409 VOTE_LIMIT_REACHED`), and ranked Voting Results Leaderboard with click-to-focus navigation.
- **Synced Workshop Timer**: Top-bar countdown widget (`WorkshopTimerWidget`) with `1m`–`15m` presets, live `MM:SS` indicator, progress bar, start/pause/reset controls, completion chime, and real-time multi-peer sync over Yjs `doc.getMap('workshop')`.
- **Presentation Mode**: Distraction-free slide deck mode (`PresentationOverlay`) stepping through ordered Frames with automatic viewport framing, slide dots, and keyboard navigation (`ArrowLeft`/`ArrowRight`/`Space`/`Esc`).
- **Version History & Non-Destructive Restoration**: Named board snapshots (`/api/v1/boards/:id/versions*`) persisted in both SQLite and PostgreSQL (`BoardSnapshot`), automatic pre-restore safety backup creation, `ADMIN+` restore RBAC, and instant live Yjs broadcast to connected peers.
- **In-Board Search & Templates Library**: Floating `Ctrl+F` search bar (`BoardSearchBar`) across stickies, text, shapes, connectors, frames, and images with automatic camera centering; new **Sprint Retrospective Deck** 3-frame template and in-board Templates drawer to insert blueprints directly at viewport center.

### Verified
- Strict TypeScript check (`npm run typecheck`): 0 errors across `@openboard/shared`, `@openboard/server`, and `@openboard/web`.
- Vitest test suites (`npm run test`): 46/46 passing (15 shared + 10 server API/Auth/RBAC/Yjs/Phase 5 + 21 frontend tests).
- Production builds (`npm run build`): clean output across all 3 workspaces.
- Live Chromium QA (`http://localhost:5173/`): 0 console errors, 0 uncaught exceptions, 0 HTTP `>= 400` responses; verified Sprint Retrospective Deck creation, 3-frame rendering & navigation, comments/replies/reactions/resolve, dot-voting + leaderboard, workshop timer countdown/pause, version snapshot creation + restore with auto-backup, in-board search, and Presentation Mode walkthrough.

---

## [0.4.0] — 2026-11-29 — Phase 4: Real-Time Collaboration & Authentication (Completed & Verified)

### Added
- **Authentication & Sessions**: Registration, login, logout, memory-hard `scrypt` password hashing with random per-user salts, HTTP-only `SameSite=Lax` session cookies (`obs_session`) with server-side revocation, Account Profile editing (display name & cursor accent color), and full Password Reset request/confirm flow (automatically revoking old sessions).
- **Backend-Enforced RBAC & Private Board Protection**: Strict 5-tier permission hierarchy (`OWNER > ADMIN > EDITOR > COMMENTER > VIEWER`) enforced on every Fastify REST endpoint and WebSocket Yjs sync message; private boards return `401`/`403` (and `4401`/`4403` on WebSocket) unless authorized via membership or a valid, non-revoked share link.
- **Sharing & Guest Access**: Real `ShareModal` backed by `/api/v1/boards/:id/sharing`, `/members`, and `/share-links` supporting email invites, live role updates, member removal, revocable shareable links (`Editor`/`Commenter`/`Viewer` + `Allow guests` toggle), and direct Guest access with read-only UI guards mirroring backend enforcement.
- **Yjs Real-Time Collaboration**: Custom RBAC-aware Fastify `@fastify/websocket` Yjs server (`/ws/boards/:boardId`) using `y-protocols/sync` + `y-protocols/awareness`, paired with `y-websocket` `WebsocketProvider` on the frontend for conflict-free concurrent object editing, real-time streaming text updates, live world-space collaborator cursors (`CollaboratorCursorsLayer`), remote selection outlines, clickable presence avatars, automatic reconnection, and SQLite/PostgreSQL CRDT persistence surviving full server restarts.

### Verified
- Strict TypeScript check (`npm run typecheck`): 0 errors across `@openboard/shared`, `@openboard/server`, and `@openboard/web`.
- Vitest test suites (`npm run test`): 39/39 passing (14 shared geometry/object tests + 7 server API/Auth/RBAC/Yjs WebSocket crash-recovery tests + 18 frontend tests).
- Production builds (`npm run build`): clean output across all 3 workspaces.
- Live multi-tab Chromium QA: 0 console/page errors; verified Auth screen, Demo login, Profile modal, live multi-tab Yjs object sync & presence (`Live · 2 online`), Undo sync across tabs, Share link creation & revocation, private board protection, and Guest View-Only enforcement.

---

## [0.3.0] — 2026-11-29 — Phase 3: Persistence & Export/Import (Completed & Verified)
- Fastify 5 REST API, PostgreSQL Prisma ORM + SQLite WAL repository, S3/MinIO + Local Disk asset storage, debounced autosave, PNG/SVG/PDF/JSON export & JSON import, Docker Compose infrastructure.

## [0.2.0] — 2026-11-29 — Phase 2: Whiteboard Engine (Completed & Verified)
- Sticky notes, rich text, 9 shapes, smart connectors, freehand pen/highlighter/eraser, images with crop, multi-selection marquee, Transformer, grouping, clipboard, layering, live inspector, and 60-step Undo/Redo.

## [0.1.0] — 2026-11-29 — Phase 1: Foundation (Completed & Verified)
- Monorepo architecture, core docs, viewport math engine, Light/Dark Dashboard, and Konva Infinite Canvas Engine.
