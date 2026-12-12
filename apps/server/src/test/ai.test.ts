import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import type {
  AiGenerateResponse,
  AiStatusInfo,
  DocumentVisualizeResponse,
  FlowExecuteResponse,
  ParsedDocumentPreview,
} from '@openboard/shared';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { buildServer } from '../app';

function extractCookie(setCookieHeader: string | string[] | undefined): string {
  const first = Array.isArray(setCookieHeader) ? setCookieHeader[0] : setCookieHeader;
  return (first ?? '').split(';')[0] ?? '';
}

describe('Phase 7 — Optional AI Integration (Local Engine, Adapter & RBAC)', () => {
  let tmpDir: string;
  let server: Awaited<ReturnType<typeof buildServer>>;
  let ownerCookie = '';
  let viewerCookie = '';
  let boardId = '';

  beforeAll(async () => {
    tmpDir = await fs.mkdtemp(path.join(os.tmpdir(), 'openboard-p7-ai-'));
    server = await buildServer({
      config: {
        databaseUrl: undefined,
        sqlitePath: path.join(tmpDir, 'ai.sqlite'),
        storageDriver: 'local',
        localStorageDir: path.join(tmpDir, 'uploads'),
      },
      logger: false,
    });

    const loginRes = await server.app.inject({
      method: 'POST',
      url: '/api/v1/auth/login',
      payload: { email: 'alex@openboard.local', password: 'OpenBoard123!' },
    });
    ownerCookie = extractCookie(loginRes.headers['set-cookie']);

    const viewerReg = await server.app.inject({
      method: 'POST',
      url: '/api/v1/auth/register',
      payload: {
        email: 'aiviewer@openboard.local',
        password: 'Password123!',
        displayName: 'AI Viewer',
      },
    });
    viewerCookie = extractCookie(viewerReg.headers['set-cookie']);

    const createRes = await server.app.inject({
      method: 'POST',
      url: '/api/v1/boards',
      headers: { cookie: ownerCookie },
      payload: {
        workspaceId: 'ws-product-studio',
        title: 'AI Workshop Sandbox',
        templateId: 'brainstorming',
      },
    });
    boardId = (createRes.json() as { board: { id: string } }).board.id;

    await server.app.inject({
      method: 'POST',
      url: `/api/v1/boards/${boardId}/members`,
      headers: { cookie: ownerCookie },
      payload: { email: 'aiviewer@openboard.local', role: 'VIEWER' },
    });
  });

  afterAll(async () => {
    await server.app.close();
    await fs.rm(tmpDir, { recursive: true, force: true });
  });

  it('reports local zero-dependency AI status and enforces EDITOR+ RBAC', async () => {
    const statusRes = await server.app.inject({
      method: 'GET',
      url: '/api/v1/ai/status',
    });
    expect(statusRes.statusCode).toBe(200);
    const status = statusRes.json() as AiStatusInfo;
    expect(status.enabled).toBe(true);
    expect(status.defaultProvider).toBe('local');
    expect(status.supportedActions).toEqual([
      'mindmap',
      'stickies',
      'summarize',
      'flowchart',
      'cluster',
    ]);

    // VIEWER cannot invoke AI board generation (403)
    const viewerAttempt = await server.app.inject({
      method: 'POST',
      url: `/api/v1/boards/${boardId}/ai/generate`,
      headers: { cookie: viewerCookie },
      payload: { action: 'mindmap', prompt: 'Launch Strategy' },
    });
    expect(viewerAttempt.statusCode).toBe(403);
  });

  it('generates Mind Maps, Sticky Notes, Flowcharts, Summaries, and Clustered Sticky Frames', async () => {
    // 1. Mind Map
    const mmRes = await server.app.inject({
      method: 'POST',
      url: `/api/v1/boards/${boardId}/ai/generate`,
      headers: { cookie: ownerCookie },
      payload: {
        action: 'mindmap',
        prompt: 'Mobile App Launch: Design, Engineering, Beta Testing, Marketing',
        centerX: 0,
        centerY: 0,
      },
    });
    expect(mmRes.statusCode).toBe(200);
    const mm = mmRes.json() as AiGenerateResponse;
    expect(mm.engineUsed).toBe('local');
    expect(mm.objects.some((o) => o.type === 'shape')).toBe(true);
    expect(mm.objects.some((o) => o.type === 'connector')).toBe(true);

    // 2. Sticky Notes
    const stRes = await server.app.inject({
      method: 'POST',
      url: `/api/v1/boards/${boardId}/ai/generate`,
      headers: { cookie: ownerCookie },
      payload: {
        action: 'stickies',
        prompt: 'Improve onboarding\nAdd keyboard shortcuts\nReduce canvas latency\nShip dark mode',
      },
    });
    expect(stRes.statusCode).toBe(200);
    const st = stRes.json() as AiGenerateResponse;
    expect(st.objects).toHaveLength(4);
    expect(st.objects.every((o) => o.type === 'sticky')).toBe(true);

    // 3. Flowchart with Decision Diamond & Yes/No branches
    const fcRes = await server.app.inject({
      method: 'POST',
      url: `/api/v1/boards/${boardId}/ai/generate`,
      headers: { cookie: ownerCookie },
      payload: {
        action: 'flowchart',
        prompt: 'User Sign In -> Valid Password? -> Open Dashboard',
      },
    });
    expect(fcRes.statusCode).toBe(200);
    const fc = fcRes.json() as AiGenerateResponse;
    expect(
      fc.objects.some((o) => o.type === 'shape' && o.shapeKind === 'diamond')
    ).toBe(true);
    expect(
      fc.objects.some((o) => o.type === 'connector' && o.label === 'Yes')
    ).toBe(true);
    expect(
      fc.objects.some((o) => o.type === 'connector' && o.label === 'No')
    ).toBe(true);

    // 4. Summarize existing brainstorming board notes into a Summary Frame
    const sumRes = await server.app.inject({
      method: 'POST',
      url: `/api/v1/boards/${boardId}/ai/generate`,
      headers: { cookie: ownerCookie },
      payload: { action: 'summarize' },
    });
    expect(sumRes.statusCode).toBe(200);
    const sum = sumRes.json() as AiGenerateResponse;
    expect(sum.summaryText).toBeTruthy();
    expect(sum.objects.some((o) => o.type === 'frame')).toBe(true);

    // 5. Organize / Cluster existing sticky notes into themed Frames
    const clRes = await server.app.inject({
      method: 'POST',
      url: `/api/v1/boards/${boardId}/ai/generate`,
      headers: { cookie: ownerCookie },
      payload: { action: 'cluster' },
    });
    expect(clRes.statusCode).toBe(200);
    const cl = clRes.json() as AiGenerateResponse;
    expect(cl.newFrames && cl.newFrames.length).toBeGreaterThanOrEqual(1);
    expect(cl.patches && Object.keys(cl.patches).length).toBeGreaterThanOrEqual(3);
  });

  it('falls back gracefully to the local engine when an external Ollama endpoint is unreachable', async () => {
    const res = await server.app.inject({
      method: 'POST',
      url: `/api/v1/boards/${boardId}/ai/generate`,
      headers: { cookie: ownerCookie },
      payload: {
        action: 'stickies',
        prompt: 'Offline resilience test',
        providerOverride: {
          mode: 'ollama',
          baseUrl: 'http://127.0.0.1:1',
          model: 'llama3.2',
        },
      },
    });
    expect(res.statusCode).toBe(200);
    const body = res.json() as AiGenerateResponse;
    expect(body.engineUsed).toBe('local');
    expect(body.fallbackNotice).toContain('fell back');
    expect(body.objects.length).toBeGreaterThanOrEqual(4);
  });

  it('executes Visual AI Flow steps with upstream context, enforces RBAC, and validates Talktrack audio uploads', async () => {
    // 1. Viewer blocked from executing Visual AI Flow steps
    const viewerFlow = await server.app.inject({
      method: 'POST',
      url: `/api/v1/boards/${boardId}/flows/execute`,
      headers: { cookie: viewerCookie },
      payload: {
        prompt: 'Create sprint plan',
        outputFormat: 'table',
        anchorX: 100,
        anchorY: 100,
      },
    });
    expect(viewerFlow.statusCode).toBe(403);

    // 2. Editor executes Doc -> Table Flow step with upstream context
    const docFlow = await server.app.inject({
      method: 'POST',
      url: `/api/v1/boards/${boardId}/flows/execute`,
      headers: { cookie: ownerCookie },
      payload: {
        stepTitle: 'Discovery Brief',
        prompt: 'Synthesize customer research findings into an actionable brief',
        outputFormat: 'doc',
        upstreamContext: [
          'Users want faster offline sync',
          'Teams need live polls and spinners',
          'Designers need click-through wireframes',
        ],
        anchorX: 120,
        anchorY: 420,
      },
    });
    expect(docFlow.statusCode).toBe(200);
    const docBody = docFlow.json() as FlowExecuteResponse;
    expect(docBody.objects).toHaveLength(1);
    expect(docBody.objects[0]!.type).toBe('doc');
    if (docBody.objects[0]!.type === 'doc') {
      expect(docBody.objects[0]!.content).toContain('faster offline sync');
    }

    const tableFlow = await server.app.inject({
      method: 'POST',
      url: `/api/v1/boards/${boardId}/flows/execute`,
      headers: { cookie: ownerCookie },
      payload: {
        stepTitle: 'Sprint Table',
        prompt: 'Turn brief into sprint deliverables',
        outputFormat: 'table',
        upstreamContext: ['Faster offline sync', 'Live polls and spinners'],
        anchorX: 640,
        anchorY: 420,
      },
    });
    expect(tableFlow.statusCode).toBe(200);
    const tblBody = tableFlow.json() as FlowExecuteResponse;
    expect(tblBody.objects[0]!.type).toBe('table');

    // 3. Valid WAV audio upload succeeds for Talktrack; spoofed WAV fails with 415
    const validWav = Buffer.concat([
      Buffer.from('RIFF', 'ascii'),
      Buffer.alloc(4, 0),
      Buffer.from('WAVE', 'ascii'),
      Buffer.alloc(16, 0),
    ]);
    const boundary = '----OpenBoardAudioTestBoundary';
    const buildMultipart = (buf: Buffer, filename: string, mime: string) =>
      Buffer.concat([
        Buffer.from(
          `--${boundary}\r\nContent-Disposition: form-data; name="file"; filename="${filename}"\r\nContent-Type: ${mime}\r\n\r\n`
        ),
        buf,
        Buffer.from(`\r\n--${boundary}--\r\n`),
      ]);

    const goodAudio = await server.app.inject({
      method: 'POST',
      url: `/api/v1/boards/${boardId}/assets`,
      headers: {
        cookie: ownerCookie,
        'content-type': `multipart/form-data; boundary=${boundary}`,
      },
      payload: buildMultipart(validWav, 'walkthrough.wav', 'audio/wav'),
    });
    expect(goodAudio.statusCode).toBe(201);

    const fakeAudio = await server.app.inject({
      method: 'POST',
      url: `/api/v1/boards/${boardId}/assets`,
      headers: {
        cookie: ownerCookie,
        'content-type': `multipart/form-data; boundary=${boundary}`,
      },
      payload: buildMultipart(
        Buffer.from('not-a-real-wav-file'),
        'spoof.wav',
        'audio/wav'
      ),
    });
    expect(fakeAudio.statusCode).toBe(415);
  });

  it('parses real PDF & Markdown documents, rejects spoofed PDFs, and generates all 4 visual summary styles + multi-provider fallback', async () => {
    // Helper generating a valid PDF 1.4 with real text stream & exact xref table
    const makeTestPdf = (lines: string[]): Buffer => {
      const esc = (s: string) =>
        s.replace(/\\/g, '\\\\').replace(/\(/g, '\\(').replace(/\)/g, '\\)');
      const streamLines = [
        'BT',
        '/F1 12 Tf',
        '50 740 Td',
        ...lines.map((l, idx) =>
          idx === 0 ? `(${esc(l)}) Tj` : `0 -18 Td (${esc(l)}) Tj`
        ),
        'ET',
      ].join('\n');

      const objs = [
        '1 0 obj\n<< /Type /Catalog /Pages 2 0 R >>\nendobj\n',
        '2 0 obj\n<< /Type /Pages /Kids [3 0 R] /Count 1 >>\nendobj\n',
        '3 0 obj\n<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Contents 4 0 R /Resources << /Font << /F1 5 0 R >> >> >>\nendobj\n',
        `4 0 obj\n<< /Length ${Buffer.byteLength(streamLines, 'utf8')} >>\nstream\n${streamLines}\nendstream\nendobj\n`,
        '5 0 obj\n<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>\nendobj\n',
      ];

      let body = '%PDF-1.4\n';
      const offsets: number[] = [0];
      for (const obj of objs) {
        offsets.push(Buffer.byteLength(body, 'utf8'));
        body += obj;
      }
      const xrefOffset = Buffer.byteLength(body, 'utf8');
      body += `xref\n0 ${objs.length + 1}\n`;
      body += '0000000000 65535 f \n';
      for (let i = 1; i < offsets.length; i += 1) {
        body += `${String(offsets[i]).padStart(10, '0')} 00000 n \n`;
      }
      body += `trailer\n<< /Size ${objs.length + 1} /Root 1 0 R >>\nstartxref\n${xrefOffset}\n%%EOF\n`;
      return Buffer.from(body, 'utf8');
    };

    const boundary = '----OpenBoardDocTestBoundary';
    const buildDocMultipart = (buf: Buffer, filename: string, mime: string) =>
      Buffer.concat([
        Buffer.from(
          `--${boundary}\r\nContent-Disposition: form-data; name="file"; filename="${filename}"\r\nContent-Type: ${mime}\r\n\r\n`
        ),
        buf,
        Buffer.from(`\r\n--${boundary}--\r\n`),
      ]);

    // 1. Viewer blocked (403)
    const viewerParse = await server.app.inject({
      method: 'POST',
      url: `/api/v1/boards/${boardId}/ai/parse-document`,
      headers: { cookie: viewerCookie },
      payload: { text: '# Hello\n- World' },
    });
    expect(viewerParse.statusCode).toBe(403);

    // 2. Spoofed PDF rejected with 415
    const fakePdfRes = await server.app.inject({
      method: 'POST',
      url: `/api/v1/boards/${boardId}/ai/parse-document`,
      headers: {
        cookie: ownerCookie,
        'content-type': `multipart/form-data; boundary=${boundary}`,
      },
      payload: buildDocMultipart(
        Buffer.from('plain text masquerading as pdf'),
        'fake.pdf',
        'application/pdf'
      ),
    });
    expect(fakePdfRes.statusCode).toBe(415);

    // 3. Valid PDF extracted via unpdf!
    const validPdf = makeTestPdf([
      'OpenBoard Architecture Guide',
      '1. Real-Time Canvas Engine',
      '- Smooth 60fps Konva pan and zoom',
      '- Spatial viewport culling for 2000+ objects',
      '2. Collaborative CRDT Sync',
      '- Conflict-free editing via Yjs WebSockets',
      '- Persistent SQLite and PostgreSQL storage',
    ]);
    const pdfRes = await server.app.inject({
      method: 'POST',
      url: `/api/v1/boards/${boardId}/ai/parse-document`,
      headers: {
        cookie: ownerCookie,
        'content-type': `multipart/form-data; boundary=${boundary}`,
      },
      payload: buildDocMultipart(validPdf, 'architecture.pdf', 'application/pdf'),
    });
    expect(pdfRes.statusCode).toBe(200);
    const parsedPdf = pdfRes.json() as ParsedDocumentPreview;
    expect(parsedPdf.fileKind).toBe('pdf');
    expect(parsedPdf.pageCount).toBe(1);
    expect(parsedPdf.wordCount).toBeGreaterThanOrEqual(15);
    expect(parsedPdf.extractedText).toContain('Real-Time Canvas Engine');
    expect(parsedPdf.detectedOutline.branches.length).toBeGreaterThanOrEqual(2);

    // 4. Generate all 4 visual styles from extracted PDF text
    for (const style of [
      'radial-mindmap',
      'tree-mindmap',
      'visual-summary',
      'study-cards',
    ] as const) {
      const visRes = await server.app.inject({
        method: 'POST',
        url: `/api/v1/boards/${boardId}/ai/visualize-document`,
        headers: { cookie: ownerCookie },
        payload: {
          title: parsedPdf.detectedOutline.title,
          text: parsedPdf.extractedText,
          style,
          depth: 'standard',
          // Test graceful fallback when Gemini selected without an API key
          providerOverride: style === 'radial-mindmap' ? { mode: 'gemini' } : undefined,
        },
      });
      expect(visRes.statusCode).toBe(200);
      const vis = visRes.json() as DocumentVisualizeResponse;
      expect(vis.style).toBe(style);
      expect(vis.objects.length).toBeGreaterThanOrEqual(4);
      if (style === 'radial-mindmap') {
        expect(vis.fallbackNotice).toContain('gemini');
      }
      if (style === 'visual-summary') {
        expect(vis.objects.some((o) => o.type === 'frame')).toBe(true);
        expect(vis.objects.some((o) => o.type === 'doc')).toBe(true);
      }
      if (style === 'study-cards') {
        expect(vis.objects.some((o) => o.type === 'frame')).toBe(true);
        expect(vis.objects.some((o) => o.type === 'sticky')).toBe(true);
      }
    }
  });
});
