import type { VideoSourceKind } from '@openboard/shared';
import { apiClient } from '../api/client';
import { useCollaborationStore } from '../store/collaborationStore';
import { useDashboardStore } from '../store/dashboardStore';

export interface ParsedVideoSource {
  src: string;
  sourceKind: VideoSourceKind;
  embedUrl?: string;
  suggestedTitle?: string;
}

export function isLocalVideoFile(file: File): boolean {
  if (file.type.startsWith('video/')) return true;
  return /\.(mp4|webm|mov|ogv|m4v)$/i.test(file.name);
}

export function formatVideoTimestamp(seconds: number): string {
  if (!Number.isFinite(seconds) || seconds < 0) return '00:00';
  const total = Math.floor(seconds);
  const mins = Math.floor(total / 60);
  const secs = total % 60;
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
}

export function parseVideoSourceUrl(rawInput: string): ParsedVideoSource | null {
  const trimmed = rawInput.trim();
  if (!trimmed) return null;

  if (
    trimmed.startsWith('/api/v1/assets/') ||
    trimmed.startsWith('blob:') ||
    trimmed.startsWith('data:video/')
  ) {
    return { src: trimmed, sourceKind: 'file' };
  }

  if (/^[a-z][a-z0-9+.-]*:/i.test(trimmed) && !/^https?:/i.test(trimmed)) {
    return null;
  }

  let candidate = trimmed;
  if (!/^https?:\/\//i.test(candidate)) {
    candidate = `https://${candidate}`;
  }

  let parsed: URL;
  try {
    parsed = new URL(candidate);
  } catch {
    return null;
  }

  if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
    return null;
  }

  const host = parsed.hostname.toLowerCase().replace(/^www\./, '');

  // YouTube standard, shorts, embed, and youtu.be links
  if (
    host === 'youtube.com' ||
    host === 'm.youtube.com' ||
    host === 'youtu.be'
  ) {
    let videoId = '';
    if (host === 'youtu.be') {
      videoId = parsed.pathname.split('/').filter(Boolean)[0] ?? '';
    } else if (parsed.pathname.startsWith('/shorts/')) {
      videoId = parsed.pathname.split('/')[2] ?? '';
    } else if (parsed.pathname.startsWith('/embed/')) {
      videoId = parsed.pathname.split('/')[2] ?? '';
    } else {
      videoId = parsed.searchParams.get('v') ?? '';
    }
    if (/^[A-Za-z0-9_-]{6,20}$/.test(videoId)) {
      return {
        src: parsed.toString(),
        sourceKind: 'youtube',
        embedUrl: `https://www.youtube.com/embed/${videoId}?rel=0`,
        suggestedTitle: 'YouTube Video Ref',
      };
    }
  }

  // Vimeo links
  if (host === 'vimeo.com' || host === 'player.vimeo.com') {
    const match = parsed.pathname.match(/\/(?:video\/)?(\d{5,15})/);
    if (match?.[1]) {
      return {
        src: parsed.toString(),
        sourceKind: 'vimeo',
        embedUrl: `https://player.vimeo.com/video/${match[1]}`,
        suggestedTitle: 'Vimeo Video Ref',
      };
    }
  }

  return {
    src: parsed.toString(),
    sourceKind: 'url',
    suggestedTitle: parsed.pathname.split('/').pop() || host,
  };
}

/**
 * Uploads a local video file (.mp4/.webm/.mov/.ogv) to the board assets store
 * so it persists across reloads, falling back to an object URL when offline.
 */
export async function uploadLocalVideoFile(
  file: File,
  boardId?: string | null
): Promise<{ src: string; title: string }> {
  const title =
    file.name.replace(/\.[^.]+$/, '').trim().slice(0, 48) || 'Video Reference';

  const backendConnected =
    useDashboardStore.getState().backendStatus === 'connected';
  if (backendConnected && boardId) {
    try {
      const shareToken = useCollaborationStore.getState().shareToken;
      const uploaded = await apiClient.uploadBoardAsset(
        boardId,
        file,
        shareToken
      );
      if (uploaded?.asset?.url) {
        return { src: uploaded.asset.url, title };
      }
    } catch {
      // Fallback to local session object URL if upload fails or file > server limit
    }
  }

  return {
    src: URL.createObjectURL(file),
    title,
  };
}
