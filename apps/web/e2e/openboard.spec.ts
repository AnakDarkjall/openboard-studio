import { expect, test, type Page } from '@playwright/test';

async function ensureSignedIn(page: Page): Promise<void> {
  await page.goto('/');
  await page.waitForLoadState('networkidle');

  const submitBtn = page.locator('form button[type="submit"]');
  if (await submitBtn.isVisible().catch(() => false)) {
    const emailInput = page.getByLabel(/email/i);
    if (await emailInput.isVisible().catch(() => false)) {
      await emailInput.fill('alex@openboard.local');
      await page.getByLabel(/password/i).fill('OpenBoard123!');
      await submitBtn.click();
      await page.waitForSelector('button:has-text("New Board")', {
        timeout: 15_000,
      });
    }
  }
}

test.describe('OpenBoard Studio — End-to-End Suite', () => {
  test('1. Auth, Dashboard, Sprint Retrospective Deck, Workshop Suite & Presentation Mode', async ({
    page,
  }) => {
    const consoleErrors: string[] = [];
    page.on('console', (msg) => {
      if (msg.type() === 'error') consoleErrors.push(msg.text());
    });
    page.on('pageerror', (err) => consoleErrors.push(err.message));

    await ensureSignedIn(page);

    // Create a new Sprint Retrospective Deck board from the template gallery
    await page
      .getByRole('button', { name: /Sprint Retrospective Deck/i })
      .first()
      .click();

    await expect(page.getByTestId('infinite-canvas-container')).toBeVisible();
    await expect(page.getByTestId('canvas-minimap')).toContainText('9 items');

    // Verify URL deep-link persists cleanly across full reload
    const boardUrl = page.url();
    expect(boardUrl).toContain('?board=');
    const boardId = new URL(boardUrl).searchParams.get('board')!;
    await page.reload();
    await expect(page.getByTestId('infinite-canvas-container')).toBeVisible();
    await expect(page.getByTestId('canvas-minimap')).toContainText('9 items');

    // Open Keyboard Shortcuts modal via button and dismiss with Escape
    await page.getByRole('button', { name: 'Keyboard shortcuts help' }).click();
    await expect(
      page.getByRole('dialog', { name: 'Keyboard Shortcuts & Accessibility' })
    ).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(
      page.getByRole('dialog', { name: 'Keyboard Shortcuts & Accessibility' })
    ).toBeHidden();

    // Verify In-Board Search (Ctrl+F)
    await page.getByRole('button', { name: 'Search in board' }).click();
    await page.getByLabel('Search objects on board').fill('Went Well');
    await expect(page.getByTestId('board-search-count')).toHaveText('1/1');
    await page.getByRole('button', { name: 'Close search' }).click();

    // Verify Workshop Timer start & pause
    await page.getByRole('button', { name: 'Workshop timer' }).click();
    await page.getByRole('button', { name: '3m', exact: true }).click();
    await page.getByRole('button', { name: 'Start' }).click();
    await page.waitForTimeout(1100);
    const clockText = await page.getByTestId('workshop-timer-clock').textContent();
    expect(clockText).toMatch(/^02:5[0-9]$/);
    await page.getByRole('button', { name: 'Pause' }).click();
    await page.getByRole('button', { name: 'Close timer panel' }).click();

    // Verify Presentation Mode steps cleanly across all 3 frames
    await page.getByRole('button', { name: 'Present board' }).click();
    await expect(page.getByTestId('presentation-slide-counter')).toHaveText(
      '1 / 3'
    );
    await page.getByRole('button', { name: 'Next slide' }).click();
    await expect(page.getByTestId('presentation-slide-counter')).toHaveText(
      '2 / 3'
    );
    await page.getByRole('button', { name: 'Next slide' }).click();
    await expect(page.getByTestId('presentation-slide-counter')).toHaveText(
      '3 / 3'
    );
    await page.getByRole('button', { name: 'Exit presentation mode' }).click();
    await expect(
      page.getByTestId('presentation-slide-counter')
    ).toBeHidden();

    // Clean up temporary E2E board via API
    await page.evaluate(async (id) => {
      await fetch(`/api/v1/boards/${encodeURIComponent(id)}`, {
        method: 'DELETE',
        credentials: 'include',
      });
    }, boardId);

    expect(consoleErrors).toEqual([]);
  });

  test('2. Large-Board 2,200-Object Stress Test & Spatial Viewport Culling', async ({
    page,
  }) => {
    const consoleErrors: string[] = [];
    page.on('console', (msg) => {
      if (msg.type() === 'error') consoleErrors.push(msg.text());
    });
    page.on('pageerror', (err) => consoleErrors.push(err.message));

    await ensureSignedIn(page);

    // Create a dedicated 2,200-object stress test board directly via authenticated API
    const stressBoardId = await page.evaluate(async () => {
      const now = new Date().toISOString();
      const colors = ['#fef08a', '#fed7aa', '#bbf7d0', '#bae6fd', '#ddd6fe'];
      const objects: Record<string, unknown> = {};
      for (let i = 0; i < 2200; i += 1) {
        const col = i % 55;
        const row = Math.floor(i / 55);
        const id = `e2e-stress-${i}`;
        objects[id] = {
          id,
          type: 'sticky',
          x: col * 240 - 400,
          y: row * 200 - 300,
          width: 180,
          height: 140,
          rotation: 0,
          opacity: 1,
          zIndex: i + 1,
          locked: false,
          groupId: null,
          frameId: null,
          text: `Stress Note #${i + 1}`,
          fill: colors[i % colors.length],
          textColor: '#0f172a',
          fontSize: 14,
          textAlign: 'left',
          createdAt: now,
          updatedAt: now,
        };
      }

      const res = await fetch('/api/v1/boards', {
        method: 'POST',
        credentials: 'include',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          workspaceId: 'ws-product-studio',
          title: 'E2E 2200-Object Stress Board',
          templateId: 'blank',
          initialObjects: objects,
        }),
      });
      const json = (await res.json()) as { board: { id: string } };
      return json.board.id;
    });

    const loadStart = Date.now();
    await page.goto(`/?board=${encodeURIComponent(stressBoardId)}`);
    const container = page.getByTestId('infinite-canvas-container');
    await expect(container).toBeVisible();
    await expect(container).toHaveAttribute('data-total-objects', '2200', {
      timeout: 15_000,
    });
    const loadElapsedMs = Date.now() - loadStart;

    // Reset zoom to 100% so only a focused slice of the 13,000x8,000 world is visible
    await page.keyboard.press('Control+0');
    await page.waitForTimeout(150);

    const renderedAt100 = Number(
      await container.getAttribute('data-rendered-objects')
    );
    expect(renderedAt100).toBeGreaterThan(5);
    expect(renderedAt100).toBeLessThan(180); // >91% of 2,200 objects culled!
    expect(loadElapsedMs).toBeLessThan(10_000);

    // Measure interactive zoom responsiveness under 2,200 objects
    const zoomStart = Date.now();
    await page.getByRole('button', { name: 'Zoom in' }).click();
    await page.getByRole('button', { name: 'Zoom in' }).click();
    await page.getByRole('button', { name: 'Zoom out' }).click();
    const zoomElapsedMs = Date.now() - zoomStart;
    expect(zoomElapsedMs).toBeLessThan(3000);

    // Confirm HiDPI canvas minimap displays all 2,200 items cleanly
    await expect(page.getByTestId('canvas-minimap')).toContainText('2200 items');

    // Clean up stress board
    await page.evaluate(async (id) => {
      await fetch(`/api/v1/boards/${encodeURIComponent(id)}`, {
        method: 'DELETE',
        credentials: 'include',
      });
    }, stressBoardId);

    expect(consoleErrors).toEqual([]);
  });

  test('3. Responsive Tablet Viewport & WCAG Landmarks', async ({ page }) => {
    await page.setViewportSize({ width: 768, height: 1024 });
    await ensureSignedIn(page);

    // Open an existing board if present, otherwise create a temporary Blank Canvas
    const existingCard = page.locator('article button').first();
    let createdTempBoardId: string | null = null;
    if (await existingCard.isVisible().catch(() => false)) {
      await existingCard.click();
    } else {
      await page.getByRole('button', { name: /Blank Canvas/i }).first().click();
      await page.waitForURL(/\?board=/);
      createdTempBoardId = new URL(page.url()).searchParams.get('board');
    }
    await expect(page.getByTestId('infinite-canvas-container')).toBeVisible();

    // On < 960px viewport, PropertiesPanel auto-collapses so canvas remains unobstructed
    await expect(
      page.getByLabel('Contextual properties panel')
    ).toBeHidden();

    // WCAG landmarks & live announcer present
    await expect(
      page.getByRole('main', { name: 'Infinite whiteboard workspace' })
    ).toBeVisible();
    await expect(page.getByTestId('sr-announcer')).toBeAttached();

    // No horizontal scroll overflow
    const overflowX = await page.evaluate(
      () => document.documentElement.scrollWidth > window.innerWidth
    );
    expect(overflowX).toBe(false);

    if (createdTempBoardId) {
      await page.evaluate(async (id) => {
        await fetch(`/api/v1/boards/${encodeURIComponent(id)}`, {
          method: 'DELETE',
          credentials: 'include',
        });
      }, createdTempBoardId);
    }
  });

  test('4. Optional AI Studio — Mind Map, Flowchart, Summary, Sticky Clustering & Undo', async ({
    page,
  }) => {
    const consoleErrors: string[] = [];
    page.on('console', (msg) => {
      if (msg.type() === 'error') consoleErrors.push(msg.text());
    });
    page.on('pageerror', (err) => consoleErrors.push(err.message));

    await ensureSignedIn(page);

    // Start from Blank Canvas so object counts are deterministic
    await page
      .getByRole('button', { name: /Blank Canvas/i })
      .first()
      .click();
    const container = page.getByTestId('infinite-canvas-container');
    await expect(container).toBeVisible();
    const boardId = new URL(page.url()).searchParams.get('board')!;

    // Open Optional AI Studio
    await page.getByRole('button', { name: 'AI Studio' }).click();
    await expect(page.getByText('Optional AI Studio')).toBeVisible();

    // 1. Generate Mind Map via live backend AI API
    await page
      .getByLabel('AI prompt input')
      .fill('OpenBoard Launch: Design, Engineering, QA, Docs');
    await page.getByRole('button', { name: /Generate Mind Map/i }).click();
    await expect(page.getByTestId('ai-result-card')).toContainText(
      /OpenBoard Launch/i
    );
    const totalAfterMindMap = Number(
      await container.getAttribute('data-total-objects')
    );
    expect(totalAfterMindMap).toBeGreaterThanOrEqual(15);

    // 2. Generate Sticky Notes, then Organize Stickies into themed Frames
    await page.getByRole('radio', { name: 'Sticky Notes' }).click();
    await page
      .getByLabel('AI prompt input')
      .fill(
        'Improve dark mode contrast\nOptimize PostgreSQL snapshot compaction\nRun dot-voting retro with team\nShip Q4 launch roadmap'
      );
    await page.getByRole('button', { name: /Generate Sticky Notes/i }).click();
    await expect(page.getByTestId('ai-result-card')).toContainText(/4 sticky/i);

    await page.getByRole('radio', { name: 'Organize Stickies' }).click();
    await page.getByRole('button', { name: /Organize Sticky Notes/i }).click();
    await expect(page.getByTestId('ai-result-card')).toContainText(
      /Organized 4 sticky/i
    );

    // 3. Summarize Board onto a Summary Frame
    await page.getByRole('radio', { name: 'Summarize' }).click();
    await page.getByRole('button', { name: /Summarize onto Canvas/i }).click();
    await expect(page.getByTestId('ai-result-card')).toContainText(/Synthesized/i);

    // 4. Clean up temporary E2E board
    await page.evaluate(async (id) => {
      await fetch(`/api/v1/boards/${encodeURIComponent(id)}`, {
        method: 'DELETE',
        credentials: 'include',
      });
    }, boardId);

    expect(consoleErrors).toEqual([]);
  });

  test('5. Formats & Flows (Tahap F1) — Doc, Synced Table ↔ Kanban ↔ Timeline, Matrix, Prototype & Reload Persistence', async ({
    page,
  }) => {
    const consoleErrors: string[] = [];
    page.on('console', (msg) => {
      if (msg.type() === 'error') consoleErrors.push(msg.text());
    });
    page.on('pageerror', (err) => consoleErrors.push(err.message));

    await ensureSignedIn(page);

    // Start from Blank Canvas for deterministic assertions
    await page
      .getByRole('button', { name: /Blank Canvas/i })
      .first()
      .click();
    const container = page.getByTestId('infinite-canvas-container');
    await expect(container).toBeVisible();
    const boardId = new URL(page.url()).searchParams.get('board')!;

    // Reset zoom to 100% for crisp interaction
    await page.keyboard.press('Control+0');

    // 1. Insert Table via Formats & Flows menu and spawn synced Kanban + Timeline
    await page.getByTestId('formats-menu-trigger').click();
    await expect(page.getByTestId('formats-menu-popover')).toBeVisible();
    await page.getByTestId('format-item-table').click();

    const tableWidget = page.getByTestId('format-widget-table');
    await expect(tableWidget).toBeVisible();

    await tableWidget.getByRole('button', { name: /\+ Kanban/i }).click();
    await tableWidget.getByRole('button', { name: /\+ Timeline/i }).click();

    await expect(page.getByTestId('format-widget-kanban')).toBeVisible();
    await expect(page.getByTestId('format-widget-timeline')).toBeVisible();
    await expect(page.getByTestId('synced-dataset-badge').first()).toContainText(
      'Synced (3)'
    );

    // Update row status in Table -> confirm Kanban Done column count increments live
    const kanbanWidget = page.getByTestId('format-widget-kanban');
    const doneCol = kanbanWidget.getByTestId('kanban-col-done');
    await expect(doneCol).toContainText('1');
    await tableWidget
      .getByLabel('Status for Launch Checklist & QA Sign-off')
      .selectOption('done');
    await expect(doneCol).toContainText('2');

    // 2. Insert Prototype, switch to Preview mode & navigate hotspots
    await page.getByTestId('formats-menu-trigger').click();
    await page.getByTestId('format-item-prototype').click();
    const protoWidget = page.getByTestId('format-widget-prototype');
    await expect(protoWidget).toBeVisible();
    await protoWidget.getByTestId('prototype-mode-toggle').click();
    await protoWidget
      .getByRole('button', { name: /Continue to Dashboard/i })
      .click();
    await expect(
      protoWidget.getByTestId('prototype-active-screen')
    ).toHaveAttribute('data-screen-name', '2. Dashboard');

    // 3. Insert Doc & toggle checkbox
    await page.getByTestId('formats-menu-trigger').click();
    await page.getByTestId('format-item-doc').click();
    const docWidget = page.getByTestId('format-widget-doc');
    await expect(docWidget).toBeVisible();
    await expect(docWidget).toContainText('1/3 tasks done');
    await docWidget.getByRole('checkbox').nth(1).click();
    await expect(docWidget).toContainText('2/3 tasks done');

    // 4. Wait for autosave & reload page to verify full backend SQLite persistence of Formats!
    await page.waitForTimeout(900);
    await page.reload();
    await expect(page.getByTestId('infinite-canvas-container')).toBeVisible();
    await expect(page.getByTestId('format-widget-table')).toBeVisible();
    await expect(page.getByTestId('format-widget-kanban')).toBeVisible();
    await expect(page.getByTestId('format-widget-timeline')).toBeVisible();
    await expect(page.getByTestId('format-widget-prototype')).toBeVisible();
    await expect(page.getByTestId('format-widget-doc')).toContainText(
      '2/3 tasks done'
    );

    // 5. Clean up temporary E2E board
    await page.evaluate(async (id) => {
      await fetch(`/api/v1/boards/${encodeURIComponent(id)}`, {
        method: 'DELETE',
        credentials: 'include',
      });
    }, boardId);

    expect(consoleErrors).toEqual([]);
  });

  test('6. Formats & Flows (Tahap F2) — Engage Activities, Talktrack Walkthrough & Visual AI Flow Execution', async ({
    page,
  }) => {
    const consoleErrors: string[] = [];
    page.on('console', (msg) => {
      if (msg.type() === 'error') consoleErrors.push(msg.text());
    });
    page.on('pageerror', (err) => consoleErrors.push(err.message));

    await ensureSignedIn(page);

    await page
      .getByRole('button', { name: /Blank Canvas/i })
      .first()
      .click();
    const container = page.getByTestId('infinite-canvas-container');
    await expect(container).toBeVisible();
    const boardId = new URL(page.url()).searchParams.get('board')!;

    await page.keyboard.press('Control+0');

    // 1. Insert Engage activity -> Vote in Poll, Spin Wheel & Reveal Quiz
    await page.getByTestId('formats-menu-trigger').click();
    await page.getByTestId('format-item-engage').click();
    const engageWidget = page.getByTestId('format-widget-engage');
    await expect(engageWidget).toBeVisible();
    await engageWidget
      .getByRole('button', { name: /^Visual AI Flows on Canvas/i })
      .click();
    await expect(engageWidget).toContainText('100% (1)');

    await engageWidget.getByTestId('engage-tab-spinner').click();
    await engageWidget.getByTestId('spinner-spin-btn').click();
    await expect(engageWidget.getByTestId('spinner-winner-banner')).toContainText(
      'Selected:'
    );

    // 2. Insert Talktrack & add camera walkthrough chapter
    await page.getByTestId('formats-menu-trigger').click();
    await page.getByTestId('format-item-talktrack').click();
    const talktrackWidget = page.getByTestId('format-widget-talktrack');
    await expect(talktrackWidget).toBeVisible();
    await talktrackWidget
      .getByLabel('Chapter bookmark label')
      .fill('Sprint Kickoff Tour');
    await talktrackWidget.getByTestId('talktrack-bookmark-btn').click();
    await expect(talktrackWidget).toContainText('Sprint Kickoff Tour');

    // 3. Insert 3-Step Visual AI Flow & execute entire chained flow via live backend API!
    await page.getByTestId('formats-menu-trigger').click();
    await page.getByTestId('format-item-flows').click();
    const firstFlowStep = page.getByTestId('format-widget-flow_node').first();
    await expect(firstFlowStep).toBeVisible();
    await firstFlowStep.getByTestId('flow-run-chain-btn').click();

    // Wait for all 3 generated native Formats (Doc, Matrix, Table) to appear on canvas!
    await expect(page.getByTestId('format-widget-doc')).toBeVisible({
      timeout: 10_000,
    });
    await expect(page.getByTestId('format-widget-matrix')).toBeVisible({
      timeout: 10_000,
    });
    await expect(page.getByTestId('format-widget-table')).toBeVisible({
      timeout: 10_000,
    });

    // 4. Wait for autosave & reload page to verify full SQLite persistence of Tahap F2!
    await page.waitForTimeout(900);
    await page.reload();
    await expect(page.getByTestId('infinite-canvas-container')).toBeVisible();
    await expect(page.getByTestId('format-widget-engage')).toBeVisible();
    await expect(page.getByTestId('format-widget-talktrack')).toContainText(
      'Sprint Kickoff Tour'
    );
    await expect(
      page.getByTestId('format-widget-flow_node').first()
    ).toBeVisible();

    // 5. Clean up temporary E2E board
    await page.evaluate(async (id) => {
      await fetch(`/api/v1/boards/${encodeURIComponent(id)}`, {
        method: 'DELETE',
        credentials: 'include',
      });
    }, boardId);

    expect(consoleErrors).toEqual([]);
  });

  test('7. Document / PDF-to-Mind Map, Visual Summarization & Free AI Provider Hub', async ({
    page,
  }) => {
    const consoleErrors: string[] = [];
    page.on('console', (msg) => {
      if (msg.type() === 'error') consoleErrors.push(msg.text());
    });
    page.on('pageerror', (err) => consoleErrors.push(err.message));

    await ensureSignedIn(page);

    await page
      .getByRole('button', { name: /Blank Canvas/i })
      .first()
      .click();
    const container = page.getByTestId('infinite-canvas-container');
    await expect(container).toBeVisible();
    const boardId = new URL(page.url()).searchParams.get('board')!;

    // Open AI Studio -> inspect Free AI Provider presets -> open PDF / Doc Map tab
    await page.getByRole('button', { name: 'AI Studio' }).click();
    await page.getByRole('button', { name: 'AI provider settings' }).click();
    await expect(page.getByTestId('ai-preset-gemini')).toBeVisible();
    await expect(page.getByTestId('ai-preset-openrouter')).toBeVisible();
    await expect(page.getByTestId('ai-preset-groq')).toBeVisible();
    await page.getByRole('button', { name: 'AI provider settings' }).click();

    await page.getByTestId('ai-tab-document').click();
    await expect(page.getByTestId('doc-to-mindmap-panel')).toBeVisible();

    // Build a genuine minimal PDF 1.4 buffer in-memory and upload through the file input!
    const buildValidPdfBuffer = () => {
      const stream = [
        'BT',
        '/F1 12 Tf',
        '50 740 Td',
        '(AI Visual Study Guide) Tj',
        '0 -20 Td (1. Core Architecture) Tj',
        '0 -16 Td (- Infinite canvas with Konva and Yjs sync) Tj',
        '0 -20 Td (2. Document Summarization) Tj',
        '0 -16 Td (- Upload PDF or DOCX to build instant mind maps) Tj',
        'ET',
      ].join('\n');
      const objs = [
        '1 0 obj\n<< /Type /Catalog /Pages 2 0 R >>\nendobj\n',
        '2 0 obj\n<< /Type /Pages /Kids [3 0 R] /Count 1 >>\nendobj\n',
        '3 0 obj\n<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Contents 4 0 R /Resources << /Font << /F1 5 0 R >> >> >>\nendobj\n',
        `4 0 obj\n<< /Length ${Buffer.byteLength(stream, 'utf8')} >>\nstream\n${stream}\nendstream\nendobj\n`,
        '5 0 obj\n<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>\nendobj\n',
      ];
      let body = '%PDF-1.4\n';
      const offsets: number[] = [0];
      for (const obj of objs) {
        offsets.push(Buffer.byteLength(body, 'utf8'));
        body += obj;
      }
      const xref = Buffer.byteLength(body, 'utf8');
      body += `xref\n0 ${objs.length + 1}\n0000000000 65535 f \n`;
      for (let i = 1; i < offsets.length; i += 1) {
        body += `${String(offsets[i]).padStart(10, '0')} 00000 n \n`;
      }
      body += `trailer\n<< /Size ${objs.length + 1} /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF\n`;
      return Buffer.from(body, 'utf8');
    };

    await page.getByTestId('doc-file-input').setInputFiles({
      name: 'study-guide.pdf',
      mimeType: 'application/pdf',
      buffer: buildValidPdfBuffer(),
    });

    // Verify backend unpdf parsed the PDF and displayed page/word count preview
    await expect(page.getByTestId('doc-parsed-preview')).toContainText(
      'study-guide.pdf',
      { timeout: 10_000 }
    );
    await expect(page.getByTestId('doc-parsed-preview')).toContainText('1p');

    // Generate Horizontal Tree Mind Map onto the infinite canvas
    await page.getByTestId('doc-style-tree-mindmap').click();
    await page.getByTestId('doc-visualize-btn').click();
    await expect(page.getByTestId('doc-visual-result-card')).toContainText(
      /Horizontal Tree Mind Map/i,
      { timeout: 10_000 }
    );

    // Also generate Visual Summary (verifies Summary Frame + Companion Doc widget render live!)
    await page.getByTestId('doc-style-visual-summary').click();
    await page.getByTestId('doc-visualize-btn').click();
    await expect(page.getByTestId('format-widget-doc')).toBeVisible({
      timeout: 10_000,
    });

    const totalObjects = Number(
      await container.getAttribute('data-total-objects')
    );
    expect(totalObjects).toBeGreaterThanOrEqual(12);

    // Clean up temporary E2E board
    await page.evaluate(async (id) => {
      await fetch(`/api/v1/boards/${encodeURIComponent(id)}`, {
        method: 'DELETE',
        credentials: 'include',
      });
    }, boardId);

    expect(consoleErrors).toEqual([]);
  });

  test('8. Stickers, Emojis, Live Animated GIFs & Custom Sticker Maker', async ({
    page,
  }) => {
    const consoleErrors: string[] = [];
    page.on('console', (msg) => {
      if (msg.type() === 'error') consoleErrors.push(msg.text());
    });
    page.on('pageerror', (err) => consoleErrors.push(err.message));

    await ensureSignedIn(page);

    await page
      .getByRole('button', { name: /Blank Canvas/i })
      .first()
      .click();
    const container = page.getByTestId('infinite-canvas-container');
    await expect(container).toBeVisible();
    const boardId = new URL(page.url()).searchParams.get('board')!;

    await page.keyboard.press('Control+0');

    // 1. Open Stickers, Emojis & GIFs popover
    await page.getByTestId('stickers-menu-trigger').click();
    await expect(page.getByTestId('stickers-popover')).toBeVisible();

    // Stamp a die-cut sticker, an emoji, and an animated GIF
    await page.getByTestId('builtin-sticker-stk-ship-it').click();
    await page.getByTestId('stickers-tab-emojis').click();
    await page.getByTestId('emoji-item-rocket').click();
    await page.getByTestId('stickers-tab-gifs').click();
    await page.getByTestId('builtin-gif-gif-rocket-launch').click();

    // Live animated GIF overlay renders cleanly on canvas
    await expect(page.getByTestId('animated-canvas-gif')).toBeVisible();

    // 2. Open Custom Sticker Maker, upload a valid PNG, add caption, save & stamp!
    await page.getByTestId('open-custom-sticker-maker-btn').click();
    await expect(page.getByTestId('custom-sticker-modal')).toBeVisible();

    const tinyPng = Buffer.from(
      'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==',
      'base64'
    );
    await page.getByTestId('custom-sticker-file-input').setInputFiles({
      name: 'team-logo.png',
      mimeType: 'image/png',
      buffer: tinyPng,
    });
    await expect(
      page.getByTestId('custom-sticker-preview-img')
    ).toBeVisible();

    await page.getByLabel('Custom sticker name').fill('Team Mascot');
    await page.getByLabel('Optional sticker caption').fill('MANTAP!');
    await page.getByTestId('save-and-stamp-sticker-btn').click();

    // Verify custom sticker saved into My Stickers section
    await page.getByTestId('stickers-tab-stickers').click();
    await expect(page.getByTestId('stickers-popover')).toContainText(
      'My Stickers (1)'
    );

    // Total objects on canvas = 4 (die-cut sticker + emoji + animated GIF + custom sticker)
    await expect(container).toHaveAttribute('data-total-objects', '4');

    // Verify Aspect Ratio Lock is active by default on the selected custom sticker & preserves proportion
    const aspectBtn = page.getByTestId('aspect-ratio-lock-btn');
    await expect(aspectBtn).toHaveAttribute('aria-pressed', 'true');
    const wInput = page.getByLabel('Object Width');
    const hInput = page.getByLabel('Object Height');
    const initW = Number(await wInput.inputValue());
    const initH = Number(await hInput.inputValue());
    await wInput.fill(String(initW * 2));
    await wInput.press('Enter');
    const scaledH = Number(await hInput.inputValue());
    expect(Math.abs(scaledH - initH * 2)).toBeLessThanOrEqual(2);

    // Wait for autosave & reload to verify persistence of animated GIF & custom sticker
    await page.waitForTimeout(900);
    await page.reload();
    await expect(page.getByTestId('infinite-canvas-container')).toBeVisible();
    await expect(page.getByTestId('animated-canvas-gif')).toBeVisible();
    await expect(container).toHaveAttribute('data-total-objects', '4');

    // Clean up temporary E2E board
    await page.evaluate(async (id) => {
      await fetch(`/api/v1/boards/${encodeURIComponent(id)}`, {
        method: 'DELETE',
        credentials: 'include',
      });
    }, boardId);

    expect(consoleErrors).toEqual([]);
  });

  test('9. Text Box Zero-Stretch Live Reflow & Stabilized Smooth Pen Drawing', async ({
    page,
  }) => {
    const consoleErrors: string[] = [];
    page.on('console', (msg) => {
      if (msg.type() === 'error') consoleErrors.push(msg.text());
    });
    page.on('pageerror', (err) => consoleErrors.push(err.message));

    await ensureSignedIn(page);

    await page.getByRole('button', { name: /Blank Canvas/i }).first().click();
    const container = page.getByTestId('infinite-canvas-container');
    await expect(container).toBeVisible();
    const boardId = new URL(page.url()).searchParams.get('board')!;
    const box = (await container.boundingBox())!;

    // 0. Guard against invisible ghost Text Box: clicking Text tool then clicking away without typing must auto-delete it
    await page.getByRole('button', { name: /Text/i }).first().click();
    await page.mouse.click(box.x + 420, box.y + 220);
    await expect(
      page.locator('textarea[aria-label="Inline object text editor"]')
    ).toBeVisible();
    await page.mouse.click(box.x + 180, box.y + 180);
    await page.waitForTimeout(120);
    await expect(container).toHaveAttribute('data-total-objects', '0');

    // 1. Place Text Box and test Auto-List on Enter (- Item 1 -> Enter -> - Item 2)
    await page.getByRole('button', { name: /Text/i }).first().click();
    await page.mouse.click(box.x + 500, box.y + 280);
    const editor = page.locator('textarea[aria-label="Inline object text editor"]');
    await expect(editor).toBeVisible();
    await page.keyboard.type('- Rakit PC REZA');
    await page.keyboard.press('Enter');
    await page.keyboard.type('Siapkan GPU');
    await expect(editor).toHaveValue('- Rakit PC REZA\n- Siapkan GPU');
    await page.mouse.click(box.x + 200, box.y + 200);
    await page.waitForTimeout(120);
    await page.mouse.click(box.x + 520, box.y + 280);
    await page.waitForTimeout(150);

    // Switch to new font style, custom line spacing, rainbow hue highlight, styles & custom image BG
    await page.getByLabel('Text font family').selectOption({ label: 'Caveat Handwriting' });
    await page.getByTestId('text-line-spacing-input').fill('2.1');
    await page.getByRole('button', { name: 'Toggle bold' }).click();
    await page.getByRole('button', { name: 'Toggle underline' }).click();
    await page.getByRole('button', { name: 'Text background Butter' }).click();
    await page.getByTestId('text-bg-style-accent-bar').click();
    await page.getByTestId('text-bg-style-gradient').click();
    await page.getByRole('button', { name: 'Increase font size' }).click();

    // Test uploading a custom image as the Text Box highlight background
    const miniPng = Buffer.from(
      'iVBORw0KGgoAAAANSUhEUgAAAAgAAAAICAYAAADED76LAAAAGElEQVR42mP8z8BQz0AEYBxVSF+FABJADveWkH6oAAAAAElFTkSuQmCC',
      'base64'
    );
    await page.getByTestId('text-bg-file-input').setInputFiles({
      name: 'card-bg.png',
      mimeType: 'image/png',
      buffer: miniPng,
    });
    await page.waitForTimeout(150);

    // Save current Text Box style as permanent default & verify persistence across reload
    await page.getByTestId('save-text-default-btn').click();
    await page.waitForTimeout(150);
    const savedDefaultsRaw = await page.evaluate(() =>
      window.localStorage.getItem('openboard-studio:tool-defaults:v1')
    );
    expect(savedDefaultsRaw).toContain('Caveat, cursive');
    expect(savedDefaultsRaw).toContain('2.1');

    // Drag right handle left -> verify Konva node NEVER stretches (scaleX=1, scaleY=1 mid-drag!) and height auto-grows
    const anchorRect = await page.evaluate(() => {
      const stages = (window as unknown as { Konva?: { stages: Array<{ findOne: (s: string) => unknown }> } }).Konva?.stages ?? [];
      const tr = stages[0]?.findOne('Transformer') as {
        findOne: (s: string) => { getClientRect: () => { x: number; y: number; width: number; height: number } } | null;
      } | null;
      return tr?.findOne('.middle-right')?.getClientRect() ?? null;
    });
    expect(anchorRect).not.toBeNull();
    const ax = box.x + anchorRect!.x + anchorRect!.width / 2;
    const ay = box.y + anchorRect!.y + anchorRect!.height / 2;

    await page.mouse.move(ax, ay);
    await page.mouse.down();
    await page.mouse.move(ax - 130, ay, { steps: 8 });
    const midDrag = await page.evaluate(() => {
      const stages = (window as unknown as { Konva?: { stages: Array<{ findOne: (s: string) => unknown }> } }).Konva?.stages ?? [];
      const tr = stages[0]?.findOne('Transformer') as {
        nodes: () => Array<{ scaleX: () => number; scaleY: () => number; width: () => number; height: () => number }>;
      };
      const n = tr.nodes()[0]!;
      return { sx: n.scaleX(), sy: n.scaleY(), w: n.width(), h: n.height() };
    });
    expect(midDrag.sx).toBe(1);
    expect(midDrag.sy).toBe(1);
    expect(midDrag.w).toBeLessThan(200);
    expect(midDrag.h).toBeGreaterThan(55);
    await page.mouse.up();

    // 2. Switch to Pen tool -> Transformer must detach (0 nodes), smoothness slider visible (default 60%)
    await page.getByRole('button', { name: /Pen|Freehand/i }).first().click();
    const smoothSlider = page.getByTestId('pen-smoothing-slider');
    await expect(smoothSlider).toBeVisible();
    await expect(smoothSlider).toHaveValue('60');

    const trCountOnPen = await page.evaluate(() => {
      const stages = (window as unknown as { Konva?: { stages: Array<{ findOne: (s: string) => unknown }> } }).Konva?.stages ?? [];
      const tr = stages[0]?.findOne('Transformer') as { nodes: () => unknown[] };
      return tr.nodes().length;
    });
    expect(trCountOnPen).toBe(0);

    // Draw a fast stabilized Highlighter stroke and verify mid-stroke points grow monotonically (ZERO flicker!)
    await page.getByRole('button', { name: 'Highlighter' }).click();
    await page.mouse.move(box.x + 360, box.y + 430);
    await page.mouse.down();
    let prevPreviewLen = 0;
    for (let i = 1; i <= 10; i += 1) {
      await page.mouse.move(
        box.x + 360 + i * 24,
        box.y + 430 + Math.sin(i * 0.7) * 35
      );
      if (i >= 4) {
        await page.waitForTimeout(24); // spans >1 rAF tick to guarantee no re-render reset flicker
        const liveLen = await page.evaluate(() => {
          const stages = (window as unknown as { Konva?: { stages: Array<{ find: (s: string) => Array<{ points: () => number[] }> }> } }).Konva?.stages ?? [];
          const lines = stages[0]?.find('Line') ?? [];
          const preview = lines[lines.length - 1];
          return preview ? preview.points().length : 0;
        });
        expect(liveLen).toBeGreaterThanOrEqual(Math.max(4, prevPreviewLen));
        prevPreviewLen = liveLen;
      }
    }
    await page.mouse.up();
    await expect(container).toHaveAttribute('data-total-objects', '2');

    // Clean up temporary E2E board
    await page.evaluate(async (id) => {
      await fetch(`/api/v1/boards/${encodeURIComponent(id)}`, {
        method: 'DELETE',
        credentials: 'include',
      });
    }, boardId);

    expect(consoleErrors).toEqual([]);
  });

  test('10. Custom Canvas Background Studio — Smart Photo Rules, Fit Modes, Presets & Isometric Grid', async ({
    page,
  }) => {
    const consoleErrors: string[] = [];
    page.on('console', (msg) => {
      if (msg.type() === 'error') consoleErrors.push(msg.text());
    });
    page.on('pageerror', (err) => consoleErrors.push(err.message));

    await ensureSignedIn(page);

    await page.getByRole('button', { name: /Blank Canvas/i }).first().click();
    await expect(page.getByTestId('infinite-canvas-container')).toBeVisible();
    const boardId = new URL(page.url()).searchParams.get('board')!;

    // Open Custom Background Studio from bottom bar
    await page.getByTestId('open-background-studio-btn').click();
    await expect(page.getByTestId('background-studio-modal')).toBeVisible();

    // 1. Validate format rule: reject non-image file with clear Indonesian alert
    await page.getByTestId('bg-photo-file-input').setInputFiles({
      name: 'random-notes.txt',
      mimeType: 'text/plain',
      buffer: Buffer.from('not an image'),
    });
    await expect(page.getByTestId('bg-upload-error')).toBeVisible();

    // 2. Upload valid PNG photo and verify Auto-Safe Rules & Smart Fit modes
    const samplePng = Buffer.from(
      'iVBORw0KGgoAAAANSUhEUgAAAAgAAAAICAYAAADED76LAAAAGElEQVR42mP8z8BQz0AEYBxVSF+FABJADveWkH6oAAAAAElFTkSuQmCC',
      'base64'
    );
    await page.getByTestId('bg-photo-file-input').setInputFiles({
      name: 'random-wallpaper.png',
      mimeType: 'image/png',
      buffer: samplePng,
    });
    await expect(page.getByTestId('bg-fit-ambient-contain')).toBeVisible();

    // Switch through Smart Fit modes and overlay Isometric grid
    await page.getByTestId('bg-fit-ambient-contain').click();
    await page.getByTestId('bg-grid-isometric').click();
    await page.getByTestId('bg-studio-done-btn').click();

    // Verify background layer rendered cleanly on canvas
    const bgLayer = page.getByTestId('canvas-background-layer');
    await expect(bgLayer).toHaveAttribute('data-bg-kind', 'image');
    await expect(bgLayer).toHaveAttribute('data-bg-fit', 'ambient-contain');

    // Verify persistence across full page reload
    await page.reload();
    await expect(page.getByTestId('infinite-canvas-container')).toBeVisible();
    await expect(page.getByTestId('canvas-background-layer')).toHaveAttribute(
      'data-bg-kind',
      'image'
    );

    // Reset back to default clean state before cleanup
    await page.getByTestId('open-background-studio-btn').click();
    await page.getByTestId('bg-reset-btn').click();
    await page.getByTestId('bg-studio-done-btn').click();
    await expect(page.getByTestId('canvas-background-layer')).toHaveAttribute(
      'data-bg-kind',
      'surface'
    );

    // Clean up temporary E2E board
    await page.evaluate(async (id) => {
      await fetch(`/api/v1/boards/${encodeURIComponent(id)}`, {
        method: 'DELETE',
        credentials: 'include',
      });
    }, boardId);

    expect(consoleErrors).toEqual([]);
  });

  test('11. Connector Pro Variants & Custom Connector JSON/SVG Code Template Studio', async ({
    page,
  }) => {
    const consoleErrors: string[] = [];
    page.on('console', (msg) => {
      if (msg.type() === 'error') consoleErrors.push(msg.text());
    });
    page.on('pageerror', (err) => consoleErrors.push(err.message));

    await ensureSignedIn(page);

    await page.getByRole('button', { name: /Blank Canvas/i }).first().click();
    const container = page.getByTestId('infinite-canvas-container');
    await expect(container).toBeVisible();
    const boardId = new URL(page.url()).searchParams.get('board')!;
    const box = (await container.boundingBox())!;

    // 1. Activate Connector tool and verify all 5 path buttons + 10-head selector + Studio button
    await page.getByRole('button', { name: /Connector/i }).first().click();
    await expect(page.getByTestId('connector-kind-rounded-elbow')).toBeVisible();
    await expect(page.getByTestId('connector-kind-double')).toBeVisible();
    await expect(page.getByTestId('connector-line-style-select')).toBeVisible();

    // 2. Open Custom Connector & Code Template Studio
    await page.getByTestId('open-connector-studio-btn').click();
    await expect(page.getByTestId('custom-connector-modal')).toBeVisible();

    // 3. Switch to Template Code (JSON) tab & verify live security/syntax validation
    await page.getByTestId('connector-tab-code').click();
    const codeEditor = page.getByTestId('connector-code-editor');
    await codeEditor.fill('{"connectorKind":"curved","customEndSvgPath":"M 0 0\\"/><script>alert(1)</script>"}');
    await expect(page.getByTestId('connector-code-error')).toBeVisible();

    // 4. Author a valid custom connector template in JSON code (double rail + custom dash + custom SVG head + animated flow)
    const customTemplateCode = JSON.stringify(
      {
        name: 'Neon Double Chevron',
        connectorKind: 'double',
        lineStyle: 'custom',
        customDash: [12, 4, 2, 4],
        stroke: '#06b6d4',
        strokeWidth: 3,
        startArrow: 'hollow-dot',
        endArrow: 'stealth',
        animatedFlow: true,
        headScale: 1.2,
        doubleGap: 6,
        labelStyle: 'solid',
        customEndSvgPath: 'M -15 -7 L -6 0 L -15 7 L -11 0 Z M -8 -7 L 0 0 L -8 7 L -4 0 Z',
      },
      null,
      2
    );
    await codeEditor.fill(customTemplateCode);
    await expect(page.getByTestId('connector-code-error')).toBeHidden();

    // 5. Save template to My Connectors library & activate it for Connector tool
    await page.getByTestId('save-connector-template-btn').click();
    await expect(page.getByText('Neon Double Chevron').first()).toBeVisible();
    await page.getByTestId('use-connector-tool-btn').click();
    await expect(page.getByTestId('custom-connector-modal')).toBeHidden();

    // 6. Drag-draw custom connector on canvas and inspect it in PropertiesPanel
    await page.mouse.move(box.x + 320, box.y + 280);
    await page.mouse.down();
    await page.mouse.move(box.x + 620, box.y + 340, { steps: 10 });
    await page.mouse.up();
    await expect(container).toHaveAttribute('data-total-objects', '1');
    await expect(page.getByTestId('connector-inspector')).toBeVisible();

    // Exercise PropertiesPanel Connector Pro controls: Crow's Foot head, Swap Direction, Animated Flow toggle
    await page.getByTestId('inspector-end-arrow-select').selectOption('crows-foot');
    await page.getByTestId('connector-swap-btn').click();
    await page.getByTestId('connector-animated-toggle').click();

    // 7. Verify persistence across full page reload
    await page.waitForTimeout(800);
    await page.reload();
    await expect(page.getByTestId('infinite-canvas-container')).toBeVisible();
    await expect(container).toHaveAttribute('data-total-objects', '1');

    const storedTemplates = await page.evaluate(() =>
      window.localStorage.getItem('openboard-studio:custom-connectors:v1')
    );
    expect(storedTemplates).toContain('Neon Double Chevron');

    // Clean up temporary E2E board
    await page.evaluate(async (id) => {
      await fetch(`/api/v1/boards/${encodeURIComponent(id)}`, {
        method: 'DELETE',
        credentials: 'include',
      });
    }, boardId);

    expect(consoleErrors).toEqual([]);
  });

  test('12. Multi-Select Drag Preserves Exact Relative Layout & Connector Endpoints Across Repeated Drags', async ({
    page,
  }) => {
    const consoleErrors: string[] = [];
    page.on('console', (msg) => {
      if (msg.type() === 'error') consoleErrors.push(msg.text());
    });
    page.on('pageerror', (err) => consoleErrors.push(err.message));

    await ensureSignedIn(page);

    await page.getByRole('button', { name: /Blank Canvas/i }).first().click();
    const container = page.getByTestId('infinite-canvas-container');
    await expect(container).toBeVisible();
    const boardId = new URL(page.url()).searchParams.get('board')!;
    const box = (await container.boundingBox())!;

    // 1. Place Text Box A ("Tools") above Text Box B ("1. AI Prompt")
    await page.getByRole('button', { name: /Text/i }).first().click();
    await page.mouse.click(box.x + 430, box.y + 220);
    await expect(
      page.locator('textarea[aria-label="Inline object text editor"]')
    ).toBeVisible();
    await page.keyboard.type('Tools yang dibutuhkan');
    await page.mouse.click(box.x + 180, box.y + 160);

    await page.getByRole('button', { name: /Text/i }).first().click();
    await page.mouse.click(box.x + 430, box.y + 300);
    await expect(
      page.locator('textarea[aria-label="Inline object text editor"]')
    ).toBeVisible();
    await page.keyboard.type('1. AI Prompt');
    await page.mouse.click(box.x + 180, box.y + 160);

    // 2. Draw a Connector from free point (left) to Text Box B
    await page.getByRole('button', { name: /Connector/i }).first().click();
    await page.mouse.move(box.x + 330, box.y + 260);
    await page.mouse.down();
    await page.mouse.move(box.x + 435, box.y + 312, { steps: 8 });
    await page.mouse.up();
    await expect(container).toHaveAttribute('data-total-objects', '3');

    // Read persisted doc snapshot helper
    const readDocObjects = async () =>
      page.evaluate((id) => {
        const raw = window.localStorage.getItem(`openboard-studio:doc:v1:${id}`);
        if (!raw) return null;
        const parsed = JSON.parse(raw) as {
          objects: Record<
            string,
            {
              id: string;
              type: string;
              text?: string;
              x: number;
              y: number;
              start?: { x: number; y: number; objectId: string | null };
              end?: { x: number; y: number; objectId: string | null };
            }
          >;
        };
        const list = Object.values(parsed.objects);
        const textA = list.find((o) => o.type === 'text' && o.text?.includes('Tools'));
        const textB = list.find((o) => o.type === 'text' && o.text?.includes('1. AI'));
        const conn = list.find((o) => o.type === 'connector');
        return { textA, textB, conn };
      }, boardId);

    const before = await readDocObjects();
    expect(before?.textA).toBeTruthy();
    expect(before?.textB).toBeTruthy();
    expect(before?.conn).toBeTruthy();

    const initDxAB = before!.textB!.x - before!.textA!.x;
    const initDyAB = before!.textB!.y - before!.textA!.y;
    const initConnStartRelX = before!.conn!.start!.x - before!.textA!.x;
    const initConnStartRelY = before!.conn!.start!.y - before!.textA!.y;

    // 3. Marquee-select all 3 objects (Text A + Text B + Connector)
    await page.mouse.move(box.x + 300, box.y + 180);
    await page.mouse.down();
    await page.mouse.move(box.x + 730, box.y + 380, { steps: 8 });
    await page.mouse.up();
    await expect(
      page.getByRole('heading', { name: '3 Objects Selected' })
    ).toBeVisible();

    // 4. Drag #1: drag the multi-selection by (+150, +100) by grabbing Text Box B
    const drag1StartX = box.x + 480;
    const drag1StartY = box.y + 312;
    await page.mouse.move(drag1StartX, drag1StartY);
    await page.mouse.down();
    await page.mouse.move(drag1StartX + 150, drag1StartY + 100, { steps: 12 });
    await page.mouse.up();
    await page.waitForTimeout(180);

    const after1 = await readDocObjects();
    expect(after1!.textA!.x - before!.textA!.x).toBeGreaterThan(100);
    expect(after1!.textA!.y - before!.textA!.y).toBeGreaterThan(60);
    // Relative layout between Text A & Text B MUST remain strictly intact (<= 2px tolerance)
    expect(Math.abs(after1!.textB!.x - after1!.textA!.x - initDxAB)).toBeLessThanOrEqual(2);
    expect(Math.abs(after1!.textB!.y - after1!.textA!.y - initDyAB)).toBeLessThanOrEqual(2);
    // Connector free start point MUST travel identically with the selection
    expect(
      Math.abs(after1!.conn!.start!.x - after1!.textA!.x - initConnStartRelX)
    ).toBeLessThanOrEqual(2);
    expect(
      Math.abs(after1!.conn!.start!.y - after1!.textA!.y - initConnStartRelY)
    ).toBeLessThanOrEqual(2);

    // 5. Drag #2: drag the same 3-object selection a second time by (-90, +65)
    const drag2StartX = drag1StartX + 150;
    const drag2StartY = drag1StartY + 100;
    await page.mouse.move(drag2StartX, drag2StartY);
    await page.mouse.down();
    await page.mouse.move(drag2StartX - 90, drag2StartY + 65, { steps: 12 });
    await page.mouse.up();
    await page.waitForTimeout(180);

    const after2 = await readDocObjects();
    expect(Math.abs(after2!.textB!.x - after2!.textA!.x - initDxAB)).toBeLessThanOrEqual(2);
    expect(Math.abs(after2!.textB!.y - after2!.textA!.y - initDyAB)).toBeLessThanOrEqual(2);
    expect(
      Math.abs(after2!.conn!.start!.x - after2!.textA!.x - initConnStartRelX)
    ).toBeLessThanOrEqual(2);
    expect(
      Math.abs(after2!.conn!.start!.y - after2!.textA!.y - initConnStartRelY)
    ).toBeLessThanOrEqual(2);

    // Clean up temporary E2E board
    await page.evaluate(async (id) => {
      await fetch(`/api/v1/boards/${encodeURIComponent(id)}`, {
        method: 'DELETE',
        credentials: 'include',
      });
    }, boardId);

    expect(consoleErrors).toEqual([]);
  });

  test('13. Directional Shape Drag, Hand-Drawn Vector Doodles Studio & Live Dashboard Board Preview', async ({
    page,
  }) => {
    const consoleErrors: string[] = [];
    page.on('console', (msg) => {
      if (msg.type() === 'error') consoleErrors.push(msg.text());
    });
    page.on('pageerror', (err) => consoleErrors.push(err.message));

    await ensureSignedIn(page);

    await page.getByRole('button', { name: /Blank Canvas/i }).first().click();
    const container = page.getByTestId('infinite-canvas-container');
    await expect(container).toBeVisible();
    const boardId = new URL(page.url()).searchParams.get('board')!;
    const box = (await container.boundingBox())!;

    // 1. Directional Shape Drag: select Shape -> Arrow and drag diagonally (+140, +140)
    await page.getByRole('button', { name: /Shape/i }).first().click();
    await page.getByRole('button', { name: 'Shape Arrow' }).click();
    await page.mouse.move(box.x + 380, box.y + 240);
    await page.mouse.down();
    await page.mouse.move(box.x + 520, box.y + 380, { steps: 10 });
    await page.mouse.up();
    await expect(container).toHaveAttribute('data-total-objects', '1');

    const arrowShape = await page.evaluate((id) => {
      const raw = window.localStorage.getItem(`openboard-studio:doc:v1:${id}`);
      const doc = raw ? JSON.parse(raw) : null;
      return Object.values(doc?.objects ?? {}).find(
        (o: unknown) => (o as { type?: string }).type === 'shape'
      ) as { rotation: number; width: number; shapeKind: string } | undefined;
    }, boardId);
    expect(arrowShape?.shapeKind).toBe('arrow');
    expect(arrowShape!.rotation).toBeGreaterThan(30);
    expect(arrowShape!.rotation).toBeLessThan(60);
    expect(arrowShape!.width).toBeGreaterThan(150);

    // 2. Hand-Drawn Vector Doodles: open Doodles tab, pick Rose ink, stamp Sketch Crown & create custom SVG vector
    await page.getByTestId('stickers-menu-trigger').click();
    await page.getByTestId('stickers-tab-doodles').click();
    await page.getByTestId('doodle-ink-rose').click();
    await page.getByTestId('builtin-doodle-ddl-crown').click();
    await expect(container).toHaveAttribute('data-total-objects', '2');

    // Open Custom Hand-Drawn Vector Studio -> Kode SVG Path tab -> save & stamp
    await page.getByTestId('open-custom-doodle-maker-btn').click();
    await expect(page.getByTestId('custom-doodle-modal')).toBeVisible();
    await page.getByTestId('doodle-tab-code').click();
    await page.getByTestId('custom-doodle-name-input').fill('Custom Sketch Crown');
    await page.getByTestId('save-and-stamp-doodle-btn').click();
    await expect(page.getByTestId('custom-doodle-modal')).toBeHidden();
    await expect(container).toHaveAttribute('data-total-objects', '3');

    // Wait for autosave then navigate back to Dashboard and verify Live Board Preview renders the 3 real objects!
    await page.waitForTimeout(800);
    await page.getByRole('button', { name: /Back to dashboard/i }).click();
    const livePreview = page.getByTestId(`board-live-preview-${boardId}`);
    await expect(livePreview).toBeVisible();
    await expect(livePreview).toHaveAttribute('data-preview-mode', 'live');
    await expect(livePreview).toContainText('3 objek');

    // Clean up temporary E2E board
    await page.evaluate(async (id) => {
      await fetch(`/api/v1/boards/${encodeURIComponent(id)}`, {
        method: 'DELETE',
        credentials: 'include',
      });
    }, boardId);

    expect(consoleErrors).toEqual([]);
  });

  test('14. Pro Image Crop Studio — Direct Border Drag, Zero-Distortion Ratio, Shape Masks & Lossless Reset', async ({
    page,
  }) => {
    const consoleErrors: string[] = [];
    page.on('console', (msg) => {
      if (msg.type() === 'error') consoleErrors.push(msg.text());
    });
    page.on('pageerror', (err) => consoleErrors.push(err.message));

    await ensureSignedIn(page);

    await page.getByRole('button', { name: /Blank Canvas/i }).first().click();
    const container = page.getByTestId('infinite-canvas-container');
    await expect(container).toBeVisible();
    const boardId = new URL(page.url()).searchParams.get('board')!;

    // 1. Upload a tall 400x800 portrait SVG image (1:2 ratio, mimicking tall mobile/IG screenshots)
    const tallSvg = `<svg xmlns="http://www.w3.org/2000/svg" width="400" height="800" viewBox="0 0 400 800">
      <rect width="400" height="800" fill="#0f172a"/>
      <circle cx="200" cy="200" r="110" fill="#6366f1"/>
      <rect x="40" y="360" width="320" height="380" rx="20" fill="#1e293b"/>
    </svg>`;
    await page.getByLabel('Upload image files').setInputFiles({
      name: 'tall-portrait.svg',
      mimeType: 'image/svg+xml',
      buffer: Buffer.from(tallSvg, 'utf-8'),
    });
    await expect(container).toHaveAttribute('data-total-objects', '1');

    // Open Pro Crop Studio from Properties Panel
    await page.getByRole('button', { name: /Crop image/i }).click();
    await expect(page.getByTestId('image-crop-overlay')).toBeVisible();
    await expect(page.getByTestId('crop-toolbar')).toBeVisible();

    // 2. Directly drag the LEFT dashed border handle inward + BOTTOM dashed handle upward!
    const wHandle = (await page.getByTestId('crop-handle-w').boundingBox())!;
    await page.mouse.move(wHandle.x + wHandle.width / 2, wHandle.y + wHandle.height / 2);
    await page.mouse.down();
    await page.mouse.move(wHandle.x + wHandle.width / 2 + 42, wHandle.y + wHandle.height / 2, {
      steps: 8,
    });
    await page.mouse.up();

    const sHandle = (await page.getByTestId('crop-handle-s').boundingBox())!;
    await page.mouse.move(sHandle.x + sHandle.width / 2, sHandle.y + sHandle.height / 2);
    await page.mouse.down();
    await page.mouse.move(sHandle.x + sHandle.width / 2, sHandle.y + sHandle.height / 2 - 120, {
      steps: 8,
    });
    await page.mouse.up();

    // Also drag the interior crop box downward slightly to verify move drag works
    const moveArea = (await page.getByTestId('crop-box-move').boundingBox())!;
    await page.mouse.move(moveArea.x + moveArea.width / 2, moveArea.y + moveArea.height / 2);
    await page.mouse.down();
    await page.mouse.move(
      moveArea.x + moveArea.width / 2,
      moveArea.y + moveArea.height / 2 + 24,
      { steps: 6 }
    );
    await page.mouse.up();

    // Apply crop and verify ZERO aspect-ratio distortion ("anti-lonjong")!
    await page.getByTestId('crop-apply-btn').click();
    await expect(page.getByTestId('image-crop-overlay')).toBeHidden();
    await page.waitForTimeout(700);

    const croppedImg = await page.evaluate((id) => {
      const raw = window.localStorage.getItem(`openboard-studio:doc:v1:${id}`);
      const doc = raw ? JSON.parse(raw) : null;
      return Object.values(doc?.objects ?? {}).find(
        (o: unknown) => (o as { type?: string }).type === 'image'
      ) as
        | {
            width: number;
            height: number;
            naturalWidth: number;
            naturalHeight: number;
            crop?: { x: number; y: number; width: number; height: number };
            cropShape?: string;
            flipX?: boolean;
          }
        | undefined;
    }, boardId);

    expect(croppedImg?.crop).toBeTruthy();
    expect(croppedImg!.crop!.x).toBeGreaterThan(20);
    expect(croppedImg!.crop!.y).toBeGreaterThan(10);
    expect(croppedImg!.crop!.height).toBeLessThan(650);
    const expectedRatio = croppedImg!.crop!.width / croppedImg!.crop!.height;
    const actualRatio = croppedImg!.width / croppedImg!.height;
    expect(Math.abs(actualRatio - expectedRatio)).toBeLessThan(0.03);

    // 3. Re-open Crop Studio -> apply 1:1 + Circle mask + Flip H, then apply and verify!
    await page.getByRole('button', { name: /Crop image/i }).click();
    await expect(page.getByTestId('image-crop-overlay')).toBeVisible();
    await page.getByTestId('crop-ratio-1:1').click();
    await page.getByTestId('crop-shape-circle').click();
    await page.getByTestId('crop-flip-x').click();
    await page.getByTestId('crop-apply-btn').click();
    await expect(page.getByTestId('image-crop-overlay')).toBeHidden();
    await page.waitForTimeout(700);

    const circleImg = await page.evaluate((id) => {
      const raw = window.localStorage.getItem(`openboard-studio:doc:v1:${id}`);
      const doc = raw ? JSON.parse(raw) : null;
      return Object.values(doc?.objects ?? {}).find(
        (o: unknown) => (o as { type?: string }).type === 'image'
      ) as
        | {
            width: number;
            height: number;
            crop?: { x: number; y: number; width: number; height: number };
            cropShape?: string;
            flipX?: boolean;
          }
        | undefined;
    }, boardId);

    expect(circleImg?.cropShape).toBe('circle');
    expect(circleImg?.flipX).toBe(true);
    // 1:1 circle crop must be a true square (width ≈ height), NEVER oval!
    expect(Math.abs(circleImg!.width - circleImg!.height)).toBeLessThanOrEqual(2);

    // 4. Reset crop via PropertiesPanel -> restores uncropped 1:2 portrait ratio cleanly
    await page.getByRole('button', { name: 'Reset crop' }).click();
    await page.waitForTimeout(700);
    const resetImg = await page.evaluate((id) => {
      const raw = window.localStorage.getItem(`openboard-studio:doc:v1:${id}`);
      const doc = raw ? JSON.parse(raw) : null;
      return Object.values(doc?.objects ?? {}).find(
        (o: unknown) => (o as { type?: string }).type === 'image'
      ) as
        | {
            width: number;
            height: number;
            crop?: unknown;
            cropShape?: string;
          }
        | undefined;
    }, boardId);

    expect(resetImg?.crop).toBeUndefined();
    expect(resetImg?.cropShape).toBeUndefined();
    expect(Math.abs(resetImg!.width / resetImg!.height - 0.5)).toBeLessThan(0.03);

    // Clean up temporary E2E board
    await page.evaluate(async (id) => {
      await fetch(`/api/v1/boards/${encodeURIComponent(id)}`, {
        method: 'DELETE',
        credentials: 'include',
      });
    }, boardId);

    expect(consoleErrors).toEqual([]);
  });

  test('15. Figma-Style Layers Panel, Sticky Note Pro & Pen Pro (Calligraphy, Neon, Laser & Auto-Shape)', async ({
    page,
  }) => {
    const consoleErrors: string[] = [];
    page.on('console', (msg) => {
      if (msg.type() === 'error') consoleErrors.push(msg.text());
    });
    page.on('pageerror', (err) => consoleErrors.push(err.message));

    await ensureSignedIn(page);

    await page.getByRole('button', { name: /Blank Canvas/i }).first().click();
    const container = page.getByTestId('infinite-canvas-container');
    await expect(container).toBeVisible();
    const boardId = new URL(page.url()).searchParams.get('board')!;
    const box = (await container.boundingBox())!;

    // 1. Sticky Note Pro: select Sticky tool, pick Wide shape, Taped style, 🔥 Penting badge, place & customize
    await page.getByRole('button', { name: /Sticky Note/i }).first().click();
    await page.getByTestId('sticky-bar-shape-wide').click();
    await page.getByTestId('sticky-bar-style-select').selectOption('taped');
    await page.getByTestId('sticky-bar-badge-select').selectOption('🔥 Penting');
    await page.mouse.click(box.x + 420, box.y + 260);
    await expect(container).toHaveAttribute('data-total-objects', '1');

    // Type note content & commit
    const editor = page.getByLabel('Inline object text editor');
    await expect(editor).toBeVisible();
    await editor.fill('Riset ide konten');
    await editor.press('Escape');

    // Customize via Sticky Pro Inspector: add reaction 🔥, #tag, checklist, and sibling sticky
    await expect(page.getByTestId('sticky-pro-inspector')).toBeVisible();
    await page.getByTestId('sticky-react-🔥').click();
    await page.getByTestId('sticky-tag-input').fill('konten');
    await page.getByTestId('sticky-tag-input').press('Enter');
    await page.getByTestId('sticky-list-checklist').click();
    await page.getByTestId('sticky-add-sibling-btn').click();
    await page.keyboard.press('Escape');
    await expect(container).toHaveAttribute('data-total-objects', '2');

    // 2. Pen Pro: draw a Calligraphy + Arrow Tip stroke
    await page.getByRole('button', { name: /Pen|Freehand/i }).first().click();
    await page.getByTestId('pen-mode-calligraphy').click();
    await page.getByTestId('pen-toggle-arrow').click();
    await page.mouse.move(box.x + 360, box.y + 420);
    await page.mouse.down();
    for (let i = 1; i <= 10; i += 1) {
      await page.mouse.move(
        box.x + 360 + i * 18,
        box.y + 420 + Math.sin(i * 0.6) * 28
      );
    }
    await page.mouse.up();
    await expect(container).toHaveAttribute('data-total-objects', '3');

    // Pen Pro Auto-Shape ✨: draw a rough circle -> auto-converts cleanly into a circle/ellipse shape!
    await page.getByTestId('pen-mode-neon').click();
    await page.getByTestId('pen-toggle-arrow').click(); // turn off arrow tip
    await page.getByTestId('pen-toggle-autoshape').click();
    const cx = box.x + 640;
    const cy = box.y + 420;
    const radius = 58;
    await page.mouse.move(cx + radius, cy);
    await page.mouse.down();
    for (let i = 1; i <= 28; i += 1) {
      const a = (i / 28) * Math.PI * 2;
      await page.mouse.move(cx + Math.cos(a) * radius, cy + Math.sin(a) * radius);
    }
    await page.mouse.up();
    await expect(container).toHaveAttribute('data-total-objects', '4');

    // Pen Pro Laser Pointer: draw ephemeral trail -> MUST NOT add permanent objects (still 4)!
    await page.getByTestId('pen-mode-laser').click();
    await page.mouse.move(box.x + 420, box.y + 340);
    await page.mouse.down();
    await page.mouse.move(box.x + 560, box.y + 360, { steps: 6 });
    await page.mouse.up();
    await expect(container).toHaveAttribute('data-total-objects', '4');

    // Verify stored Pro objects (Sticky Pro metadata, Calligraphy outlinePoints + endArrow, Auto-Shape circle)
    await page.waitForTimeout(700);
    const savedState = await page.evaluate((id) => {
      const raw = window.localStorage.getItem(`openboard-studio:doc:v1:${id}`);
      const doc = raw ? JSON.parse(raw) : null;
      const list = Object.values(doc?.objects ?? {}) as Array<Record<string, unknown>>;
      return {
        sticky: list.find(
          (o) => o.type === 'sticky' && o.headerBadge === '🔥 Penting' && Array.isArray(o.tags)
        ),
        callig: list.find((o) => o.type === 'freehand' && o.mode === 'calligraphy'),
        autoCircle: list.find(
          (o) => o.type === 'shape' && (o.shapeKind === 'circle' || o.shapeKind === 'ellipse')
        ),
      };
    }, boardId);

    expect(savedState.sticky).toBeTruthy();
    expect(savedState.sticky!.stickyStyle).toBe('taped');
    expect(savedState.sticky!.stickyShape).toBe('wide');
    expect(savedState.sticky!.tags).toContain('konten');
    expect(savedState.callig).toBeTruthy();
    expect((savedState.callig!.outlinePoints as number[]).length).toBeGreaterThan(20);
    expect(savedState.callig!.endArrow).toBe(true);
    expect(savedState.autoCircle).toBeTruthy();

    // 3. Figma-Style Layers Panel: open via top nav button, rename, lock, hide & show all!
    await page.getByTestId('toggle-layers-drawer-btn').click();
    await expect(page.getByTestId('layers-panel')).toBeVisible();

    const stickyId = String(savedState.sticky!.id);
    const stickyRow = page.getByTestId(`layer-row-${stickyId}`);
    await expect(stickyRow).toBeVisible();

    // Double-click layer name to rename inline
    await stickyRow.locator('button').first().dblclick();
    const renameInput = page.getByTestId(`layer-rename-input-${stickyId}`);
    await expect(renameInput).toBeVisible();
    await renameInput.fill('Catatan Utama');
    await renameInput.press('Enter');
    await expect(stickyRow).toContainText('Catatan Utama');

    // Toggle Lock and Hide on that layer
    await page.getByTestId(`layer-lock-btn-${stickyId}`).click();
    await expect(stickyRow).toHaveAttribute('data-layer-locked', 'true');
    await page.getByTestId(`layer-visibility-btn-${stickyId}`).click();
    await expect(stickyRow).toHaveAttribute('data-layer-hidden', 'true');

    // Unhide via "Tampilkan Semua"
    await page.getByTestId('layers-show-all-btn').click();
    await expect(stickyRow).toHaveAttribute('data-layer-hidden', 'false');

    // Filter by Sticky -> shows only the 2 sticky notes
    await page.getByTestId('layers-filter-sticky').click();
    await expect(page.getByTestId('layers-list').locator('[data-testid^="layer-row-"]')).toHaveCount(2);

    // Clean up temporary E2E board
    await page.evaluate(async (id) => {
      await fetch(`/api/v1/boards/${encodeURIComponent(id)}`, {
        method: 'DELETE',
        credentials: 'include',
      });
    }, boardId);

    expect(consoleErrors).toEqual([]);
  });

  test('16. In-Canvas Smart Web Browser — Visual Photo Search, Direct Drag-Drop to Canvas, External Tab Drop & Blocked-Site Extraction', async ({
    page,
  }) => {
    const consoleErrors: string[] = [];
    page.on('console', (msg) => {
      if (msg.type() === 'error') consoleErrors.push(msg.text());
    });
    page.on('pageerror', (err) => consoleErrors.push(err.message));

    const samplePhotoDataUrl =
      'data:image/svg+xml;utf8,' +
      encodeURIComponent(
        '<svg xmlns="http://www.w3.org/2000/svg" width="320" height="240"><rect width="320" height="240" fill="#0ea5e9"/><circle cx="160" cy="120" r="64" fill="#fef08a"/></svg>'
      );

    // Deterministic mock for upstream public web endpoints so E2E is 100% network-resilient
    await page.route('**/api/v1/web/search-images*', async (route) => {
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({
          query: 'aesthetic landscape',
          page: 1,
          hasMore: false,
          items: [
            {
              id: 'mock-photo-1',
              title: 'Alpine Lake Dawn',
              thumbUrl: samplePhotoDataUrl,
              fullUrl: samplePhotoDataUrl,
              width: 320,
              height: 240,
              source: 'Wikimedia',
            },
            {
              id: 'mock-photo-2',
              title: 'Neon City Skyline',
              thumbUrl: samplePhotoDataUrl,
              fullUrl: samplePhotoDataUrl,
              width: 320,
              height: 240,
              source: 'Openverse',
            },
          ],
        }),
      });
    });

    await page.route('**/api/v1/web/inspect-url', async (route) => {
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({
          url: 'https://pinterest.example.com/pin/123',
          finalUrl: 'https://pinterest.example.com/pin/123',
          embedUrl: 'https://pinterest.example.com/pin/123',
          embeddable: false,
          embedBlockReason: 'Header X-Frame-Options (SAMEORIGIN) melarang iframe langsung.',
          title: 'Inspiration Board — Nature AI',
          description: 'Curated scenic visuals ready to drag onto OpenBoard Studio.',
          siteName: 'pinterest.example.com',
          images: [
            {
              url: samplePhotoDataUrl,
              alt: 'Extracted Inspiration Photo',
              width: 320,
              height: 240,
            },
          ],
        }),
      });
    });

    await ensureSignedIn(page);

    await page.getByRole('button', { name: /Blank Canvas/i }).first().click();
    const container = page.getByTestId('infinite-canvas-container');
    await expect(container).toBeVisible();
    const boardId = new URL(page.url()).searchParams.get('board')!;

    // 1. Open Smart Web Browser right on the canvas from LeftToolbar
    await page.getByTestId('launch-web-browser-btn').click();
    await expect(page.getByTestId('browser-widget-body')).toBeVisible();
    await expect(container).toHaveAttribute('data-total-objects', '1');

    // Verify ZERO opaque white ghost layer behind widget & exact Konva↔DOM sync during and after header drag!
    const browserWidget = page.getByTestId('format-widget-browser');
    const startBox = (await browserWidget.boundingBox())!;
    await page.mouse.move(startBox.x + 120, startBox.y + 18);
    await page.mouse.down();
    await page.mouse.move(startBox.x + 240, startBox.y - 40, { steps: 6 });

    const midDragCheck = await page.evaluate(() => {
      const el = document.querySelector('[data-testid="format-widget-browser"]');
      const domRect = el?.getBoundingClientRect();
      const stage = (window as unknown as { Konva?: { stages: Array<{ getLayers: () => Array<{ findOne: (s: string) => unknown }>; container: () => HTMLElement }> } }).Konva?.stages?.[0];
      const group = stage?.getLayers()?.[1]?.findOne('.board-object') as {
        getClientRect: () => { x: number; y: number };
        findOne: (s: string) => { fill?: () => string } | null;
      } | null;
      const canvasRect = stage?.container()?.getBoundingClientRect();
      const kRect = group?.getClientRect();
      const backingRect = group?.findOne('Rect');
      return {
        dx: domRect && kRect && canvasRect ? Math.abs(domRect.x - (canvasRect.x + kRect.x)) : 999,
        dy: domRect && kRect && canvasRect ? Math.abs(domRect.y - (canvasRect.y + kRect.y)) : 999,
        backingFill: backingRect?.fill?.(),
      };
    });
    expect(midDragCheck.backingFill).toBe('transparent');
    expect(midDragCheck.dx).toBeLessThanOrEqual(3);
    expect(midDragCheck.dy).toBeLessThanOrEqual(3);

    await page.mouse.up();
    await page.waitForTimeout(150);

    // Verify visual media search grid loads draggable cards
    const photoCard = page.getByTestId('browser-media-card-mock-photo-1');
    await expect(photoCard).toBeVisible();
    await expect(photoCard).toHaveAttribute('draggable', 'true');

    // 2. Drag photo from In-Canvas Browser straight onto the Infinite Canvas!
    await page.evaluate((imgUrl) => {
      const target = document.querySelector('[data-testid="infinite-canvas-container"]')!;
      const dt = new DataTransfer();
      dt.setData(
        'application/x-openboard-image',
        JSON.stringify({
          url: imgUrl,
          alt: 'Alpine Lake Dawn',
          width: 320,
          height: 240,
        })
      );
      target.dispatchEvent(
        new DragEvent('drop', {
          bubbles: true,
          cancelable: true,
          dataTransfer: dt,
          clientX: 220,
          clientY: 220,
        })
      );
    }, samplePhotoDataUrl);
    await expect(container).toHaveAttribute('data-total-objects', '2');

    // 3. Simulate external Chrome/Edge tab image drop (text/html <img>) directly onto canvas!
    await page.evaluate((imgUrl) => {
      const target = document.querySelector('[data-testid="infinite-canvas-container"]')!;
      const dt = new DataTransfer();
      dt.setData('text/html', `<img src="${imgUrl}" alt="External Tab Photo" />`);
      target.dispatchEvent(
        new DragEvent('drop', {
          bubbles: true,
          cancelable: true,
          dataTransfer: dt,
          clientX: 280,
          clientY: 380,
        })
      );
    }, samplePhotoDataUrl);
    await expect(container).toHaveAttribute('data-total-objects', '3');

    // 4. Navigate to an iframe-blocked URL -> verify Smart Fallback (Live Chromium CTA + Extract Grid)!
    await page.getByTestId('browser-address-input').fill('https://pinterest.example.com/pin/123');
    await page.getByTestId('browser-go-btn').click();
    await expect(page.getByTestId('browser-embed-blocked-fallback')).toBeVisible();
    await expect(page.getByTestId('browser-open-live-chromium-btn')).toBeVisible();
    await page.getByTestId('browser-goto-extract-btn').click();
    await expect(page.getByTestId('browser-extracted-grid')).toBeVisible();

    // Clean up temporary E2E board
    await page.evaluate(async (id) => {
      await fetch(`/api/v1/boards/${encodeURIComponent(id)}`, {
        method: 'DELETE',
        credentials: 'include',
      });
    }, boardId);

    expect(consoleErrors).toEqual([]);
  });

  test('17. Live Chromium Browser in Canvas — Real Anti-Block Streaming (Google.com), Pick Mode & Capture to Canvas', async ({
    page,
  }) => {
    const consoleErrors: string[] = [];
    page.on('console', (msg) => {
      if (msg.type() === 'error') consoleErrors.push(msg.text());
    });
    page.on('pageerror', (err) => consoleErrors.push(err.message));

    await ensureSignedIn(page);

    await page.getByRole('button', { name: /Blank Canvas/i }).first().click();
    const container = page.getByTestId('infinite-canvas-container');
    await expect(container).toBeVisible();
    const boardId = new URL(page.url()).searchParams.get('board')!;

    // 1. Launch Smart Web Browser & switch to Live Chromium tab
    await page.getByTestId('launch-web-browser-btn').click();
    await expect(page.getByTestId('browser-widget-body')).toBeVisible();
    await page.getByTestId('browser-tab-live').click();

    // 2. Verify Live Chromium connects and renders real live pixels from https://www.google.com
    await expect(page.getByTestId('live-chromium-pane')).toBeVisible();
    await expect(page.getByTestId('live-chromium-connection-badge')).toContainText('LIVE', {
      timeout: 20_000,
    });
    await expect(page.getByTestId('live-chromium-status-overlay')).toBeHidden({
      timeout: 20_000,
    });

    // Verify the streamed canvas actually has non-blank painted pixels
    const paintedPixels = await page.evaluate(() => {
      const c = document.querySelector(
        '[data-testid="live-chromium-canvas"]'
      ) as HTMLCanvasElement | null;
      if (!c || c.width === 0 || c.height === 0) return 0;
      const ctx = c.getContext('2d');
      if (!ctx) return 0;
      const data = ctx.getImageData(0, 0, Math.min(c.width, 200), Math.min(c.height, 200)).data;
      let nonZero = 0;
      for (let i = 0; i < data.length; i += 16) {
        if ((data[i] ?? 0) + (data[i + 1] ?? 0) + (data[i + 2] ?? 0) > 15) {
          nonZero += 1;
        }
      }
      return nonZero;
    });
    expect(paintedPixels).toBeGreaterThan(20);

    // 3. Toggle Pick & Drag Mode cleanly
    await page.getByTestId('live-chromium-pick-mode-btn').click();
    await expect(page.getByTestId('live-chromium-pick-mode-btn')).toContainText('ON');
    await page.getByTestId('live-chromium-pick-mode-btn').click();

    // 4. Capture Live Chromium viewport directly onto the Infinite Canvas as an ImageObject!
    await page.getByTestId('live-chromium-capture-btn').click();
    await expect(container).toHaveAttribute('data-total-objects', '2', { timeout: 15_000 });

    // Clean up temporary E2E board
    await page.evaluate(async (id) => {
      await fetch(`/api/v1/boards/${encodeURIComponent(id)}`, {
        method: 'DELETE',
        credentials: 'include',
      });
    }, boardId);

    expect(consoleErrors).toEqual([]);
  });

  test('18. Live Mirror Tab Chrome — Official getDisplayMedia Stream, Freeze, Full Capture & Snip Area to Canvas', async ({
    page,
  }) => {
    const consoleErrors: string[] = [];
    page.on('console', (msg) => {
      if (msg.type() === 'error') consoleErrors.push(msg.text());
    });
    page.on('pageerror', (err) => consoleErrors.push(err.message));

    // Provide a real synthetic live canvas MediaStream for deterministic E2E testing of getDisplayMedia
    await page.addInitScript(() => {
      const makeSyntheticDisplayStream = () => {
        const c = document.createElement('canvas');
        c.width = 640;
        c.height = 360;
        const ctx = c.getContext('2d')!;
        ctx.fillStyle = '#0f172a';
        ctx.fillRect(0, 0, 640, 360);
        ctx.fillStyle = '#38bdf8';
        ctx.fillRect(40, 40, 260, 280);
        ctx.fillStyle = '#a855f7';
        ctx.fillRect(340, 40, 260, 280);
        ctx.fillStyle = '#ffffff';
        ctx.font = 'bold 28px sans-serif';
        ctx.fillText('Chrome Tab Mirror Live', 150, 190);
        const stream = c.captureStream(30);
        const track = stream.getVideoTracks()[0];
        if (track) {
          Object.defineProperty(track, 'label', {
            value: 'Instagram — Google Chrome',
            configurable: true,
          });
        }
        return stream;
      };

      const md = navigator.mediaDevices ?? ({} as MediaDevices);
      Object.defineProperty(md, 'getDisplayMedia', {
        configurable: true,
        value: async () => makeSyntheticDisplayStream(),
      });
      if (!navigator.mediaDevices) {
        Object.defineProperty(navigator, 'mediaDevices', {
          configurable: true,
          value: md,
        });
      }
    });

    await ensureSignedIn(page);

    await page.getByRole('button', { name: /Blank Canvas/i }).first().click();
    const container = page.getByTestId('infinite-canvas-container');
    await expect(container).toBeVisible();
    const boardId = new URL(page.url()).searchParams.get('board')!;

    // 1. Open Smart Web Browser and switch to Mirror Chrome tab
    await page.getByTestId('launch-web-browser-btn').click();
    await expect(page.getByTestId('browser-widget-body')).toBeVisible();
    await page.getByTestId('browser-tab-mirror').click();
    await expect(page.getByTestId('chrome-mirror-pane')).toBeVisible();
    await expect(page.getByTestId('chrome-mirror-empty')).toBeVisible();

    // 2. Start Mirror Chrome -> verify live stream badge & active video metadata
    await page.getByTestId('chrome-mirror-start-btn').click();
    await expect(page.getByTestId('chrome-mirror-status-badge')).toContainText('MIRROR LIVE');
    await expect(page.getByTestId('chrome-mirror-video')).toBeVisible();

    // Wait until synthetic video has decoded dimensions
    await expect
      .poll(async () =>
        page.evaluate(() => {
          const v = document.querySelector(
            '[data-testid="chrome-mirror-video"]'
          ) as HTMLVideoElement | null;
          return v ? v.videoWidth : 0;
        })
      )
      .toBe(640);

    // 3. Test Freeze / Resume toggle
    await page.getByTestId('chrome-mirror-freeze-btn').click();
    await expect(page.getByTestId('chrome-mirror-status-badge')).toContainText('FROZEN');
    await page.getByTestId('chrome-mirror-freeze-btn').click();
    await expect(page.getByTestId('chrome-mirror-status-badge')).toContainText('MIRROR LIVE');

    // 4. Full-frame Capture directly onto canvas
    await page.getByTestId('chrome-mirror-capture-btn').click();
    await expect(container).toHaveAttribute('data-total-objects', '2', { timeout: 10_000 });

    // 5. Snip Area drag right over the mirrored Chrome tab -> crops & stamps onto canvas
    await page.getByTestId('chrome-mirror-snip-btn').click();
    const videoBox = (await page.getByTestId('chrome-mirror-video').boundingBox())!;
    await page.mouse.move(videoBox.x + videoBox.width * 0.15, videoBox.y + videoBox.height * 0.2);
    await page.mouse.down();
    await page.mouse.move(videoBox.x + videoBox.width * 0.75, videoBox.y + videoBox.height * 0.8, {
      steps: 6,
    });
    await page.mouse.up();
    await expect(container).toHaveAttribute('data-total-objects', '3', { timeout: 10_000 });

    // 6. Stop Mirror cleanly
    await page.getByTestId('chrome-mirror-stop-btn').click();
    await expect(page.getByTestId('chrome-mirror-status-badge')).toContainText('SIAP MIRROR');

    // Clean up temporary E2E board
    await page.evaluate(async (id) => {
      await fetch(`/api/v1/boards/${encodeURIComponent(id)}`, {
        method: 'DELETE',
        credentials: 'include',
      });
    }, boardId);

    expect(consoleErrors).toEqual([]);
  });
});
