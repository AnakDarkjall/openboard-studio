import type { AiProviderMode, AiProviderOverride } from '@openboard/shared';
import { create } from 'zustand';

export interface AiProviderPreset {
  mode: AiProviderMode;
  label: string;
  shortLabel: string;
  badge: string;
  isFreeTier: boolean;
  defaultBaseUrl: string;
  defaultModel: string;
  needsApiKey: boolean;
  helperText: string;
  keyHintUrl?: string;
}

export const AI_PROVIDER_PRESETS: readonly AiProviderPreset[] = [
  {
    mode: 'local',
    label: 'Built-in Local Engine',
    shortLabel: 'Local (Free)',
    badge: '100% Free · Offline',
    isFreeTier: true,
    defaultBaseUrl: '',
    defaultModel: 'openboard-local-v1',
    needsApiKey: false,
    helperText: 'Works immediately with zero API key or internet connection.',
  },
  {
    mode: 'gemini',
    label: 'Google Gemini (AI Studio)',
    shortLabel: 'Gemini Free',
    badge: 'Free Tier API',
    isFreeTier: true,
    defaultBaseUrl: 'https://generativelanguage.googleapis.com',
    defaultModel: 'gemini-2.5-flash',
    needsApiKey: true,
    helperText: 'Official Google AI Studio free tier API (paste AIza... key).',
    keyHintUrl: 'https://aistudio.google.com/apikey',
  },
  {
    mode: 'openrouter',
    label: 'OpenRouter Free Models',
    shortLabel: 'OpenRouter Free',
    badge: 'Free · DeepSeek/Llama',
    isFreeTier: true,
    defaultBaseUrl: 'https://openrouter.ai/api/v1',
    defaultModel: 'openrouter/free',
    needsApiKey: true,
    helperText: 'Access free DeepSeek, Llama & Gemma models via :free routing.',
    keyHintUrl: 'https://openrouter.ai/keys',
  },
  {
    mode: 'groq',
    label: 'Groq Free Tier',
    shortLabel: 'Groq Free',
    badge: 'Free · Ultra-Fast',
    isFreeTier: true,
    defaultBaseUrl: 'https://api.groq.com/openai/v1',
    defaultModel: 'llama-3.3-70b-versatile',
    needsApiKey: true,
    helperText: 'Ultra-fast free-tier inference for Llama 3.3 70B.',
    keyHintUrl: 'https://console.groq.com/keys',
  },
  {
    mode: 'ollama',
    label: 'Local Ollama',
    shortLabel: 'Ollama Local',
    badge: '100% Free · Self-Hosted',
    isFreeTier: true,
    defaultBaseUrl: 'http://localhost:11434',
    defaultModel: 'llama3.2',
    needsApiKey: false,
    helperText: 'Run Llama, DeepSeek-R1, Gemma or Qwen privately on your own PC.',
  },
  {
    mode: 'deepseek',
    label: 'DeepSeek API',
    shortLabel: 'DeepSeek',
    badge: 'BYOK',
    isFreeTier: false,
    defaultBaseUrl: 'https://api.deepseek.com/v1',
    defaultModel: 'deepseek-chat',
    needsApiKey: true,
    helperText: 'Official DeepSeek API (OpenAI-compatible).',
  },
  {
    mode: 'openai',
    label: 'ChatGPT / OpenAI API',
    shortLabel: 'ChatGPT',
    badge: 'BYOK',
    isFreeTier: false,
    defaultBaseUrl: 'https://api.openai.com/v1',
    defaultModel: 'gpt-4o-mini',
    needsApiKey: true,
    helperText: 'Official OpenAI API key. For free ChatGPT web, use the Web AI Bridge.',
  },
  {
    mode: 'anthropic',
    label: 'Claude / Anthropic API',
    shortLabel: 'Claude',
    badge: 'BYOK',
    isFreeTier: false,
    defaultBaseUrl: 'https://api.anthropic.com',
    defaultModel: 'claude-3-5-haiku-latest',
    needsApiKey: true,
    helperText: 'Official Anthropic API key. For free Claude web, use the Web AI Bridge.',
  },
  {
    mode: 'openai-compatible',
    label: 'Custom OpenAI Endpoint',
    shortLabel: 'Custom',
    badge: 'Self-Hosted',
    isFreeTier: true,
    defaultBaseUrl: 'http://localhost:1234/v1',
    defaultModel: 'local-model',
    needsApiKey: false,
    helperText: 'LM Studio, vLLM, Mistral, Together, or Hugging Face endpoint.',
  },
];

export function getAiPreset(mode: AiProviderMode): AiProviderPreset {
  return (
    AI_PROVIDER_PRESETS.find((p) => p.mode === mode) ?? AI_PROVIDER_PRESETS[0]!
  );
}

const STORAGE_KEY = 'openboard-studio:ai-settings:v2';

function loadSavedProvider(): {
  mode: AiProviderMode;
  baseUrl: string;
  model: string;
} {
  if (typeof window === 'undefined') {
    return { mode: 'local', baseUrl: '', model: 'openboard-local-v1' };
  }
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) {
      return { mode: 'local', baseUrl: '', model: 'openboard-local-v1' };
    }
    const parsed = JSON.parse(raw) as Partial<{
      mode: AiProviderMode;
      baseUrl: string;
      model: string;
    }>;
    const preset = getAiPreset(parsed.mode ?? 'local');
    return {
      mode: preset.mode,
      baseUrl: parsed.baseUrl ?? preset.defaultBaseUrl,
      model: parsed.model ?? preset.defaultModel,
    };
  } catch {
    return { mode: 'local', baseUrl: '', model: 'openboard-local-v1' };
  }
}

export interface PendingDocumentDraft {
  title: string;
  text: string;
  sourceKind: 'canvas-doc' | 'text';
}

interface AiSettingsStore {
  mode: AiProviderMode;
  baseUrl: string;
  model: string;
  /** Kept in memory only (never written to localStorage or board documents) */
  apiKey: string;
  activeTab: 'quick' | 'document';
  pendingDocDraft: PendingDocumentDraft | null;

  selectPreset: (mode: AiProviderMode) => void;
  setBaseUrl: (baseUrl: string) => void;
  setModel: (model: string) => void;
  setApiKey: (apiKey: string) => void;
  setActiveTab: (tab: 'quick' | 'document') => void;
  openDocumentToMindMapWithDraft: (draft: PendingDocumentDraft) => void;
  clearPendingDocDraft: () => void;
  getProviderOverride: (overrideMode?: AiProviderMode) => AiProviderOverride | undefined;
}

const initial = loadSavedProvider();

export const useAiSettingsStore = create<AiSettingsStore>((set, get) => {
  const persist = (mode: AiProviderMode, baseUrl: string, model: string) => {
    if (typeof window === 'undefined') return;
    try {
      window.localStorage.setItem(
        STORAGE_KEY,
        JSON.stringify({ mode, baseUrl, model })
      );
    } catch {
      // ignore storage quota errors
    }
  };

  return {
    mode: initial.mode,
    baseUrl: initial.baseUrl,
    model: initial.model,
    apiKey: '',
    activeTab: 'quick',
    pendingDocDraft: null,

    selectPreset: (mode) => {
      const preset = getAiPreset(mode);
      persist(mode, preset.defaultBaseUrl, preset.defaultModel);
      set({
        mode,
        baseUrl: preset.defaultBaseUrl,
        model: preset.defaultModel,
      });
    },

    setBaseUrl: (baseUrl) => {
      const { mode, model } = get();
      persist(mode, baseUrl, model);
      set({ baseUrl });
    },

    setModel: (model) => {
      const { mode, baseUrl } = get();
      persist(mode, baseUrl, model);
      set({ model });
    },

    setApiKey: (apiKey) => set({ apiKey }),
    setActiveTab: (activeTab) => set({ activeTab }),

    openDocumentToMindMapWithDraft: (draft) =>
      set({ activeTab: 'document', pendingDocDraft: draft }),

    clearPendingDocDraft: () => set({ pendingDocDraft: null }),

    getProviderOverride: (overrideMode) => {
      const state = get();
      const targetMode = overrideMode ?? state.mode;
      if (targetMode === 'local') return undefined;
      const preset = getAiPreset(targetMode);
      const useStored = targetMode === state.mode;
      return {
        mode: targetMode,
        baseUrl: (useStored ? state.baseUrl : preset.defaultBaseUrl).trim() || undefined,
        model: (useStored ? state.model : preset.defaultModel).trim() || undefined,
        apiKey: state.apiKey.trim() || undefined,
      };
    },
  };
});
