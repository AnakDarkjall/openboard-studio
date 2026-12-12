import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import type { BoardObject } from '@openboard/shared';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { buildServer } from '../app';
import {
  DEMO_USER_EMAIL,
  DEMO_USER_PASSWORD,
} from '../repositories/sqliteRepository';

describe('OpenBoard Studio Fastify Persistence API (Authenticated)', () => {
  let tmpUploadDir: string;
  let server: Awaited<ReturnType<typeof buildServer>>;
  let ownerCookie = '';

  beforeAll(async () => {
    tmpUploadDir = await fs.mkdtemp(path.join(os.tmpdir(), 'openboard-test-'));
    server = await buildServer({
      config: {
        databaseUrl: undefined,
        sqlitePath: ':memory:',
        storageDriver: 'local',
        localStorageDir: tmpUploadDir,
      },
      logger: false,
    });

    const loginRes = await server.app.inject({
      method: 'POST',
      url: '/api/v1/auth/login',
      payload: { email: DEMO_USER_EMAIL, password: DEMO_USER_PASSWORD },
    });
    expect(loginRes.statusCode).toBe(200);
    const setCookie = loginRes.headers['set-cookie'];
    const rawCookie = Array.isArray(setCookie) ? setCookie[0] : setCookie;
    ownerCookie = (rawCookie ?? '').split(';')[0] ?? '';
  });

  afterAll(async () => {
    await server.app.close();
    await fs.rm(tmpUploadDir, { recursive: true, force: true });
  });

  it('reports health with active database, storage, and realtime engines', async () => {
    const res = await server.app.inject({ method: 'GET', url: '/api/v1/health' });
    expect(res.statusCode).toBe(200);
    const body = res.json();
    expect(body.status).toBe('ok');
    expect(body.database).toBe('sqlite');
    expect(body.storage).toBe('local');
    expect(body.realtime).toBe('yjs-websocket');
  });

  it('seeds initial workspaces, folders, and boards and supports workspace/folder CRUD', async () => {
    const wsRes = await server.app.inject({
      method: 'GET',
      url: '/api/v1/workspaces',
      headers: { cookie: ownerCookie },
    });
    expect(wsRes.statusCode).toBe(200);
    const workspaces = wsRes.json().workspaces;
    expect(workspaces.length).toBeGreaterThanOrEqual(2);

    const createWs = await server.app.inject({
      method: 'POST',
      url: '/api/v1/workspaces',
      headers: { cookie: ownerCookie },
      payload: { name: 'QA Workspace' },
    });
    expect(createWs.statusCode).toBe(201);
    const wsId = createWs.json().workspace.id as string;

    const createFolder = await server.app.inject({
      method: 'POST',
      url: `/api/v1/workspaces/${wsId}/folders`,
      headers: { cookie: ownerCookie },
      payload: { name: 'Sprint Docs', color: '#10b981' },
    });
    expect(createFolder.statusCode).toBe(201);
    const folderId = createFolder.json().folder.id as string;

    const delFolder = await server.app.inject({
      method: 'DELETE',
      url: `/api/v1/folders/${folderId}`,
      headers: { cookie: ownerCookie },
    });
    expect(delFolder.statusCode).toBe(200);
    expect(delFolder.json().deleted).toBe(true);
  });

  it('creates, updates, autosaves, duplicates, exports JSON, imports JSON, and deletes a board', async () => {
    const wsRes = await server.app.inject({
      method: 'GET',
      url: '/api/v1/workspaces',
      headers: { cookie: ownerCookie },
    });
    const workspaceId = wsRes.json().workspaces[0].id as string;

    const createRes = await server.app.inject({
      method: 'POST',
      url: '/api/v1/boards',
      headers: { cookie: ownerCookie },
      payload: {
        workspaceId,
        title: 'Persistence Spec Board',
        templateId: 'blank',
      },
    });
    expect(createRes.statusCode).toBe(201);
    const boardId = createRes.json().board.id as string;

    const now = new Date().toISOString();
    const objects: Record<string, BoardObject> = {
      's-1': {
        id: 's-1',
        type: 'sticky',
        x: 40,
        y: 80,
        width: 200,
        height: 180,
        rotation: 0,
        opacity: 1,
        zIndex: 1,
        locked: false,
        groupId: null,
        frameId: null,
        text: 'Persisted sticky note',
        fill: '#fef08a',
        textColor: '#422006',
        fontSize: 15,
        textAlign: 'left',
        createdAt: now,
        updatedAt: now,
      },
      'c-1': {
        id: 'c-1',
        type: 'connector',
        connectorKind: 'curved',
        x: 0,
        y: 0,
        width: 0,
        height: 0,
        rotation: 0,
        opacity: 1,
        zIndex: 2,
        locked: false,
        groupId: null,
        frameId: null,
        start: { objectId: 's-1', anchor: 'right', x: 240, y: 170 },
        end: { objectId: null, anchor: 'auto', x: 480, y: 170 },
        stroke: '#4f46e5',
        strokeWidth: 2,
        startArrow: 'none',
        endArrow: 'filled-arrow',
        label: 'Flow',
        createdAt: now,
        updatedAt: now,
      },
    };

    const saveRes = await server.app.inject({
      method: 'PUT',
      url: `/api/v1/boards/${boardId}/document`,
      headers: { cookie: ownerCookie },
      payload: { objects },
    });
    expect(saveRes.statusCode).toBe(200);
    expect(saveRes.json().objectCount).toBe(2);

    const getRes = await server.app.inject({
      method: 'GET',
      url: `/api/v1/boards/${boardId}`,
      headers: { cookie: ownerCookie },
    });
    expect(getRes.statusCode).toBe(200);
    expect(getRes.json().document.objects['s-1'].text).toBe('Persisted sticky note');

    const dupRes = await server.app.inject({
      method: 'POST',
      url: `/api/v1/boards/${boardId}/duplicate`,
      headers: { cookie: ownerCookie },
    });
    expect(dupRes.statusCode).toBe(201);
    const copyId = dupRes.json().board.id as string;
    expect(dupRes.json().board.title).toBe('Persistence Spec Board (Copy)');

    const exportRes = await server.app.inject({
      method: 'GET',
      url: `/api/v1/boards/${boardId}/export/json`,
      headers: { cookie: ownerCookie },
    });
    expect(exportRes.statusCode).toBe(200);
    const exported = exportRes.json();
    expect(exported.format).toBe('openboard-studio');

    const importRes = await server.app.inject({
      method: 'POST',
      url: `/api/v1/boards/${copyId}/import/json`,
      headers: { cookie: ownerCookie },
      payload: { mode: 'replace', objects: exported.objects },
    });
    expect(importRes.statusCode).toBe(200);
    expect(importRes.json().importedCount).toBe(2);

    const delRes = await server.app.inject({
      method: 'DELETE',
      url: `/api/v1/boards/${copyId}`,
      headers: { cookie: ownerCookie },
    });
    expect(delRes.statusCode).toBe(200);
  });

  it('uploads and retrieves binary image assets and rejects disallowed MIME types', async () => {
    const boardsRes = await server.app.inject({
      method: 'GET',
      url: '/api/v1/boards',
      headers: { cookie: ownerCookie },
    });
    const boardId = boardsRes.json().boards[0].id as string;

    const pngBytes = Buffer.from(
      'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==',
      'base64'
    );
    const boundary = '----OpenBoardTestBoundary';
    const multipartBody = Buffer.concat([
      Buffer.from(
        `--${boundary}\r\nContent-Disposition: form-data; name="file"; filename="pixel.png"\r\nContent-Type: image/png\r\n\r\n`
      ),
      pngBytes,
      Buffer.from(`\r\n--${boundary}--\r\n`),
    ]);

    const uploadRes = await server.app.inject({
      method: 'POST',
      url: `/api/v1/boards/${boardId}/assets`,
      headers: {
        cookie: ownerCookie,
        'content-type': `multipart/form-data; boundary=${boundary}`,
      },
      payload: multipartBody,
    });
    expect(uploadRes.statusCode).toBe(201);
    const asset = uploadRes.json().asset;

    const fetchAsset = await server.app.inject({
      method: 'GET',
      url: asset.url,
      headers: { cookie: ownerCookie },
    });
    expect(fetchAsset.statusCode).toBe(200);
    expect(fetchAsset.headers['content-type']).toBe('image/png');
    expect(fetchAsset.rawPayload.equals(pngBytes)).toBe(true);

    const badMultipart = Buffer.from(
      `--${boundary}\r\nContent-Disposition: form-data; name="file"; filename="evil.txt"\r\nContent-Type: text/plain\r\n\r\nhello\r\n--${boundary}--\r\n`
    );
    const badRes = await server.app.inject({
      method: 'POST',
      url: `/api/v1/boards/${boardId}/assets`,
      headers: {
        cookie: ownerCookie,
        'content-type': `multipart/form-data; boundary=${boundary}`,
      },
      payload: badMultipart,
    });
    expect(badRes.statusCode).toBe(415);
  });
});
