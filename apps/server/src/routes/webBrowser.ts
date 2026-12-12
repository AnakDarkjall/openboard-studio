import crypto from 'node:crypto';
import dns from 'node:dns/promises';
import net from 'node:net';
import type { FastifyInstance } from 'fastify';
import { z } from 'zod';
import { requireBoardPermission } from '../auth/middleware';
import type { BoardRepository } from '../repositories/types';
import { validateAndSanitizeImageUpload } from '../security/uploadValidation';
import type { AssetStorage } from '../storage/types';

export interface WebSearchImageItem {
  id: string;
  title: string;
  thumbUrl: string;
  fullUrl: string;
  width: number;
  height: number;
  source: string;
  pageUrl?: string;
}

export interface WebUrlInspectionResult {
  url: string;
  finalUrl: string;
  embedUrl: string;
  embeddable: boolean;
  embedBlockReason?: string;
  title: string;
  description: string;
  siteName: string;
  faviconUrl?: string;
  images: Array<{
    url: string;
    alt: string;
    width?: number;
    height?: number;
  }>;
}

const ALLOWED_IMAGE_MIMES = new Map<string, string>([
  ['image/png', '.png'],
  ['image/jpeg', '.jpg'],
  ['image/jpg', '.jpg'],
  ['image/webp', '.webp'],
  ['image/gif', '.gif'],
  ['image/svg+xml', '.svg'],
]);

const MAX_REMOTE_IMAGE_BYTES = 12 * 1024 * 1024;
const MAX_HTML_BYTES = 1.5 * 1024 * 1024;
const USER_AGENT =
  'OpenBoardStudio/1.3 (+https://openboard.local; collaborative-whiteboard)';

/**
 * Checks whether an IPv4 or IPv6 address belongs to a public routable range
 * (blocks loopback, RFC1918 private networks, link-local, metadata endpoints, etc.).
 */
export function isPublicIpAddress(ip: string): boolean {
  const clean = ip.replace(/^::ffff:/i, '').trim();
  const ver = net.isIP(clean);
  if (ver === 4) {
    const parts = clean.split('.').map(Number);
    if (parts.length !== 4 || parts.some((n) => Number.isNaN(n))) return false;
    const [a, b] = parts as [number, number, number, number];
    if (a === 0 || a === 10 || a === 127) return false;
    if (a === 169 && b === 254) return false;
    if (a === 172 && b >= 16 && b <= 31) return false;
    if (a === 192 && b === 168) return false;
    if (a === 100 && b >= 64 && b <= 127) return false;
    if (a >= 224) return false;
    return true;
  }
  if (ver === 6) {
    const lower = clean.toLowerCase();
    if (lower === '::1' || lower === '::') return false;
    if (lower.startsWith('fc') || lower.startsWith('fd')) return false;
    if (lower.startsWith('fe8') || lower.startsWith('fe9') || lower.startsWith('fea') || lower.startsWith('feb')) {
      return false;
    }
    return true;
  }
  return false;
}

/**
 * Validates that a user-provided URL is a safe public http(s) URL (anti-SSRF).
 */
export async function validatePublicHttpUrl(
  rawUrl: string,
  options: { skipDns?: boolean } = {}
): Promise<{ ok: true; url: URL } | { ok: false; code: string; message: string }> {
  let parsed: URL;
  try {
    const trimmed = rawUrl.trim();
    const hasExplicitScheme = /^[a-zA-Z][a-zA-Z0-9+.-]*:/.test(trimmed);
    const normalized = hasExplicitScheme ? trimmed : `https://${trimmed}`;
    parsed = new URL(normalized);
  } catch {
    return { ok: false, code: 'INVALID_URL', message: 'Invalid URL format.' };
  }

  if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
    return {
      ok: false,
      code: 'UNSUPPORTED_PROTOCOL',
      message: 'Only http:// and https:// URLs are allowed.',
    };
  }

  const host = parsed.hostname.toLowerCase().replace(/^\[|\]$/g, '');
  if (
    !host ||
    host === 'localhost' ||
    host.endsWith('.localhost') ||
    host.endsWith('.local') ||
    host.endsWith('.internal') ||
    (!net.isIP(host) && !host.includes('.'))
  ) {
    return {
      ok: false,
      code: 'BLOCKED_HOST',
      message: 'Local or private network addresses are not permitted.',
    };
  }

  if (net.isIP(host)) {
    if (!isPublicIpAddress(host)) {
      return {
        ok: false,
        code: 'BLOCKED_IP',
        message: 'Private or loopback IP addresses are not permitted.',
      };
    }
    return { ok: true, url: parsed };
  }

  if (!options.skipDns) {
    try {
      const addresses = await dns.lookup(host, { all: true });
      if (addresses.length === 0 || addresses.some((a) => !isPublicIpAddress(a.address))) {
        return {
          ok: false,
          code: 'BLOCKED_RESOLVED_IP',
          message: 'Target host resolved to a restricted private IP address.',
        };
      }
    } catch {
      return {
        ok: false,
        code: 'DNS_LOOKUP_FAILED',
        message: `Could not resolve hostname "${host}".`,
      };
    }
  }

  return { ok: true, url: parsed };
}

/**
 * Converts common media/design page URLs into clean embeddable player URLs when supported.
 */
export function resolveSmartEmbedUrl(rawUrl: string): {
  embedUrl: string;
  knownEmbedProvider: boolean;
} {
  try {
    const u = new URL(rawUrl);
    const host = u.hostname.toLowerCase().replace(/^www\./, '');

    if (host === 'youtube.com' || host === 'm.youtube.com') {
      const v = u.searchParams.get('v');
      if (v && /^[a-zA-Z0-9_-]{6,20}$/.test(v)) {
        return {
          embedUrl: `https://www.youtube.com/embed/${v}`,
          knownEmbedProvider: true,
        };
      }
      const shortsMatch = u.pathname.match(/^\/shorts\/([a-zA-Z0-9_-]{6,20})/);
      if (shortsMatch?.[1]) {
        return {
          embedUrl: `https://www.youtube.com/embed/${shortsMatch[1]}`,
          knownEmbedProvider: true,
        };
      }
    }

    if (host === 'youtu.be') {
      const id = u.pathname.replace(/^\//, '').split('/')[0];
      if (id && /^[a-zA-Z0-9_-]{6,20}$/.test(id)) {
        return {
          embedUrl: `https://www.youtube.com/embed/${id}`,
          knownEmbedProvider: true,
        };
      }
    }

    if (host === 'vimeo.com') {
      const match = u.pathname.match(/^\/(\d{5,15})/);
      if (match?.[1]) {
        return {
          embedUrl: `https://player.vimeo.com/video/${match[1]}`,
          knownEmbedProvider: true,
        };
      }
    }

    if (host === 'figma.com' && (u.pathname.startsWith('/file/') || u.pathname.startsWith('/design/'))) {
      return {
        embedUrl: `https://www.figma.com/embed?embed_host=openboard&url=${encodeURIComponent(rawUrl)}`,
        knownEmbedProvider: true,
      };
    }

    if (host === 'codepen.io') {
      const penMatch = u.pathname.match(/^\/([^/]+)\/pen\/([^/]+)/);
      if (penMatch?.[1] && penMatch?.[2]) {
        return {
          embedUrl: `https://codepen.io/${penMatch[1]}/embed/${penMatch[2]}?default-tab=result`,
          knownEmbedProvider: true,
        };
      }
    }

    return { embedUrl: rawUrl, knownEmbedProvider: false };
  } catch {
    return { embedUrl: rawUrl, knownEmbedProvider: false };
  }
}

async function readBoundedBuffer(res: Response, maxBytes: number): Promise<Buffer> {
  const reader = res.body?.getReader();
  if (!reader) {
    const ab = await res.arrayBuffer();
    if (ab.byteLength > maxBytes) {
      throw new Error('RESPONSE_TOO_LARGE');
    }
    return Buffer.from(ab);
  }
  const chunks: Uint8Array[] = [];
  let total = 0;
  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    if (value) {
      total += value.byteLength;
      if (total > maxBytes) {
        await reader.cancel();
        throw new Error('RESPONSE_TOO_LARGE');
      }
      chunks.push(value);
    }
  }
  return Buffer.concat(chunks.map((c) => Buffer.from(c)));
}

function decodeHtmlEntities(input: string): string {
  return input
    .replace(/&amp;/g, '&')
    .replace(/&quot;/g, '"')
    .replace(/&#39;|&apos;/g, "'")
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&#x2F;/g, '/')
    .trim();
}

function extractMetaContent(html: string, key: string): string | undefined {
  const escaped = key.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const re1 = new RegExp(
    `<meta[^>]+(?:property|name)=["']${escaped}["'][^>]+content=["']([^"']+)["']`,
    'i'
  );
  const m1 = html.match(re1);
  if (m1?.[1]) return decodeHtmlEntities(m1[1]);
  const re2 = new RegExp(
    `<meta[^>]+content=["']([^"']+)["'][^>]+(?:property|name)=["']${escaped}["']`,
    'i'
  );
  const m2 = html.match(re2);
  if (m2?.[1]) return decodeHtmlEntities(m2[1]);
  return undefined;
}

function extractPublicImagesFromHtml(
  html: string,
  baseUrl: string
): Array<{ url: string; alt: string; width?: number; height?: number }> {
  const seen = new Set<string>();
  const images: Array<{ url: string; alt: string; width?: number; height?: number }> = [];

  const pushCandidate = (rawSrc: string | undefined, alt: string, w?: number, h?: number) => {
    if (!rawSrc || images.length >= 36) return;
    const trimmed = decodeHtmlEntities(rawSrc).trim();
    if (!trimmed || trimmed.startsWith('data:') || trimmed.startsWith('javascript:')) return;
    // Skip obvious 1x1 tracking beacons & tiny UI icons
    if ((w && w < 40) || (h && h < 40)) return;
    if (/(?:pixel|beacon|spacer|1x1|analytics|doubleclick|favicon\.ico)/i.test(trimmed)) return;

    let resolved: string;
    try {
      const u = new URL(trimmed, baseUrl);
      if (u.protocol !== 'http:' && u.protocol !== 'https:') return;
      resolved = u.toString();
    } catch {
      return;
    }

    if (seen.has(resolved)) return;
    seen.add(resolved);
    images.push({
      url: resolved,
      alt: alt.trim() || 'Web image',
      width: w,
      height: h,
    });
  };

  // Priority 1: OpenGraph / Twitter hero images
  pushCandidate(extractMetaContent(html, 'og:image'), 'Featured preview image');
  pushCandidate(extractMetaContent(html, 'og:image:secure_url'), 'Featured preview image');
  pushCandidate(extractMetaContent(html, 'twitter:image'), 'Featured preview image');

  // Priority 2: <img> tags (src, data-src, data-original, srcset)
  const imgTagRe = /<img\b([^>]{1,1200})>/gi;
  let match: RegExpExecArray | null;
  while ((match = imgTagRe.exec(html)) !== null && images.length < 36) {
    const attrs = match[1] ?? '';
    const altMatch = attrs.match(/\balt=["']([^"']*)["']/i);
    const widthMatch = attrs.match(/\bwidth=["']?(\d{1,5})/i);
    const heightMatch = attrs.match(/\bheight=["']?(\d{1,5})/i);
    const w = widthMatch ? Number(widthMatch[1]) : undefined;
    const h = heightMatch ? Number(heightMatch[1]) : undefined;
    const alt = decodeHtmlEntities(altMatch?.[1] ?? 'Web photo');

    const srcMatch =
      attrs.match(/\b(?:data-original|data-src|src)=["']([^"']+)["']/i) ??
      attrs.match(/\bsrcset=["']([^"']+)["']/i);
    if (srcMatch?.[1]) {
      // If srcset, pick the highest-res candidate or first valid URL
      let raw = srcMatch[1];
      if (raw.includes(',') && /\s\d+[wx]\b/.test(raw)) {
        const parts = raw
          .split(',')
          .map((p) => p.trim().split(/\s+/)[0])
          .filter(Boolean);
        raw = parts[parts.length - 1] ?? parts[0] ?? raw;
      }
      pushCandidate(raw, alt, w, h);
    }
  }

  return images;
}

function checkIframeEmbeddable(
  headers: Headers,
  knownEmbedProvider: boolean
): { embeddable: boolean; reason?: string } {
  if (knownEmbedProvider) {
    return { embeddable: true };
  }
  const xfo = headers.get('x-frame-options')?.toLowerCase() ?? '';
  if (xfo.includes('deny') || xfo.includes('sameorigin')) {
    return {
      embeddable: false,
      reason: `Header X-Frame-Options (${xfo.toUpperCase()}) melarang tampilan iframe langsung.`,
    };
  }
  const csp = headers.get('content-security-policy')?.toLowerCase() ?? '';
  const faMatch = csp.match(/frame-ancestors\s+([^;]+)/i);
  if (faMatch?.[1]) {
    const directive = faMatch[1].trim();
    if (directive !== '*' && !directive.includes('http:') && !directive.includes('https:')) {
      return {
        embeddable: false,
        reason: 'Kebijakan CSP (frame-ancestors) situs ini melarang embed iframe.',
      };
    }
  }
  return { embeddable: true };
}

async function searchWikimediaImages(
  query: string,
  page: number
): Promise<WebSearchImageItem[]> {
  const limit = 16;
  const offset = Math.max(0, (page - 1) * limit);
  const endpoint =
    `https://commons.wikimedia.org/w/api.php?action=query&generator=search` +
    `&gsrnamespace=6&gsrsearch=${encodeURIComponent(query)}` +
    `&gsrlimit=${limit}&gsroffset=${offset}` +
    `&prop=imageinfo&iiprop=url|size|mime&iiurlwidth=640&format=json&origin=*`;

  const res = await fetch(endpoint, {
    headers: { 'User-Agent': USER_AGENT, Accept: 'application/json' },
    signal: AbortSignal.timeout(7000),
  });
  if (!res.ok) return [];
  const data = (await res.json()) as {
    query?: {
      pages?: Record<
        string,
        {
          pageid: number;
          title?: string;
          imageinfo?: Array<{
            url?: string;
            thumburl?: string;
            descriptionurl?: string;
            width?: number;
            height?: number;
            mime?: string;
          }>;
        }
      >;
    };
  };
  const pages = Object.values(data.query?.pages ?? {});
  const out: WebSearchImageItem[] = [];
  for (const p of pages) {
    const info = p.imageinfo?.[0];
    if (!info?.url) continue;
    const mime = (info.mime ?? '').toLowerCase();
    if (
      !mime.startsWith('image/') ||
      mime.includes('tiff') ||
      mime.includes('djvu') ||
      mime.includes('pdf')
    ) {
      continue;
    }
    const cleanTitle = (p.title ?? 'Wikimedia Image')
      .replace(/^File:/i, '')
      .replace(/\.[a-z0-9]+$/i, '')
      .replace(/_/g, ' ');
    out.push({
      id: `wm-${p.pageid}`,
      title: cleanTitle,
      thumbUrl: info.thumburl || info.url,
      fullUrl: info.thumburl || info.url,
      width: info.width || 640,
      height: info.height || 480,
      source: 'Wikimedia',
      pageUrl: info.descriptionurl,
    });
  }
  return out;
}

async function searchOpenverseImages(
  query: string,
  page: number
): Promise<WebSearchImageItem[]> {
  const endpoint = `https://api.openverse.org/v1/images/?q=${encodeURIComponent(query)}&page=${page}&page_size=14`;
  const res = await fetch(endpoint, {
    headers: { 'User-Agent': USER_AGENT, Accept: 'application/json' },
    signal: AbortSignal.timeout(6500),
  });
  if (!res.ok) return [];
  const data = (await res.json()) as {
    results?: Array<{
      id: string;
      title?: string;
      thumbnail?: string;
      url?: string;
      width?: number;
      height?: number;
      source?: string;
      foreign_landing_url?: string;
    }>;
  };
  return (data.results ?? [])
    .filter((r) => Boolean(r.url || r.thumbnail))
    .map((r) => ({
      id: `ov-${r.id}`,
      title: r.title?.trim() || 'Openverse Photo',
      thumbUrl: r.thumbnail || r.url!,
      fullUrl: r.url || r.thumbnail!,
      width: r.width || 640,
      height: r.height || 480,
      source: r.source ? `Openverse · ${r.source}` : 'Openverse',
      pageUrl: r.foreign_landing_url,
    }));
}

function inferImageMimeFromUrlOrBuffer(
  contentType: string,
  urlPath: string,
  buf: Buffer
): string {
  const cleanCt = contentType.split(';')[0]?.trim().toLowerCase() ?? '';
  if (cleanCt === 'image/jpg') return 'image/jpeg';
  if (ALLOWED_IMAGE_MIMES.has(cleanCt)) return cleanCt;

  // Magic-byte sniffing fallback
  if (buf.byteLength >= 4 && buf[0] === 0x89 && buf[1] === 0x50 && buf[2] === 0x4e && buf[3] === 0x47) {
    return 'image/png';
  }
  if (buf.byteLength >= 3 && buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff) {
    return 'image/jpeg';
  }
  if (
    buf.byteLength >= 6 &&
    (buf.subarray(0, 6).toString('ascii') === 'GIF87a' ||
      buf.subarray(0, 6).toString('ascii') === 'GIF89a')
  ) {
    return 'image/gif';
  }
  if (
    buf.byteLength >= 12 &&
    buf.subarray(0, 4).toString('ascii') === 'RIFF' &&
    buf.subarray(8, 12).toString('ascii') === 'WEBP'
  ) {
    return 'image/webp';
  }
  if (urlPath.toLowerCase().endsWith('.svg') || buf.subarray(0, 128).toString('utf8').includes('<svg')) {
    return 'image/svg+xml';
  }
  return cleanCt || 'application/octet-stream';
}

export function registerWebBrowserRoutes(
  app: FastifyInstance,
  repo: BoardRepository,
  storage: AssetStorage
): void {
  // 1. Visual Web Image Search (Wikimedia Commons + Openverse CC media)
  app.get<{ Querystring: { q?: string; page?: string } }>(
    '/api/v1/web/search-images',
    async (request, reply) => {
      const q = (request.query.q ?? '').trim() || 'modern architecture';
      const page = Math.max(1, Math.min(20, Number(request.query.page ?? 1) || 1));

      const [ovResult, wmResult] = await Promise.allSettled([
        searchOpenverseImages(q, page),
        searchWikimediaImages(q, page),
      ]);

      const merged: WebSearchImageItem[] = [];
      const seen = new Set<string>();
      const all = [
        ...(ovResult.status === 'fulfilled' ? ovResult.value : []),
        ...(wmResult.status === 'fulfilled' ? wmResult.value : []),
      ];
      for (const item of all) {
        if (seen.has(item.fullUrl)) continue;
        seen.add(item.fullUrl);
        merged.push(item);
      }

      return reply.send({
        query: q,
        page,
        items: merged,
        hasMore: merged.length >= 8,
      });
    }
  );

  // 2. Inspect Public Webpage URL (Metadata, Iframe Embed Check & Public Image Extraction)
  const inspectSchema = z.object({
    url: z.string().min(3).max(2048),
  });

  app.post('/api/v1/web/inspect-url', async (request, reply) => {
    const parsed = inspectSchema.safeParse(request.body);
    if (!parsed.success) {
      return reply.status(400).send({
        error: { code: 'INVALID_PAYLOAD', message: 'Valid URL is required.' },
      });
    }

    const safe = await validatePublicHttpUrl(parsed.data.url);
    if (!safe.ok) {
      return reply.status(400).send({
        error: { code: safe.code, message: safe.message },
      });
    }

    const targetUrl = safe.url.toString();
    const { embedUrl, knownEmbedProvider } = resolveSmartEmbedUrl(targetUrl);

    try {
      const res = await fetch(targetUrl, {
        headers: {
          'User-Agent': USER_AGENT,
          Accept: 'text/html,application/xhtml+xml,image/*;q=0.9,*/*;q=0.5',
        },
        redirect: 'follow',
        signal: AbortSignal.timeout(8000),
      });

      const finalUrl = res.url || targetUrl;
      // Re-validate post-redirect host against SSRF
      const safeFinal = await validatePublicHttpUrl(finalUrl);
      if (!safeFinal.ok) {
        return reply.status(400).send({
          error: { code: safeFinal.code, message: safeFinal.message },
        });
      }

      const ct = (res.headers.get('content-type') ?? '').toLowerCase();
      if (ct.startsWith('image/')) {
        const result: WebUrlInspectionResult = {
          url: targetUrl,
          finalUrl,
          embedUrl: finalUrl,
          embeddable: true,
          title: safeFinal.url.pathname.split('/').pop() || 'Direct Image',
          description: 'Direct public image URL — siap diseret ke kanvas.',
          siteName: safeFinal.url.hostname,
          images: [{ url: finalUrl, alt: 'Direct image' }],
        };
        return reply.send(result);
      }

      const embedStatus = checkIframeEmbeddable(res.headers, knownEmbedProvider);
      const htmlBuf = await readBoundedBuffer(res, MAX_HTML_BYTES);
      const html = htmlBuf.toString('utf8');

      const titleTag = html.match(/<title[^>]*>([^<]{1,240})<\/title>/i)?.[1];
      const title =
        extractMetaContent(html, 'og:title') ||
        (titleTag ? decodeHtmlEntities(titleTag) : safeFinal.url.hostname);
      const description =
        extractMetaContent(html, 'og:description') ||
        extractMetaContent(html, 'description') ||
        '';
      const siteName =
        extractMetaContent(html, 'og:site_name') || safeFinal.url.hostname;

      const iconHref = html.match(
        /<link[^>]+rel=["'][^"']*icon[^"']*["'][^>]+href=["']([^"']+)["']/i
      )?.[1];
      let faviconUrl: string | undefined;
      if (iconHref) {
        try {
          faviconUrl = new URL(decodeHtmlEntities(iconHref), finalUrl).toString();
        } catch {
          faviconUrl = undefined;
        }
      }

      const images = extractPublicImagesFromHtml(html, finalUrl);

      const result: WebUrlInspectionResult = {
        url: targetUrl,
        finalUrl,
        embedUrl,
        embeddable: embedStatus.embeddable,
        embedBlockReason: embedStatus.reason,
        title: title.slice(0, 140),
        description: description.slice(0, 280),
        siteName: siteName.slice(0, 80),
        faviconUrl,
        images,
      };
      return reply.send(result);
    } catch (err) {
      const msg =
        err instanceof Error && err.message === 'RESPONSE_TOO_LARGE'
          ? 'Halaman terlalu besar untuk diekstrak.'
          : 'Tidak dapat menjangkau URL tersebut (timeout atau dibatasi jaringan).';
      return reply.status(502).send({
        error: { code: 'FETCH_FAILED', message: msg },
      });
    }
  });

  // 3. Import Remote Public Image URL directly into Board Assets (EDITOR+, anti-SSRF + magic-byte validated!)
  const importUrlSchema = z.object({
    url: z.string().min(4).max(2048),
    fileName: z.string().max(140).optional(),
  });

  app.post<{ Params: { id: string } }>(
    '/api/v1/boards/:id/assets/from-url',
    async (request, reply) => {
      const access = await requireBoardPermission(
        request,
        reply,
        repo,
        request.params.id,
        'EDITOR'
      );
      if (!access) return;

      const parsed = importUrlSchema.safeParse(request.body);
      if (!parsed.success) {
        return reply.status(400).send({
          error: { code: 'INVALID_PAYLOAD', message: 'Image URL is required.' },
        });
      }

      const safe = await validatePublicHttpUrl(parsed.data.url);
      if (!safe.ok) {
        return reply.status(400).send({
          error: { code: safe.code, message: safe.message },
        });
      }

      let rawBuffer: Buffer;
      let mimeType: string;
      let finalPath = safe.url.pathname;

      try {
        const res = await fetch(safe.url.toString(), {
          headers: {
            'User-Agent': USER_AGENT,
            Accept: 'image/avif,image/webp,image/png,image/jpeg,image/gif,image/svg+xml,image/*;q=0.8',
          },
          redirect: 'follow',
          signal: AbortSignal.timeout(10000),
        });
        if (!res.ok) {
          return reply.status(502).send({
            error: {
              code: 'UPSTREAM_IMAGE_ERROR',
              message: `Remote server returned HTTP ${res.status} for image URL.`,
            },
          });
        }
        const safeFinal = await validatePublicHttpUrl(res.url || safe.url.toString());
        if (!safeFinal.ok) {
          return reply.status(400).send({
            error: { code: safeFinal.code, message: safeFinal.message },
          });
        }
        finalPath = safeFinal.url.pathname;
        rawBuffer = await readBoundedBuffer(res, MAX_REMOTE_IMAGE_BYTES);
        mimeType = inferImageMimeFromUrlOrBuffer(
          res.headers.get('content-type') ?? '',
          finalPath,
          rawBuffer
        );
      } catch (err) {
        const isTooLarge =
          err instanceof Error && err.message === 'RESPONSE_TOO_LARGE';
        return reply.status(isTooLarge ? 413 : 502).send({
          error: {
            code: isTooLarge ? 'FILE_TOO_LARGE' : 'IMAGE_FETCH_FAILED',
            message: isTooLarge
              ? 'Remote image exceeds the 12 MB limit.'
              : 'Could not download remote image URL.',
          },
        });
      }

      const ext = ALLOWED_IMAGE_MIMES.get(mimeType);
      if (!ext) {
        return reply.status(415).send({
          error: {
            code: 'UNSUPPORTED_MEDIA_TYPE',
            message: `Unsupported image type "${mimeType}". Allowed: PNG, JPEG, WebP, GIF, SVG.`,
          },
        });
      }

      const validated = validateAndSanitizeImageUpload(mimeType, rawBuffer);
      if (!validated.ok) {
        return reply.status(415).send({
          error: { code: validated.code, message: validated.message },
        });
      }

      const assetId = `ast-${crypto.randomUUID().slice(0, 12)}`;
      const storageKey = `${request.params.id}/${assetId}${ext}`;
      await storage.putObject(storageKey, validated.buffer, mimeType);

      const fallbackName =
        parsed.data.fileName?.trim() ||
        finalPath.split('/').pop()?.slice(0, 80) ||
        `web-image${ext}`;

      const asset = await repo.createAsset({
        id: assetId,
        boardId: request.params.id,
        storageKey,
        fileName: fallbackName,
        mimeType,
        byteSize: validated.buffer.byteLength,
      });

      return reply.status(201).send({
        asset: {
          ...asset,
          url: `/api/v1/assets/${asset.id}`,
        },
      });
    }
  );
}
