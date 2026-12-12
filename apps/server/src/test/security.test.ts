import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { buildServer } from '../app';
import { LocalFileAssetStorage } from '../storage/localStorage';

function extractCookie(setCookieHeader: string | string[] | undefined): string {
  const first = Array.isArray(setCookieHeader) ? setCookieHeader[0] : setCookieHeader;
  return (first ?? '').split(';')[0] ?? '';
}

function buildMultipartPayload(
  fieldName: string,
  fileName: string,
  mimeType: string,
  content: Buffer
): { body: Buffer; contentType: string } {
  const boundary = '----OpenBoardSecurityBoundary7MA4YWxkTrZu0gW';
  const head = Buffer.from(
    `--${boundary}\r\nContent-Disposition: form-data; name="${fieldName}"; filename="${fileName}"\r\nContent-Type: ${mimeType}\r\n\r\n`
  );
  const tail = Buffer.from(`\r\n--${boundary}--\r\n`);
  return {
    body: Buffer.concat([head, content, tail]),
    contentType: `multipart/form-data; boundary=${boundary}`,
  };
}

describe('Phase 6 — Security Hardening, Upload Sanitization & RBAC Audit', () => {
  let tmpDir: string;
  let server: Awaited<ReturnType<typeof buildServer>>;
  let ownerCookie = '';
  let outsiderCookie = '';
  let privateBoardId = '';

  beforeAll(async () => {
    tmpDir = await fs.mkdtemp(path.join(os.tmpdir(), 'openboard-p6-sec-'));
    server = await buildServer({
      config: {
        databaseUrl: undefined,
        sqlitePath: path.join(tmpDir, 'security.sqlite'),
        storageDriver: 'local',
        localStorageDir: path.join(tmpDir, 'uploads'),
      },
      authRateLimit: { maxRequests: 4, windowMs: 60_000 },
      logger: false,
    });

    const ownerLogin = await server.app.inject({
      method: 'POST',
      url: '/api/v1/auth/login',
      payload: { email: 'alex@openboard.local', password: 'OpenBoard123!' },
    });
    expect(ownerLogin.statusCode).toBe(200);
    ownerCookie = extractCookie(ownerLogin.headers['set-cookie']);

    const outsiderReg = await server.app.inject({
      method: 'POST',
      url: '/api/v1/auth/register',
      payload: {
        email: 'outsider@openboard.local',
        password: 'Password123!',
        displayName: 'Outsider User',
      },
    });
    expect(outsiderReg.statusCode).toBe(201);
    outsiderCookie = extractCookie(outsiderReg.headers['set-cookie']);

    const boardRes = await server.app.inject({
      method: 'POST',
      url: '/api/v1/boards',
      headers: { cookie: ownerCookie },
      payload: { workspaceId: 'ws-product-studio', title: 'Confidential Architecture' },
    });
    expect(boardRes.statusCode).toBe(201);
    privateBoardId = (boardRes.json() as { board: { id: string } }).board.id;
  });

  afterAll(async () => {
    await server.app.close();
    await fs.rm(tmpDir, { recursive: true, force: true });
  });

  it('sets defensive HTTP security headers on every response', async () => {
    const res = await server.app.inject({ method: 'GET', url: '/api/v1/health' });
    expect(res.statusCode).toBe(200);
    expect(res.headers['x-content-type-options']).toBe('nosniff');
    expect(res.headers['x-frame-options']).toBe('DENY');
    expect(res.headers['referrer-policy']).toBe('strict-origin-when-cross-origin');
    expect(res.headers['cross-origin-opener-policy']).toBe('same-origin');
  });

  it('blocks spoofed binary image uploads and sanitizes SVG XSS vectors', async () => {
    // 1. Spoofed PNG containing HTML/script bytes is rejected 415
    const spoofed = buildMultipartPayload(
      'file',
      'evil.png',
      'image/png',
      Buffer.from('<html><script>alert(1)</script></html>')
    );
    const spoofRes = await server.app.inject({
      method: 'POST',
      url: `/api/v1/boards/${privateBoardId}/assets`,
      headers: { cookie: ownerCookie, 'content-type': spoofed.contentType },
      payload: spoofed.body,
    });
    expect(spoofRes.statusCode).toBe(415);
    expect((spoofRes.json() as { error: { code: string } }).error.code).toBe(
      'INVALID_IMAGE_SIGNATURE'
    );

    // 2. SVG with <script> and onload handler is sanitized before storage and served with sandbox CSP
    const dirtySvg = buildMultipartPayload(
      'file',
      'diagram.svg',
      'image/svg+xml',
      Buffer.from(
        '<svg xmlns="http://www.w3.org/2000/svg" onload="alert(1)"><script>alert(2)</script><rect width="20" height="20" onclick="evil()"/></svg>'
      )
    );
    const svgRes = await server.app.inject({
      method: 'POST',
      url: `/api/v1/boards/${privateBoardId}/assets`,
      headers: { cookie: ownerCookie, 'content-type': dirtySvg.contentType },
      payload: dirtySvg.body,
    });
    expect(svgRes.statusCode).toBe(201);
    const assetId = (svgRes.json() as { asset: { id: string } }).asset.id;

    // Outsider cannot read private board asset (403)
    const outsiderGet = await server.app.inject({
      method: 'GET',
      url: `/api/v1/assets/${assetId}`,
      headers: { cookie: outsiderCookie },
    });
    expect(outsiderGet.statusCode).toBe(403);

    // Owner retrieves sanitized SVG with sandbox CSP
    const ownerGet = await server.app.inject({
      method: 'GET',
      url: `/api/v1/assets/${assetId}`,
      headers: { cookie: ownerCookie },
    });
    expect(ownerGet.statusCode).toBe(200);
    expect(ownerGet.headers['content-security-policy']).toContain('sandbox');
    expect(ownerGet.body).not.toContain('<script');
    expect(ownerGet.body).not.toContain('onload');
    expect(ownerGet.body).not.toContain('onclick');
    expect(ownerGet.body).toContain('<rect');
  });

  it('prevents directory traversal in LocalFileAssetStorage', async () => {
    const storage = new LocalFileAssetStorage(path.join(tmpDir, 'isolated-uploads'));
    await expect(
      storage.putObject('../../etc/passwd', Buffer.from('x'))
    ).rejects.toThrow('Invalid asset storage key');
    await expect(
      storage.putObject('../isolated-uploads-evil/x.png', Buffer.from('x'))
    ).rejects.toThrow('Invalid asset storage key');
  });

  it('isolates private boards, comments, voting, and versions from unauthorized users', async () => {
    const checks = [
      { method: 'GET' as const, url: `/api/v1/boards/${privateBoardId}` },
      { method: 'PUT' as const, url: `/api/v1/boards/${privateBoardId}/document`, payload: { objects: {} } },
      { method: 'DELETE' as const, url: `/api/v1/boards/${privateBoardId}` },
      { method: 'GET' as const, url: `/api/v1/boards/${privateBoardId}/comments` },
      { method: 'POST' as const, url: `/api/v1/boards/${privateBoardId}/voting`, payload: { title: 'x' } },
      { method: 'GET' as const, url: `/api/v1/boards/${privateBoardId}/versions` },
    ];

    for (const req of checks) {
      const res = await server.app.inject({
        ...req,
        headers: { cookie: outsiderCookie },
      });
      expect(res.statusCode).toBe(403);
    }
  });

  it('rate-limits repeated brute-force login attempts with 429 RATE_LIMITED', async () => {
    // 1 login already occurred in beforeAll; 3 more reach maxRequests=4, 5th returns 429
    for (let i = 0; i < 3; i += 1) {
      const fail = await server.app.inject({
        method: 'POST',
        url: '/api/v1/auth/login',
        payload: { email: 'alex@openboard.local', password: 'wrong-password' },
      });
      expect(fail.statusCode).toBe(401);
    }

    const blocked = await server.app.inject({
      method: 'POST',
      url: '/api/v1/auth/login',
      payload: { email: 'alex@openboard.local', password: 'wrong-password' },
    });
    expect(blocked.statusCode).toBe(429);
    expect(blocked.headers['retry-after']).toBeDefined();
    expect((blocked.json() as { error: { code: string } }).error.code).toBe(
      'RATE_LIMITED'
    );
  });

  it('validates video uploads (magic bytes) and serves HTTP 206 Range requests for video seeking', async () => {
    // 1. Spoofed MP4 must be rejected with 415 INVALID_VIDEO_SIGNATURE
    const fakeMp4 = buildMultipartPayload(
      'file',
      'fake.mp4',
      'video/mp4',
      Buffer.from('not-really-an-mp4-video-file')
    );
    const badRes = await server.app.inject({
      method: 'POST',
      url: `/api/v1/boards/${privateBoardId}/assets`,
      headers: { cookie: ownerCookie, 'content-type': fakeMp4.contentType },
      payload: fakeMp4.body,
    });
    expect(badRes.statusCode).toBe(415);
    expect((badRes.json() as { error: { code: string } }).error.code).toBe(
      'INVALID_VIDEO_SIGNATURE'
    );

    // 2. Valid MP4 header (`....ftypisom...`) uploads cleanly and supports HTTP Range seeking
    const validMp4Bytes = Buffer.concat([
      Buffer.from([0x00, 0x00, 0x00, 0x18]),
      Buffer.from('ftypisom'),
      Buffer.from([0x00, 0x00, 0x02, 0x00]),
      Buffer.from('isomiso2mp41'),
      Buffer.alloc(64, 0x2a),
    ]);
    const goodMp4 = buildMultipartPayload(
      'file',
      'ref-clip.mp4',
      'video/mp4',
      validMp4Bytes
    );
    const uploadRes = await server.app.inject({
      method: 'POST',
      url: `/api/v1/boards/${privateBoardId}/assets`,
      headers: { cookie: ownerCookie, 'content-type': goodMp4.contentType },
      payload: goodMp4.body,
    });
    expect(uploadRes.statusCode).toBe(201);
    const assetUrl = (uploadRes.json() as { asset: { url: string } }).asset.url;

    // 3. Full GET advertises Accept-Ranges: bytes
    const fullGet = await server.app.inject({
      method: 'GET',
      url: assetUrl,
      headers: { cookie: ownerCookie },
    });
    expect(fullGet.statusCode).toBe(200);
    expect(fullGet.headers['accept-ranges']).toBe('bytes');
    expect(fullGet.rawPayload.length).toBe(validMp4Bytes.length);

    // 4. Partial Range GET returns 206 Partial Content with exact byte slice
    const rangeGet = await server.app.inject({
      method: 'GET',
      url: assetUrl,
      headers: { cookie: ownerCookie, range: 'bytes=4-15' },
    });
    expect(rangeGet.statusCode).toBe(206);
    expect(rangeGet.headers['content-range']).toBe(
      `bytes 4-15/${validMp4Bytes.length}`
    );
    expect(rangeGet.rawPayload.toString('ascii')).toBe('ftypisom\x00\x00\x02\x00');
  });
});
