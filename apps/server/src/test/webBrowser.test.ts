import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { buildServer } from '../app';
import {
  detectChromiumLaunchTarget,
  resolveLiveBrowserNavigationInput,
} from '../realtime/liveBrowserManager';
import {
  isPublicIpAddress,
  resolveSmartEmbedUrl,
  validatePublicHttpUrl,
} from '../routes/webBrowser';

describe('In-Canvas Smart Web Browser API & SSRF Security', () => {
  let tmpDir: string;
  let server: Awaited<ReturnType<typeof buildServer>>;

  beforeAll(async () => {
    tmpDir = await fs.mkdtemp(path.join(os.tmpdir(), 'openboard-web-test-'));
    server = await buildServer({
      config: {
        sqlitePath: path.join(tmpDir, 'web-browser.sqlite'),
        localStorageDir: path.join(tmpDir, 'assets'),
      },
    });
  });

  afterAll(async () => {
    await server.app.close();
    await fs.rm(tmpDir, { recursive: true, force: true });
  });

  it('strictly blocks private, loopback, link-local, and non-HTTP SSRF targets', async () => {
    expect(isPublicIpAddress('127.0.0.1')).toBe(false);
    expect(isPublicIpAddress('10.0.0.5')).toBe(false);
    expect(isPublicIpAddress('172.16.10.2')).toBe(false);
    expect(isPublicIpAddress('192.168.1.25')).toBe(false);
    expect(isPublicIpAddress('169.254.169.254')).toBe(false);
    expect(isPublicIpAddress('::1')).toBe(false);
    expect(isPublicIpAddress('8.8.8.8')).toBe(true);

    const blockedUrls = [
      'http://localhost:4000/api/v1/health',
      'http://127.0.0.1:5173/',
      'http://169.254.169.254/latest/meta-data/',
      'http://192.168.0.1/admin',
      'file:///etc/passwd',
      'javascript:alert(1)',
    ];
    for (const u of blockedUrls) {
      const check = await validatePublicHttpUrl(u, { skipDns: true });
      expect(check.ok).toBe(false);
    }

    const okPublic = await validatePublicHttpUrl('https://en.wikipedia.org/wiki/Design', {
      skipDns: true,
    });
    expect(okPublic.ok).toBe(true);
  });

  it('resolves smart embed URLs for YouTube, Vimeo, Figma, and CodePen', () => {
    expect(
      resolveSmartEmbedUrl('https://www.youtube.com/watch?v=jfKfPfyJRdk')
    ).toEqual({
      embedUrl: 'https://www.youtube.com/embed/jfKfPfyJRdk',
      knownEmbedProvider: true,
    });
    expect(resolveSmartEmbedUrl('https://youtu.be/dQw4w9WgXcQ')).toEqual({
      embedUrl: 'https://www.youtube.com/embed/dQw4w9WgXcQ',
      knownEmbedProvider: true,
    });
    expect(resolveSmartEmbedUrl('https://vimeo.com/12345678')).toEqual({
      embedUrl: 'https://player.vimeo.com/video/12345678',
      knownEmbedProvider: true,
    });
    expect(
      resolveSmartEmbedUrl('https://codepen.io/team/pen/abc123')
    ).toEqual({
      embedUrl: 'https://codepen.io/team/embed/abc123?default-tab=result',
      knownEmbedProvider: true,
    });
  });

  it('rejects private SSRF URLs on /api/v1/web/inspect-url and requires auth on /assets/from-url', async () => {
    const inspectBlocked = await server.app.inject({
      method: 'POST',
      url: '/api/v1/web/inspect-url',
      payload: { url: 'http://127.0.0.1:4000/api/v1/health' },
    });
    expect(inspectBlocked.statusCode).toBe(400);

    const importUnauth = await server.app.inject({
      method: 'POST',
      url: '/api/v1/boards/brd-nonexistent/assets/from-url',
      payload: { url: 'https://example.com/photo.png' },
    });
    expect(importUnauth.statusCode).toBe(401);
  });

  it('exposes Live Chromium status endpoint and resolves URL vs Google search queries', async () => {
    expect(resolveLiveBrowserNavigationInput('google.com')).toBe('https://google.com');
    expect(resolveLiveBrowserNavigationInput('https://pinterest.com/ideas')).toBe(
      'https://pinterest.com/ideas'
    );
    expect(resolveLiveBrowserNavigationInput('aesthetic mountain wallpaper')).toBe(
      'https://www.google.com/search?q=aesthetic%20mountain%20wallpaper'
    );

    const statusRes = await server.app.inject({
      method: 'GET',
      url: '/api/v1/web/live-browser/status',
    });
    expect(statusRes.statusCode).toBe(200);
    const body = statusRes.json() as {
      available: boolean;
      engine: string;
      activeSessions: number;
      maxSessions: number;
    };
    const target = await detectChromiumLaunchTarget();
    expect(body.available).toBe(target.available);
    expect(body.engine).toBe(target.engine);
    expect(body.activeSessions).toBe(0);
    expect(body.maxSessions).toBeGreaterThanOrEqual(1);
  });
});
