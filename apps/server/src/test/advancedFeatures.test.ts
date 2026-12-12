import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import type { BoardObject } from '@openboard/shared';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { buildServer } from '../app';

function extractCookie(setCookieHeader: string | string[] | undefined): string {
  const first = Array.isArray(setCookieHeader) ? setCookieHeader[0] : setCookieHeader;
  return (first ?? '').split(';')[0] ?? '';
}

describe('Phase 5 — Comments, Reactions, Voting, Templates & Version History API', () => {
  let tmpDir: string;
  let server: Awaited<ReturnType<typeof buildServer>>;
  let ownerCookie = '';
  let viewerCookie = '';
  let commenterCookie = '';
  let boardId = '';

  beforeAll(async () => {
    tmpDir = await fs.mkdtemp(path.join(os.tmpdir(), 'openboard-p5-'));
    server = await buildServer({
      config: {
        databaseUrl: undefined,
        sqlitePath: path.join(tmpDir, 'phase5.sqlite'),
        storageDriver: 'local',
        localStorageDir: path.join(tmpDir, 'uploads'),
      },
      logger: false,
    });

    // Sign in seeded demo owner
    const loginRes = await server.app.inject({
      method: 'POST',
      url: '/api/v1/auth/login',
      payload: { email: 'alex@openboard.local', password: 'OpenBoard123!' },
    });
    expect(loginRes.statusCode).toBe(200);
    ownerCookie = extractCookie(loginRes.headers['set-cookie']);

    // Register a Viewer and a Commenter account
    const viewerReg = await server.app.inject({
      method: 'POST',
      url: '/api/v1/auth/register',
      payload: {
        email: 'viewer@openboard.local',
        password: 'Password123!',
        displayName: 'Maya Viewer',
      },
    });
    expect(viewerReg.statusCode).toBe(201);
    viewerCookie = extractCookie(viewerReg.headers['set-cookie']);

    const commenterReg = await server.app.inject({
      method: 'POST',
      url: '/api/v1/auth/register',
      payload: {
        email: 'commenter@openboard.local',
        password: 'Password123!',
        displayName: 'Sam Commenter',
      },
    });
    expect(commenterReg.statusCode).toBe(201);
    commenterCookie = extractCookie(commenterReg.headers['set-cookie']);

    // Create a Retrospective Deck board (3 Frames + 6 stickies)
    const createRes = await server.app.inject({
      method: 'POST',
      url: '/api/v1/boards',
      headers: { cookie: ownerCookie },
      payload: {
        workspaceId: 'ws-product-studio',
        title: 'Sprint 14 Retro Deck',
        templateId: 'retrospective-deck',
      },
    });
    expect(createRes.statusCode).toBe(201);
    const createdBody = createRes.json() as {
      board: { id: string; objectCount: number };
      document: { objects: Record<string, BoardObject> };
    };
    boardId = createdBody.board.id;
    expect(createdBody.board.objectCount).toBe(9); // 3 frames + 6 stickies

    // Grant Viewer and Commenter roles on this board
    const inviteViewer = await server.app.inject({
      method: 'POST',
      url: `/api/v1/boards/${boardId}/members`,
      headers: { cookie: ownerCookie },
      payload: { email: 'viewer@openboard.local', role: 'VIEWER' },
    });
    expect(inviteViewer.statusCode).toBe(201);

    const inviteCommenter = await server.app.inject({
      method: 'POST',
      url: `/api/v1/boards/${boardId}/members`,
      headers: { cookie: ownerCookie },
      payload: { email: 'commenter@openboard.local', role: 'COMMENTER' },
    });
    expect(inviteCommenter.statusCode).toBe(201);
  });

  afterAll(async () => {
    await server.app.close();
    await fs.rm(tmpDir, { recursive: true, force: true });
  });

  it('supports threaded comments, emoji reactions, resolve/reopen, and strict RBAC', async () => {
    // VIEWER is blocked from posting comments (403)
    const viewerPost = await server.app.inject({
      method: 'POST',
      url: `/api/v1/boards/${boardId}/comments`,
      headers: { cookie: viewerCookie },
      payload: { worldX: 100, worldY: 200, body: 'Should be blocked' },
    });
    expect(viewerPost.statusCode).toBe(403);

    // COMMENTER can create a pinned comment thread (201)
    const rootRes = await server.app.inject({
      method: 'POST',
      url: `/api/v1/boards/${boardId}/comments`,
      headers: { cookie: commenterCookie },
      payload: {
        worldX: -120,
        worldY: -180,
        targetObjectId: 'tpl-retro-s1',
        body: 'Great callout on Yjs performance!',
      },
    });
    expect(rootRes.statusCode).toBe(201);
    const rootComment = (rootRes.json() as { comment: { id: string; body: string } }).comment;
    expect(rootComment.body).toBe('Great callout on Yjs performance!');

    // Owner replies and adds a reaction
    const replyRes = await server.app.inject({
      method: 'POST',
      url: `/api/v1/boards/${boardId}/comments`,
      headers: { cookie: ownerCookie },
      payload: {
        parentId: rootComment.id,
        worldX: -120,
        worldY: -180,
        body: 'Agreed, let us keep monitoring p95 latency.',
      },
    });
    expect(replyRes.statusCode).toBe(201);

    const reactAdd = await server.app.inject({
      method: 'POST',
      url: `/api/v1/boards/${boardId}/comments/${rootComment.id}/reactions`,
      headers: { cookie: ownerCookie },
      payload: { emoji: '👍' },
    });
    expect(reactAdd.statusCode).toBe(200);
    const reacted = reactAdd.json() as {
      comment: { reactions: Array<{ emoji: string; count: number; reactedByMe: boolean }> };
    };
    expect(reacted.comment.reactions).toHaveLength(1);
    expect(reacted.comment.reactions[0]).toMatchObject({
      emoji: '👍',
      count: 1,
      reactedByMe: true,
    });

    // Toggle reaction off
    const reactRemove = await server.app.inject({
      method: 'POST',
      url: `/api/v1/boards/${boardId}/comments/${rootComment.id}/reactions`,
      headers: { cookie: ownerCookie },
      payload: { emoji: '👍' },
    });
    expect(reactRemove.statusCode).toBe(200);
    expect((reactRemove.json() as { comment: { reactions: unknown[] } }).comment.reactions).toHaveLength(0);

    // Resolve the thread
    const resolveRes = await server.app.inject({
      method: 'PATCH',
      url: `/api/v1/boards/${boardId}/comments/${rootComment.id}`,
      headers: { cookie: ownerCookie },
      payload: { resolved: true },
    });
    expect(resolveRes.statusCode).toBe(200);
    expect((resolveRes.json() as { comment: { resolvedAt: string | null } }).comment.resolvedAt).toBeTruthy();

    // VIEWER can read comments (200)
    const listRes = await server.app.inject({
      method: 'GET',
      url: `/api/v1/boards/${boardId}/comments`,
      headers: { cookie: viewerCookie },
    });
    expect(listRes.statusCode).toBe(200);
    expect((listRes.json() as { comments: unknown[] }).comments).toHaveLength(2);

    // Deleting root comment cascades to replies
    const delRes = await server.app.inject({
      method: 'DELETE',
      url: `/api/v1/boards/${boardId}/comments/${rootComment.id}`,
      headers: { cookie: ownerCookie },
    });
    expect(delRes.statusCode).toBe(200);

    const afterDel = await server.app.inject({
      method: 'GET',
      url: `/api/v1/boards/${boardId}/comments`,
      headers: { cookie: ownerCookie },
    });
    expect((afterDel.json() as { comments: unknown[] }).comments).toHaveLength(0);
  });

  it('enforces dot-voting session limits, RBAC, and closing tallies', async () => {
    // COMMENTER cannot start a voting session (requires EDITOR+)
    const forbiddenStart = await server.app.inject({
      method: 'POST',
      url: `/api/v1/boards/${boardId}/voting`,
      headers: { cookie: commenterCookie },
      payload: { title: 'Unauthorized Vote', votesPerUser: 2 },
    });
    expect(forbiddenStart.statusCode).toBe(403);

    // OWNER starts a 2-votes-per-user session
    const startRes = await server.app.inject({
      method: 'POST',
      url: `/api/v1/boards/${boardId}/voting`,
      headers: { cookie: ownerCookie },
      payload: { title: 'Top Q4 Priorities', votesPerUser: 2, isAnonymous: false },
    });
    expect(startRes.statusCode).toBe(201);
    const sessionId = (startRes.json() as { session: { id: string } }).session.id;

    // COMMENTER casts 2 votes
    const v1 = await server.app.inject({
      method: 'POST',
      url: `/api/v1/boards/${boardId}/voting/${sessionId}/vote`,
      headers: { cookie: commenterCookie },
      payload: { targetObjectId: 'tpl-retro-s1', action: 'add' },
    });
    expect(v1.statusCode).toBe(200);

    const v2 = await server.app.inject({
      method: 'POST',
      url: `/api/v1/boards/${boardId}/voting/${sessionId}/vote`,
      headers: { cookie: commenterCookie },
      payload: { targetObjectId: 'tpl-retro-s1', action: 'add' },
    });
    expect(v2.statusCode).toBe(200);
    expect(
      (v2.json() as { session: { tallies: Record<string, number>; myTotalVotes: number } })
        .session
    ).toMatchObject({
      tallies: { 'tpl-retro-s1': 2 },
      myTotalVotes: 2,
    });

    // 3rd vote by same user hits 409 VOTE_LIMIT_REACHED
    const v3 = await server.app.inject({
      method: 'POST',
      url: `/api/v1/boards/${boardId}/voting/${sessionId}/vote`,
      headers: { cookie: commenterCookie },
      payload: { targetObjectId: 'tpl-retro-s2', action: 'add' },
    });
    expect(v3.statusCode).toBe(409);
    expect((v3.json() as { error: { code: string } }).error.code).toBe('VOTE_LIMIT_REACHED');

    // Close voting session
    const closeRes = await server.app.inject({
      method: 'POST',
      url: `/api/v1/boards/${boardId}/voting/${sessionId}/close`,
      headers: { cookie: ownerCookie },
    });
    expect(closeRes.statusCode).toBe(200);
    expect((closeRes.json() as { session: { status: string } }).session.status).toBe('closed');

    // Voting after close returns 409 SESSION_CLOSED
    const afterClose = await server.app.inject({
      method: 'POST',
      url: `/api/v1/boards/${boardId}/voting/${sessionId}/vote`,
      headers: { cookie: ownerCookie },
      payload: { targetObjectId: 'tpl-retro-s2', action: 'add' },
    });
    expect(afterClose.statusCode).toBe(409);
    expect((afterClose.json() as { error: { code: string } }).error.code).toBe('SESSION_CLOSED');
  });

  it('creates named version checkpoints and restores previous state with auto safety backup', async () => {
    // Snapshot v1 with original 9 objects
    const snap1Res = await server.app.inject({
      method: 'POST',
      url: `/api/v1/boards/${boardId}/versions`,
      headers: { cookie: ownerCookie },
      payload: { label: 'Initial Retro Baseline' },
    });
    expect(snap1Res.statusCode).toBe(201);
    const snap1 = (
      snap1Res.json() as { version: { id: string; version: number; objectCount: number } }
    ).version;
    expect(snap1.version).toBe(1);
    expect(snap1.objectCount).toBe(9);

    // Replace document with only 1 object
    const saveRes = await server.app.inject({
      method: 'PUT',
      url: `/api/v1/boards/${boardId}/document`,
      headers: { cookie: ownerCookie },
      payload: {
        objects: {
          'only-one': {
            id: 'only-one',
            type: 'sticky',
            x: 10,
            y: 20,
            width: 200,
            height: 180,
            rotation: 0,
            opacity: 1,
            zIndex: 1,
            locked: false,
            groupId: null,
            frameId: null,
            text: 'Temporary wiped state',
            fill: '#fef08a',
            textColor: '#422006',
            fontSize: 15,
            textAlign: 'left',
            createdAt: new Date().toISOString(),
            updatedAt: new Date().toISOString(),
          },
        },
      },
    });
    expect(saveRes.statusCode).toBe(200);

    // COMMENTER cannot restore (403)
    const forbiddenRestore = await server.app.inject({
      method: 'POST',
      url: `/api/v1/boards/${boardId}/versions/${snap1.id}/restore`,
      headers: { cookie: commenterCookie },
    });
    expect(forbiddenRestore.statusCode).toBe(403);

    // OWNER restores v1 -> auto-creates v2 safety backup and brings back all 9 objects!
    const restoreRes = await server.app.inject({
      method: 'POST',
      url: `/api/v1/boards/${boardId}/versions/${snap1.id}/restore`,
      headers: { cookie: ownerCookie },
    });
    expect(restoreRes.statusCode).toBe(200);
    const restored = restoreRes.json() as {
      restoredVersion: { version: number };
      safetySnapshot: { version: number; objectCount: number } | null;
      objects: Record<string, BoardObject>;
      versions: Array<{ version: number }>;
    };
    expect(restored.restoredVersion.version).toBe(1);
    expect(restored.safetySnapshot?.version).toBe(2);
    expect(restored.safetySnapshot?.objectCount).toBe(1);
    expect(Object.keys(restored.objects)).toHaveLength(9);
    expect(restored.versions).toHaveLength(2);

    // Confirm persisted GET /boards/:id reflects restored 9 objects
    const getRes = await server.app.inject({
      method: 'GET',
      url: `/api/v1/boards/${boardId}`,
      headers: { cookie: ownerCookie },
    });
    expect(getRes.statusCode).toBe(200);
    const loaded = getRes.json() as {
      board: { objectCount: number };
      document: { objects: Record<string, BoardObject> };
    };
    expect(loaded.board.objectCount).toBe(9);
    expect(loaded.document.objects['tpl-retro-f1']).toBeDefined();
  });
});
