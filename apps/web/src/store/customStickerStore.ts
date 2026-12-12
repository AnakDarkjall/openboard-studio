import { create } from 'zustand';
import { createObjectId } from '../utils/templateObjects';

export interface CustomStickerRecord {
  id: string;
  name: string;
  dataUrl: string;
  width: number;
  height: number;
  isAnimated: boolean;
  createdAt: string;
}

export type GiphyRating = 'g' | 'pg' | 'pg-13';
export type GiphyMediaType = 'gifs' | 'stickers';

const STORAGE_KEY = 'openboard-studio:custom-stickers:v1';
const GIPHY_KEY_STORAGE = 'openboard-studio:giphy-key:v1';
const GIPHY_RATING_STORAGE = 'openboard-studio:giphy-rating:v1';
const GIPHY_MEDIA_STORAGE = 'openboard-studio:giphy-media:v1';

function loadGiphyApiKey(): string {
  if (typeof window === 'undefined') return '';
  try {
    return (
      window.localStorage.getItem(GIPHY_KEY_STORAGE) ??
      window.sessionStorage.getItem(GIPHY_KEY_STORAGE) ??
      ''
    );
  } catch {
    return '';
  }
}

function loadGiphyRating(): GiphyRating {
  if (typeof window === 'undefined') return 'pg-13';
  try {
    const val = window.localStorage.getItem(GIPHY_RATING_STORAGE);
    if (val === 'g' || val === 'pg' || val === 'pg-13') return val;
  } catch {
    // ignore
  }
  return 'pg-13';
}

function loadGiphyMediaType(): GiphyMediaType {
  if (typeof window === 'undefined') return 'gifs';
  try {
    const val = window.localStorage.getItem(GIPHY_MEDIA_STORAGE);
    if (val === 'gifs' || val === 'stickers') return val;
  } catch {
    // ignore
  }
  return 'gifs';
}

function loadStickers(): CustomStickerRecord[] {
  if (typeof window === 'undefined') return [];
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? (parsed as CustomStickerRecord[]) : [];
  } catch {
    return [];
  }
}

function saveStickers(stickers: CustomStickerRecord[]): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(stickers));
  } catch {
    // Ignore localStorage quota errors gracefully
  }
}

interface CustomStickerStore {
  stickers: CustomStickerRecord[];
  giphyApiKey: string;
  giphyRating: GiphyRating;
  giphyMediaType: GiphyMediaType;
  addCustomSticker: (input: {
    name: string;
    dataUrl: string;
    width: number;
    height: number;
    isAnimated?: boolean;
  }) => CustomStickerRecord;
  removeCustomSticker: (id: string) => void;
  setGiphyApiKey: (key: string) => void;
  setGiphyRating: (rating: GiphyRating) => void;
  setGiphyMediaType: (mediaType: GiphyMediaType) => void;
}

export const useCustomStickerStore = create<CustomStickerStore>((set, get) => ({
  stickers: loadStickers(),
  giphyApiKey: loadGiphyApiKey(),
  giphyRating: loadGiphyRating(),
  giphyMediaType: loadGiphyMediaType(),

  addCustomSticker: (input) => {
    const record: CustomStickerRecord = {
      id: createObjectId('cstk'),
      name: input.name.trim() || 'My Sticker',
      dataUrl: input.dataUrl,
      width: input.width,
      height: input.height,
      isAnimated: Boolean(input.isAnimated),
      createdAt: new Date().toISOString(),
    };
    const next = [record, ...get().stickers].slice(0, 60);
    saveStickers(next);
    set({ stickers: next });
    return record;
  },

  removeCustomSticker: (id) => {
    const next = get().stickers.filter((s) => s.id !== id);
    saveStickers(next);
    set({ stickers: next });
  },

  setGiphyApiKey: (giphyApiKey) => {
    if (typeof window !== 'undefined') {
      try {
        if (giphyApiKey.trim()) {
          window.localStorage.setItem(GIPHY_KEY_STORAGE, giphyApiKey);
          window.sessionStorage.setItem(GIPHY_KEY_STORAGE, giphyApiKey);
        } else {
          window.localStorage.removeItem(GIPHY_KEY_STORAGE);
          window.sessionStorage.removeItem(GIPHY_KEY_STORAGE);
        }
      } catch {
        // ignore
      }
    }
    set({ giphyApiKey });
  },

  setGiphyRating: (giphyRating) => {
    if (typeof window !== 'undefined') {
      try {
        window.localStorage.setItem(GIPHY_RATING_STORAGE, giphyRating);
      } catch {
        // ignore
      }
    }
    set({ giphyRating });
  },

  setGiphyMediaType: (giphyMediaType) => {
    if (typeof window !== 'undefined') {
      try {
        window.localStorage.setItem(GIPHY_MEDIA_STORAGE, giphyMediaType);
      } catch {
        // ignore
      }
    }
    set({ giphyMediaType });
  },
}));
