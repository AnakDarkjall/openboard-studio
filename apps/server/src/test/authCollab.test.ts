import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import type { BoardObject } from '@openboard/shared';
import * as decoding from 'lib0/decoding';
import * as encoding from 'lib0/encoding';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import WebSocket from 'ws';
import * as syncProtocol from 'y-protocols/sync';
import * as Y from 'yjs';
import { buildServer } from '../app';

function extractCookie(setCookieHeader: string | string[] | undefined): string {
  const first = Array.isArray(setCookieHeader) ? setCookieHeader[0] : setCookieHeader;
  return (first ?? '').split(';')[0] ?? '';
}

function connectYjsWsClient(
  url: string,
  cookie?: string
): Promise<{ ws: WebSocket; doc: Y.Doc }> {
  return new Promise((resolve, reject) => {
    const doc = new Y.Doc();
    const ws = new WebSocket(url, {
      headers: cookie ? { cookie } : undefined,
    });

    let synced = false;

    ws.on('message', (raw: Buffer) => {
      const decoder = decoding.createDecoder(new Uint8Array(raw));
      const msgType = decoding.readVarUint(decoder);
      if (msgType === 0) {
        const encoder = encoding.createEncoder();
        encoding.writeVarUint(encoder, 0);
        syncProtocol.readSyncMessage(decoder, encoder, doc, 'remote');
        if (encoding.length(encoder) > 1) {
          ws.send(encoding.toUint8Array(encoder));
        }
        if (!synced) {
          synced = true;
          // Send our SyncStep1 to receive full server state
          const step1 = encoding.createEncoder();
          encoding.writeVarUint(step1, 0);
          syncProtocol.writeSyncStep1(step1, doc);
          ws.send(encoding.toUint8Array(step1));
          setTimeout(() => resolve({ ws, doc }), 60);
        }
      }
    });

    doc.on('update', (update: Uint8Array, origin: unknown) => {
      if (origin === 'remote') return;
      if (ws.readyState !== WebSocket.OPEN) return;
      const encoder = encoding.createEncoder();
      encoding.writeVarUint(encoder, 0);
      syncProtocol.writeUpdate(encoder, update);
      ws.send(encoding.toUint8Array(encoder));
    });

    ws.on('error', reject);
  });
}

describe('Phase 4 — Auth, RBAC, Share Links & Yjs Real-Time Collaboration', () => {
  let tmpDir: string;
  let sqlitePath: string;
  let server: Awaited<ReturnType<typeof buildServer>>;
  let baseWsUrl: string;

  beforeAll(async () => {
    tmpDir = await fs.mkdtemp(path.join(os.tmpdir(), 'openboard-p4-'));
    sqlitePath = path.join(tmpDir, 'collab.sqlite');
    server = await buildServer({
      config: {
        databaseUrl: undefined,
        sqlitePath,
        storageDriver: 'local',
        localStorageDir: path.join(tmpDir, 'uploads'),
      },
      logger: false,
    });
    const addr = await server.app.listen({ port: 0, host: '127.0.0.1' });
    baseWsUrl = addr.replace(/^http/, 'ws');
  });

  afterAll(async () => {
    await server.app.close();
    await fs.rm(tmpDir, { recursive: true, force: true });
  });

  it('handles registration, profile update, logout revocation, and password reset flow', async () => {
    const reg = await server.app.inject({
      method: 'POST',
      url: '/api/v1/auth/register',
      payload: {
        email: 'maya@example.com',
        password: 'Password123!',
        displayName: 'Maya Lin',
      },
    });
    expect(reg.statusCode).toBe(201);
    const cookie = extractCookie(reg.headers['set-cookie']);
    expect(cookie).toContain('obs_session=');

    const meRes = await server.app.inject({
      method: 'GET',
      url: '/api/v1/auth/me',
      headers: { cookie },
    });
    expect(meRes.json().user.email).toBe('maya@example.com');

    // Update profile
    const patchRes = await server.app.inject({
      method: 'PATCH',
      url: '/api/v1/auth/profile',
      headers: { cookie },
      payload: { displayName: 'Maya K. Lin', accentColor: '#10b981' },
    });
    expect(patchRes.statusCode).toBe(200);
    expect(patchRes.json().user.displayName).toBe('Maya K. Lin');

    // Request password reset & confirm
    const resetReq = await server.app.inject({
      method: 'POST',
      url: '/api/v1/auth/password-reset/request',
      payload: { email: 'maya@example.com' },
    });
    expect(resetReq.statusCode).toBe(200);
    const resetToken = resetReq.json().devResetToken as string;
    expect(resetToken.length).toBeGreaterThan(10);

    const resetConfirm = await server.app.inject({
      method: 'POST',
      url: '/api/v1/auth/password-reset/confirm',
      payload: { token: resetToken, newPassword: 'NewPassword456!' },
    });
    expect(resetConfirm.statusCode).toBe(200);

    // Old session must be revoked after password reset
    const staleMe = await server.app.inject({
      method: 'GET',
      url: '/api/v1/auth/me',
      headers: { cookie },
    });
    expect(staleMe.json().user).toBeNull();

    // Login with new password succeeds
    const loginNew = await server.app.inject({
      method: 'POST',
      url: '/api/v1/auth/login',
      payload: { email: 'maya@example.com', password: 'NewPassword456!' },
    });
    expect(loginNew.statusCode).toBe(200);
    const newCookie = extractCookie(loginNew.headers['set-cookie']);

    // Logout revokes session
    await server.app.inject({
      method: 'POST',
      url: '/api/v1/auth/logout',
      headers: { cookie: newCookie },
    });
    const afterLogout = await server.app.inject({
      method: 'GET',
      url: '/api/v1/auth/me',
      headers: { cookie: newCookie },
    });
    expect(afterLogout.json().user).toBeNull();
  });

  it('enforces backend RBAC (Owner/Admin/Editor/Commenter/Viewer) and guest share links', async () => {
    const ownerReg = await server.app.inject({
      method: 'POST',
      url: '/api/v1/auth/register',
      payload: {
        email: 'owner@studio.test',
        password: 'Password123!',
        displayName: 'Olivia Owner',
      },
    });
    const ownerCookie = extractCookie(ownerReg.headers['set-cookie']);

    const peerReg = await server.app.inject({
      method: 'POST',
      url: '/api/v1/auth/register',
      payload: {
        email: 'peer@studio.test',
        password: 'Password123!',
        displayName: 'Sam Peer',
      },
    });
    const peerCookie = extractCookie(peerReg.headers['set-cookie']);
    const peerUserId = peerReg.json().user.id as string;

    const ownerWs = await server.app.inject({
      method: 'GET',
      url: '/api/v1/workspaces',
      headers: { cookie: ownerCookie },
    });
    const wsId = ownerWs.json().workspaces[0].id as string;

    const created = await server.app.inject({
      method: 'POST',
      url: '/api/v1/boards',
      headers: { cookie: ownerCookie },
      payload: { workspaceId: wsId, title: 'Private RBAC Board', templateId: 'blank' },
    });
    const boardId = created.json().board.id as string;

    // 1. Unauthenticated guest rejected (401)
    const anonRes = await server.app.inject({
      method: 'GET',
      url: `/api/v1/boards/${boardId}`,
    });
    expect(anonRes.statusCode).toBe(401);

    // 2. Uninvited signed-in user rejected (403)
    const uninvitedRes = await server.app.inject({
      method: 'GET',
      url: `/api/v1/boards/${boardId}`,
      headers: { cookie: peerCookie },
    });
    expect(uninvitedRes.statusCode).toBe(403);

    // 3. Invite peer as VIEWER -> can read, CANNOT mutate or manage sharing
    const inviteRes = await server.app.inject({
      method: 'POST',
      url: `/api/v1/boards/${boardId}/members`,
      headers: { cookie: ownerCookie },
      payload: { email: 'peer@studio.test', role: 'VIEWER' },
    });
    expect(inviteRes.statusCode).toBe(201);

    const viewerRead = await server.app.inject({
      method: 'GET',
      url: `/api/v1/boards/${boardId}`,
      headers: { cookie: peerCookie },
    });
    expect(viewerRead.statusCode).toBe(200);
    expect(viewerRead.json().access.role).toBe('VIEWER');

    const viewerWrite = await server.app.inject({
      method: 'PUT',
      url: `/api/v1/boards/${boardId}/document`,
      headers: { cookie: peerCookie },
      payload: { objects: {} },
    });
    expect(viewerWrite.statusCode).toBe(403);

    // 4. Upgrade peer to COMMENTER -> still blocked from mutating board objects
    await server.app.inject({
      method: 'PATCH',
      url: `/api/v1/boards/${boardId}/members/${peerUserId}`,
      headers: { cookie: ownerCookie },
      payload: { role: 'COMMENTER' },
    });
    const commenterWrite = await server.app.inject({
      method: 'PUT',
      url: `/api/v1/boards/${boardId}/document`,
      headers: { cookie: peerCookie },
      payload: { objects: {} },
    });
    expect(commenterWrite.statusCode).toBe(403);

    // 5. Upgrade peer to EDITOR -> can mutate board, CANNOT view sharing or delete board
    await server.app.inject({
      method: 'PATCH',
      url: `/api/v1/boards/${boardId}/members/${peerUserId}`,
      headers: { cookie: ownerCookie },
      payload: { role: 'EDITOR' },
    });
    const editorWrite = await server.app.inject({
      method: 'PUT',
      url: `/api/v1/boards/${boardId}/document`,
      headers: { cookie: peerCookie },
      payload: { objects: {} },
    });
    expect(editorWrite.statusCode).toBe(200);

    const editorSharing = await server.app.inject({
      method: 'GET',
      url: `/api/v1/boards/${boardId}/sharing`,
      headers: { cookie: peerCookie },
    });
    expect(editorSharing.statusCode).toBe(403);

    // 6. Upgrade peer to ADMIN -> can create share link, still CANNOT delete board (OWNER only)
    await server.app.inject({
      method: 'PATCH',
      url: `/api/v1/boards/${boardId}/members/${peerUserId}`,
      headers: { cookie: ownerCookie },
      payload: { role: 'ADMIN' },
    });

    const linkRes = await server.app.inject({
      method: 'POST',
      url: `/api/v1/boards/${boardId}/share-links`,
      headers: { cookie: peerCookie },
      payload: { role: 'VIEWER', allowGuests: true },
    });
    expect(linkRes.statusCode).toBe(201);
    const shareLink = linkRes.json().shareLink as { id: string; token: string };

    const adminDelete = await server.app.inject({
      method: 'DELETE',
      url: `/api/v1/boards/${boardId}`,
      headers: { cookie: peerCookie },
    });
    expect(adminDelete.statusCode).toBe(403);

    // 7. Unauthenticated guest accesses board via valid share token, blocked from writing
    const guestRead = await server.app.inject({
      method: 'GET',
      url: `/api/v1/boards/${boardId}?share=${shareLink.token}`,
    });
    expect(guestRead.statusCode).toBe(200);
    expect(guestRead.json().access).toEqual({ role: 'VIEWER', isGuest: true });

    const guestWrite = await server.app.inject({
      method: 'PUT',
      url: `/api/v1/boards/${boardId}/document?share=${shareLink.token}`,
      payload: { objects: {} },
    });
    expect(guestWrite.statusCode).toBe(403);

    // 8. Revoking share link immediately blocks guest
    const revokeRes = await server.app.inject({
      method: 'DELETE',
      url: `/api/v1/boards/${boardId}/share-links/${shareLink.id}`,
      headers: { cookie: ownerCookie },
    });
    expect(revokeRes.statusCode).toBe(200);

    const afterRevoke = await server.app.inject({
      method: 'GET',
      url: `/api/v1/boards/${boardId}?share=${shareLink.token}`,
    });
    expect(afterRevoke.statusCode).toBe(401);
  });

  it('syncs Yjs edits in real time, blocks viewer WS writes, and recovers after server restart', async () => {
    const ownerLogin = await server.app.inject({
      method: 'POST',
      url: '/api/v1/auth/login',
      payload: { email: 'owner@studio.test', password: 'Password123!' },
    });
    const ownerCookie = extractCookie(ownerLogin.headers['set-cookie']);

    const ownerWs = await server.app.inject({
      method: 'GET',
      url: '/api/v1/workspaces',
      headers: { cookie: ownerCookie },
    });
    const wsId = ownerWs.json().workspaces[0].id as string;

    const boardRes = await server.app.inject({
      method: 'POST',
      url: '/api/v1/boards',
      headers: { cookie: ownerCookie },
      payload: { workspaceId: wsId, title: 'Yjs Live Board', templateId: 'blank' },
    });
    const boardId = boardRes.json().board.id as string;

    // Create an EDITOR share link and a VIEWER share link
    const editorLink = (
      await server.app.inject({
        method: 'POST',
        url: `/api/v1/boards/${boardId}/share-links`,
        headers: { cookie: ownerCookie },
        payload: { role: 'EDITOR', allowGuests: true },
      })
    ).json().shareLink.token as string;

    const viewerLink = (
      await server.app.inject({
        method: 'POST',
        url: `/api/v1/boards/${boardId}/share-links`,
        headers: { cookie: ownerCookie },
        payload: { role: 'VIEWER', allowGuests: true },
      })
    ).json().shareLink.token as string;

    // 1. Unauthorized WebSocket closes with 4401
    const unauthCloseCode = await new Promise<number>((resolve) => {
      const ws = new WebSocket(`${baseWsUrl}/ws/boards/${boardId}`);
      ws.on('close', (code) => resolve(code));
    });
    expect(unauthCloseCode).toBe(4401);

    // 2. Owner + Editor + Viewer connect simultaneously
    const ownerClient = await connectYjsWsClient(
      `${baseWsUrl}/ws/boards/${boardId}`,
      ownerCookie
    );
    const editorClient = await connectYjsWsClient(
      `${baseWsUrl}/ws/boards/${boardId}?share=${editorLink}`
    );
    const viewerClient = await connectYjsWsClient(
      `${baseWsUrl}/ws/boards/${boardId}?share=${viewerLink}`
    );

    const now = new Date().toISOString();
    const liveNote: BoardObject = {
      id: 'rt-note-1',
      type: 'sticky',
      x: 120,
      y: 140,
      width: 200,
      height: 180,
      rotation: 0,
      opacity: 1,
      zIndex: 1,
      locked: false,
      groupId: null,
      frameId: null,
      text: 'Synced in real time via Yjs!',
      fill: '#bbf7d0',
      textColor: '#052e16',
      fontSize: 15,
      textAlign: 'left',
      createdAt: now,
      updatedAt: now,
    };

    // Editor adds a sticky note -> Owner AND Viewer both receive it live!
    editorClient.doc.getMap<BoardObject>('objects').set(liveNote.id, liveNote);
    await new Promise((r) => setTimeout(r, 120));

    expect(ownerClient.doc.getMap<BoardObject>('objects').get('rt-note-1')?.type).toBe('sticky');
    expect(viewerClient.doc.getMap<BoardObject>('objects').get('rt-note-1')?.type).toBe('sticky');

    // Viewer attempts a malicious raw Yjs write -> Server MUST drop it!
    viewerClient.doc.getMap<BoardObject>('objects').set('malicious-id', {
      ...liveNote,
      id: 'malicious-id',
      text: 'Tampered by viewer',
    });
    await new Promise((r) => setTimeout(r, 120));
    expect(ownerClient.doc.getMap<BoardObject>('objects').get('malicious-id')).toBeUndefined();

    ownerClient.ws.close();
    editorClient.ws.close();
    viewerClient.ws.close();
    await new Promise((r) => setTimeout(r, 120));

    // 3. Simulate full server restart against the same SQLite database file!
    await server.app.close();
    server = await buildServer({
      config: {
        databaseUrl: undefined,
        sqlitePath,
        storageDriver: 'local',
        localStorageDir: path.join(tmpDir, 'uploads'),
      },
      logger: false,
    });
    const nextAddr = await server.app.listen({ port: 0, host: '127.0.0.1' });
    baseWsUrl = nextAddr.replace(/^http/, 'ws');

    // Reconnect after restart -> Yjs edit must still be recovered!
    const recoveredClient = await connectYjsWsClient(
      `${baseWsUrl}/ws/boards/${boardId}`,
      ownerCookie
    );
    const recovered = recoveredClient.doc.getMap<BoardObject>('objects').get('rt-note-1');
    expect(recovered?.type).toBe('sticky');
    if (recovered?.type === 'sticky') {
      expect(recovered.text).toBe('Synced in real time via Yjs!');
    }
    recoveredClient.ws.close();
  });
});
