import {
  DEFAULT_CANVAS_SETTINGS,
  type BorderLineStyle,
  type CanvasSettings,
  type ObjectShadowPreset,
  type TextBackgroundStyle,
  type TextObject,
  type TextAlign,
} from '@openboard/shared';
import { create } from 'zustand';
import {
  DEFAULT_TOOL_DEFAULTS,
  useBoardDocumentStore,
  type ToolAuthoringDefaults,
} from './boardDocumentStore';
import { useCanvasStore } from './canvasStore';
import { useThemeStore } from './themeStore';

const USER_PROFILES_STORAGE_KEY = 'openboard-studio:user-profiles:v1';

export interface SavedTextStylePreset {
  id: string;
  name: string;
  fontFamily: string;
  fontSize: number;
  fontWeight: 'normal' | 'bold';
  fontStyle: 'normal' | 'italic';
  textDecoration: 'none' | 'underline' | 'line-through';
  textAlign: TextAlign;
  lineHeight: number;
  letterSpacing: number;
  textTransform: 'none' | 'uppercase' | 'lowercase';
  textColor: string;
  backgroundColor: string;
  backgroundStyle: TextBackgroundStyle;
  backgroundSecondaryColor?: string;
  backgroundOpacity: number;
  backgroundImageSrc?: string;
  borderColor?: string;
  borderWidth?: number;
  borderStyle?: BorderLineStyle;
  cornerRadius?: number;
  shadowPreset?: ObjectShadowPreset;
  shadowColor?: string;
  shadowBlur?: number;
  shadowOpacity?: number;
  createdAt: string;
}

export interface SavedWorkspaceProfile {
  id: string;
  name: string;
  savedAt: string;
  theme: 'light' | 'dark';
  canvasSettings: CanvasSettings;
  toolDefaults: ToolAuthoringDefaults;
}

interface PersistedUserSettingsState {
  autoRemember: boolean;
  lastSavedAt: string | null;
  savedProfiles: SavedWorkspaceProfile[];
  savedTextStyles: SavedTextStylePreset[];
}

function loadPersistedState(): PersistedUserSettingsState {
  const fallback: PersistedUserSettingsState = {
    autoRemember: true,
    lastSavedAt: null,
    savedProfiles: [],
    savedTextStyles: [],
  };
  if (typeof window === 'undefined') return fallback;
  try {
    const raw = window.localStorage.getItem(USER_PROFILES_STORAGE_KEY);
    if (!raw) return fallback;
    const parsed = JSON.parse(raw) as Partial<PersistedUserSettingsState>;
    return {
      autoRemember:
        typeof parsed.autoRemember === 'boolean' ? parsed.autoRemember : true,
      lastSavedAt:
        typeof parsed.lastSavedAt === 'string' ? parsed.lastSavedAt : null,
      savedProfiles: Array.isArray(parsed.savedProfiles)
        ? parsed.savedProfiles
        : [],
      savedTextStyles: Array.isArray(parsed.savedTextStyles)
        ? parsed.savedTextStyles
        : [],
    };
  } catch {
    return fallback;
  }
}

function persistState(state: PersistedUserSettingsState): boolean {
  if (typeof window === 'undefined') return true;
  try {
    window.localStorage.setItem(
      USER_PROFILES_STORAGE_KEY,
      JSON.stringify(state)
    );
    return true;
  } catch {
    return false;
  }
}

function makeId(prefix: string): string {
  return `${prefix}-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`;
}

export function extractTextToolDefaultsFromObject(
  obj: TextObject
): Partial<ToolAuthoringDefaults> {
  return {
    textFontFamily: obj.fontFamily,
    textFontSize: obj.fontSize,
    textFontWeight: obj.fontWeight,
    textFontStyle: obj.fontStyle,
    textDecoration: obj.textDecoration ?? 'none',
    textAlign: obj.textAlign,
    textLineHeight: obj.lineHeight ?? 1.35,
    textLetterSpacing: obj.letterSpacing ?? 0,
    textTransform: obj.textTransform ?? 'none',
    textColor: obj.textColor,
    textBackgroundColor: obj.backgroundColor ?? 'transparent',
    textBackgroundStyle: obj.backgroundStyle ?? 'solid',
    textBackgroundSecondaryColor: obj.backgroundSecondaryColor,
    textBackgroundOpacity: obj.backgroundOpacity ?? 1,
    textBackgroundImageSrc: obj.backgroundImageSrc,
    textBorderColor: obj.borderColor,
    textBorderWidth: obj.borderWidth,
    textBorderStyle: obj.borderStyle,
    textCornerRadius: obj.cornerRadius,
    textShadowPreset: obj.shadowPreset,
    textShadowColor: obj.shadowColor,
    textShadowBlur: obj.shadowBlur,
    textShadowOpacity: obj.shadowOpacity,
  };
}

interface UserSettingsStore extends PersistedUserSettingsState {
  setAutoRemember: (enabled: boolean) => void;
  /** Saves ALL currently active canvas, theme, and tool defaults permanently */
  saveCurrentAsDefault: () => boolean;
  /** Saves a named full workspace profile (theme + grid + custom bg + all tool styles) */
  saveWorkspaceProfile: (name: string) => SavedWorkspaceProfile;
  applyWorkspaceProfile: (profileId: string) => boolean;
  deleteWorkspaceProfile: (profileId: string) => void;
  /** Saves a reusable Text Box style preset */
  saveTextStylePreset: (name: string, obj: TextObject) => SavedTextStylePreset;
  deleteTextStylePreset: (presetId: string) => void;
  /** Resets tool defaults & canvas surface settings to factory values */
  resetAllDefaults: () => void;
}

const initial = loadPersistedState();

export const useUserSettingsStore = create<UserSettingsStore>((set, get) => {
  const syncStorage = () => {
    const { autoRemember, lastSavedAt, savedProfiles, savedTextStyles } = get();
    return persistState({
      autoRemember,
      lastSavedAt,
      savedProfiles,
      savedTextStyles,
    });
  };

  return {
    ...initial,

    setAutoRemember: (autoRemember) => {
      set({ autoRemember });
      syncStorage();
    },

    saveCurrentAsDefault: () => {
      // Force-save canvas settings, tool defaults, and theme right now
      const canvasSettings = useCanvasStore.getState().settings;
      useCanvasStore.getState().updateSettings(canvasSettings);

      const docState = useBoardDocumentStore.getState();
      const singleSelected =
        docState.selectedIds.length === 1
          ? docState.objects[docState.selectedIds[0]!]
          : null;

      // If user currently has a Text/Sticky/Shape selected, capture its style into toolDefaults too!
      const extraPatch: Partial<ToolAuthoringDefaults> = {};
      if (singleSelected?.type === 'text') {
        Object.assign(
          extraPatch,
          extractTextToolDefaultsFromObject(singleSelected)
        );
      } else if (singleSelected?.type === 'sticky') {
        extraPatch.stickyFill = singleSelected.fill;
        extraPatch.stickyTextColor = singleSelected.textColor;
      } else if (singleSelected?.type === 'shape') {
        extraPatch.shapeKind = singleSelected.shapeKind;
        extraPatch.shapeFill = singleSelected.fill;
        extraPatch.shapeStroke = singleSelected.stroke;
        extraPatch.shapeStrokeWidth = singleSelected.strokeWidth;
      }

      docState.updateToolDefaults({
        ...docState.toolDefaults,
        ...extraPatch,
      });

      const now = new Date().toISOString();
      set({ lastSavedAt: now });
      return syncStorage();
    },

    saveWorkspaceProfile: (rawName) => {
      const name = rawName.trim() || `Settingan ${get().savedProfiles.length + 1}`;
      get().saveCurrentAsDefault();
      const profile: SavedWorkspaceProfile = {
        id: makeId('prof'),
        name,
        savedAt: new Date().toISOString(),
        theme: useThemeStore.getState().theme,
        canvasSettings: { ...useCanvasStore.getState().settings },
        toolDefaults: { ...useBoardDocumentStore.getState().toolDefaults },
      };
      set((state) => ({
        savedProfiles: [profile, ...state.savedProfiles.slice(0, 11)],
        lastSavedAt: profile.savedAt,
      }));
      syncStorage();
      return profile;
    },

    applyWorkspaceProfile: (profileId) => {
      const profile = get().savedProfiles.find((p) => p.id === profileId);
      if (!profile) return false;
      useThemeStore.getState().setTheme(profile.theme);
      useCanvasStore.getState().updateSettings(profile.canvasSettings);
      useBoardDocumentStore.getState().updateToolDefaults(profile.toolDefaults);
      return true;
    },

    deleteWorkspaceProfile: (profileId) => {
      set((state) => ({
        savedProfiles: state.savedProfiles.filter((p) => p.id !== profileId),
      }));
      syncStorage();
    },

    saveTextStylePreset: (rawName, obj) => {
      const name = rawName.trim() || `Gaya Teks ${get().savedTextStyles.length + 1}`;
      const preset: SavedTextStylePreset = {
        id: makeId('tstyle'),
        name,
        fontFamily: obj.fontFamily,
        fontSize: obj.fontSize,
        fontWeight: obj.fontWeight,
        fontStyle: obj.fontStyle,
        textDecoration: obj.textDecoration ?? 'none',
        textAlign: obj.textAlign,
        lineHeight: obj.lineHeight ?? 1.35,
        letterSpacing: obj.letterSpacing ?? 0,
        textTransform: obj.textTransform ?? 'none',
        textColor: obj.textColor,
        backgroundColor: obj.backgroundColor ?? 'transparent',
        backgroundStyle: obj.backgroundStyle ?? 'solid',
        backgroundSecondaryColor: obj.backgroundSecondaryColor,
        backgroundOpacity: obj.backgroundOpacity ?? 1,
        backgroundImageSrc: obj.backgroundImageSrc,
        borderColor: obj.borderColor,
        borderWidth: obj.borderWidth,
        borderStyle: obj.borderStyle,
        cornerRadius: obj.cornerRadius,
        shadowPreset: obj.shadowPreset,
        shadowColor: obj.shadowColor,
        shadowBlur: obj.shadowBlur,
        shadowOpacity: obj.shadowOpacity,
        createdAt: new Date().toISOString(),
      };
      set((state) => ({
        savedTextStyles: [preset, ...state.savedTextStyles.slice(0, 15)],
      }));
      syncStorage();
      return preset;
    },

    deleteTextStylePreset: (presetId) => {
      set((state) => ({
        savedTextStyles: state.savedTextStyles.filter((p) => p.id !== presetId),
      }));
      syncStorage();
    },

    resetAllDefaults: () => {
      useBoardDocumentStore.getState().updateToolDefaults(DEFAULT_TOOL_DEFAULTS);
      useCanvasStore.getState().updateSettings({
        ...DEFAULT_CANVAS_SETTINGS,
        customBackground: undefined,
      });
      set({ lastSavedAt: null });
      syncStorage();
    },
  };
});
