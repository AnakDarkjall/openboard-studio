import { create } from 'zustand';
import { createObjectId } from '../utils/templateObjects';

export interface CustomDoodleRecord {
  id: string;
  name: string;
  svgDataUrl: string;
  width: number;
  height: number;
  createdAt: string;
}

const STORAGE_KEY = 'openboard-studio:custom-doodles:v1';

function loadDoodles(): CustomDoodleRecord[] {
  if (typeof window === 'undefined') return [];
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? (parsed as CustomDoodleRecord[]) : [];
  } catch {
    return [];
  }
}

function saveDoodles(doodles: CustomDoodleRecord[]): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(doodles));
  } catch {
    // ignore quota error
  }
}

interface CustomDoodleStore {
  doodles: CustomDoodleRecord[];
  addCustomDoodle: (input: {
    name: string;
    svgDataUrl: string;
    width: number;
    height: number;
  }) => CustomDoodleRecord;
  removeCustomDoodle: (id: string) => void;
}

export const useCustomDoodleStore = create<CustomDoodleStore>((set, get) => ({
  doodles: loadDoodles(),

  addCustomDoodle: (input) => {
    const record: CustomDoodleRecord = {
      id: createObjectId('cddl'),
      name: input.name.trim() || 'My Doodle',
      svgDataUrl: input.svgDataUrl,
      width: Math.max(48, Math.min(320, Math.round(input.width))),
      height: Math.max(48, Math.min(320, Math.round(input.height))),
      createdAt: new Date().toISOString(),
    };
    const next = [record, ...get().doodles].slice(0, 60);
    saveDoodles(next);
    set({ doodles: next });
    return record;
  },

  removeCustomDoodle: (id) => {
    const next = get().doodles.filter((d) => d.id !== id);
    saveDoodles(next);
    set({ doodles: next });
  },
}));
