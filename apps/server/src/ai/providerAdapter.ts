import type {
  AiGenerateRequest,
  AiGenerateResponse,
  AiProviderMode,
  AiProviderOverride,
  BoardObject,
} from '@openboard/shared';
import type { ServerConfig } from '../config';
import {
  buildLocalFlowchartBlueprint,
  buildLocalMindMapBlueprint,
  buildLocalStickyItems,
  buildLocalSummaryBlueprint,
  clusterExistingStickyNotes,
  extractBoardTextSnippets,
  layoutFlowchartObjects,
  layoutMindMapObjects,
  layoutStickyNotesObjects,
  layoutSummaryObjects,
  type FlowchartBlueprint,
  type MindMapBlueprint,
  type SummaryBlueprint,
} from './layoutGenerators';

const PROVIDER_DEFAULTS: Record<
  Exclude<AiProviderMode, 'local'>,
  { baseUrl: string; model: string; requiresKey: boolean }
> = {
  gemini: {
    baseUrl: 'https://generativelanguage.googleapis.com',
    model: 'gemini-2.5-flash',
    requiresKey: true,
  },
  openrouter: {
    baseUrl: 'https://openrouter.ai/api/v1',
    model: 'openrouter/free',
    requiresKey: true,
  },
  groq: {
    baseUrl: 'https://api.groq.com/openai/v1',
    model: 'llama-3.3-70b-versatile',
    requiresKey: true,
  },
  deepseek: {
    baseUrl: 'https://api.deepseek.com/v1',
    model: 'deepseek-chat',
    requiresKey: true,
  },
  openai: {
    baseUrl: 'https://api.openai.com/v1',
    model: 'gpt-4o-mini',
    requiresKey: true,
  },
  anthropic: {
    baseUrl: 'https://api.anthropic.com',
    model: 'claude-3-5-haiku-latest',
    requiresKey: true,
  },
  ollama: {
    baseUrl: 'http://localhost:11434',
    model: 'llama3.2',
    requiresKey: false,
  },
  'openai-compatible': {
    baseUrl: '',
    model: 'gpt-4o-mini',
    requiresKey: false,
  },
};

function isSafeHttpUrl(raw: string): boolean {
  try {
    const u = new URL(raw);
    return u.protocol === 'http:' || u.protocol === 'https:';
  } catch {
    return false;
  }
}

function extractJsonObject(text: string): unknown {
  const trimmed = text.trim();
  const fenced = trimmed.match(/```(?:json)?\s*([\s\S]*?)```/i);
  const candidate = fenced?.[1]?.trim() ?? trimmed;
  const firstBrace = candidate.indexOf('{');
  const lastBrace = candidate.lastIndexOf('}');
  if (firstBrace >= 0 && lastBrace > firstBrace) {
    return JSON.parse(candidate.slice(firstBrace, lastBrace + 1));
  }
  return JSON.parse(candidate);
}

async function queryExternalJson(options: {
  mode: Exclude<AiProviderMode, 'local'>;
  baseUrl: string;
  model: string;
  apiKey?: string;
  systemPrompt: string;
  userPrompt: string;
}): Promise<unknown> {
  if (!isSafeHttpUrl(options.baseUrl)) {
    throw new Error('Provider base URL must be a valid http(s) URL.');
  }

  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 20_000);
  const cleanBase = options.baseUrl.replace(/\/$/, '');

  try {
    // 1. Native Google Gemini REST API (Free Tier at Google AI Studio)
    if (options.mode === 'gemini') {
      if (!options.apiKey) {
        throw new Error('Google Gemini requires an AI Studio API key.');
      }
      const modelId = encodeURIComponent(options.model || 'gemini-2.5-flash');
      const endpoint = `${cleanBase}/v1beta/models/${modelId}:generateContent?key=${encodeURIComponent(options.apiKey)}`;
      const res = await fetch(endpoint, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        signal: controller.signal,
        body: JSON.stringify({
          systemInstruction: { parts: [{ text: options.systemPrompt }] },
          contents: [{ role: 'user', parts: [{ text: options.userPrompt }] }],
          generationConfig: {
            temperature: 0.35,
            responseMimeType: 'application/json',
          },
        }),
      });
      if (!res.ok) {
        throw new Error(`Gemini API returned HTTP ${res.status}`);
      }
      const data = (await res.json()) as {
        candidates?: Array<{
          content?: { parts?: Array<{ text?: string }> };
        }>;
      };
      const text = data.candidates?.[0]?.content?.parts?.[0]?.text ?? '';
      return extractJsonObject(text);
    }

    // 2. Native Anthropic Claude Messages API
    if (options.mode === 'anthropic') {
      if (!options.apiKey) {
        throw new Error('Anthropic Claude requires an API key.');
      }
      const res = await fetch(`${cleanBase}/v1/messages`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'x-api-key': options.apiKey,
          'anthropic-version': '2023-06-01',
        },
        signal: controller.signal,
        body: JSON.stringify({
          model: options.model || 'claude-3-5-haiku-latest',
          max_tokens: 2048,
          system: options.systemPrompt,
          messages: [{ role: 'user', content: options.userPrompt }],
        }),
      });
      if (!res.ok) {
        throw new Error(`Anthropic API returned HTTP ${res.status}`);
      }
      const data = (await res.json()) as {
        content?: Array<{ type?: string; text?: string }>;
      };
      const text =
        data.content?.find((c) => c.type === 'text')?.text ?? '';
      return extractJsonObject(text);
    }

    // 3. Native Local Ollama API
    if (options.mode === 'ollama') {
      const res = await fetch(`${cleanBase}/api/chat`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        signal: controller.signal,
        body: JSON.stringify({
          model: options.model || 'llama3.2',
          stream: false,
          format: 'json',
          messages: [
            { role: 'system', content: options.systemPrompt },
            { role: 'user', content: options.userPrompt },
          ],
        }),
      });
      if (!res.ok) {
        throw new Error(`Ollama returned HTTP ${res.status}`);
      }
      const data = (await res.json()) as { message?: { content?: string } };
      return extractJsonObject(data.message?.content ?? '');
    }

    // 4. OpenAI-Compatible APIs (OpenRouter Free, Groq Free, DeepSeek, OpenAI ChatGPT, Custom)
    const endpoint = cleanBase.endsWith('/chat/completions')
      ? cleanBase
      : cleanBase.endsWith('/v1')
        ? `${cleanBase}/chat/completions`
        : `${cleanBase}/v1/chat/completions`;
    const headers: Record<string, string> = {
      'Content-Type': 'application/json',
    };
    if (options.apiKey) {
      headers.Authorization = `Bearer ${options.apiKey}`;
    }
    if (options.mode === 'openrouter') {
      headers['HTTP-Referer'] = 'https://openboard.studio';
      headers['X-Title'] = 'OpenBoard Studio';
    }

    const res = await fetch(endpoint, {
      method: 'POST',
      headers,
      signal: controller.signal,
      body: JSON.stringify({
        model: options.model || 'gpt-4o-mini',
        temperature: 0.35,
        messages: [
          { role: 'system', content: options.systemPrompt },
          { role: 'user', content: options.userPrompt },
        ],
      }),
    });
    if (!res.ok) {
      throw new Error(`Endpoint returned HTTP ${res.status}`);
    }
    const data = (await res.json()) as {
      choices?: Array<{ message?: { content?: string } }>;
    };
    return extractJsonObject(data.choices?.[0]?.message?.content ?? '');
  } finally {
    clearTimeout(timeout);
  }
}

export async function queryExternalJsonWithFallback(options: {
  providerOverride?: AiProviderOverride;
  aiConfig: ServerConfig['ai'];
  systemPrompt: string;
  userPrompt: string;
}): Promise<{
  data: unknown | null;
  engineUsed: AiProviderMode;
  fallbackNotice?: string;
}> {
  const requestedMode: AiProviderMode =
    options.providerOverride?.mode ?? options.aiConfig.provider ?? 'local';
  if (requestedMode === 'local') {
    return { data: null, engineUsed: 'local' };
  }

  const defaults = PROVIDER_DEFAULTS[requestedMode];
  const baseUrl =
    options.providerOverride?.baseUrl?.trim() ||
    (options.aiConfig.provider === requestedMode ? options.aiConfig.baseUrl : '') ||
    defaults.baseUrl;
  const model =
    options.providerOverride?.model?.trim() ||
    (options.aiConfig.provider === requestedMode ? options.aiConfig.model : '') ||
    defaults.model;
  const apiKey =
    options.providerOverride?.apiKey?.trim() ||
    (options.aiConfig.provider === requestedMode ? options.aiConfig.apiKey : '');

  if (!baseUrl) {
    return {
      data: null,
      engineUsed: 'local',
      fallbackNotice: `No ${requestedMode} endpoint configured — fulfilled locally.`,
    };
  }
  if (defaults.requiresKey && !apiKey) {
    return {
      data: null,
      engineUsed: 'local',
      fallbackNotice: `${requestedMode} requires an API key — seamlessly fell back to the built-in free local engine.`,
    };
  }

  try {
    const json = await queryExternalJson({
      mode: requestedMode,
      baseUrl,
      model,
      apiKey,
      systemPrompt: options.systemPrompt,
      userPrompt: options.userPrompt,
    });
    return { data: json, engineUsed: requestedMode };
  } catch {
    return {
      data: null,
      engineUsed: 'local',
      fallbackNotice: `Could not reach ${requestedMode} (${baseUrl}) — seamlessly fell back to the built-in local engine.`,
    };
  }
}

export async function executeBoardAiAction(
  req: AiGenerateRequest,
  boardObjects: Record<string, BoardObject>,
  aiConfig: ServerConfig['ai']
): Promise<AiGenerateResponse> {
  const centerX = typeof req.centerX === 'number' ? req.centerX : 0;
  const centerY = typeof req.centerY === 'number' ? req.centerY : 0;
  const maxZ = Object.values(boardObjects).reduce(
    (max, o) => Math.max(max, o.zIndex),
    0
  );
  const startZ = maxZ + 1;

  let engineUsed: AiProviderMode = 'local';
  let fallbackNotice: string | undefined;

  const tryExternal = async (
    systemPrompt: string,
    userPrompt: string
  ): Promise<unknown | null> => {
    const res = await queryExternalJsonWithFallback({
      providerOverride: req.providerOverride,
      aiConfig,
      systemPrompt,
      userPrompt,
    });
    engineUsed = res.engineUsed;
    fallbackNotice = res.fallbackNotice;
    return res.data;
  };

  if (req.action === 'mindmap') {
    const prompt = req.prompt?.trim() || 'Product Strategy';
    let blueprint: MindMapBlueprint | null = null;
    const ext = await tryExternal(
      'Return strict JSON: {"centralTopic":"string","branches":[{"label":"string","children":["string","string"]}]}. Provide 4 to 6 concise branches with 2-3 short children each.',
      `Create a whiteboard mind map for: ${prompt}`
    );
    if (
      ext &&
      typeof ext === 'object' &&
      typeof (ext as MindMapBlueprint).centralTopic === 'string' &&
      Array.isArray((ext as MindMapBlueprint).branches) &&
      (ext as MindMapBlueprint).branches.length > 0
    ) {
      blueprint = ext as MindMapBlueprint;
    }
    if (!blueprint) {
      engineUsed = 'local';
      blueprint = buildLocalMindMapBlueprint(prompt);
    }
    const objects = layoutMindMapObjects(blueprint, centerX, centerY, startZ);
    return {
      action: 'mindmap',
      engineUsed,
      fallbackNotice,
      summaryText: `Generated mind map "${blueprint.centralTopic}" with ${blueprint.branches.length} branches.`,
      objects,
    };
  }

  if (req.action === 'stickies') {
    const prompt = req.prompt?.trim() || 'Brainstorming session';
    let items: string[] | null = null;
    const ext = await tryExternal(
      'Return strict JSON: {"notes":["string", ...]}. Return 4 to 9 concise whiteboard sticky note ideas.',
      `Generate brainstorming sticky notes for: ${prompt}`
    );
    if (
      ext &&
      typeof ext === 'object' &&
      Array.isArray((ext as { notes?: unknown[] }).notes)
    ) {
      const cleaned = (ext as { notes: unknown[] }).notes
        .filter((n): n is string => typeof n === 'string' && n.trim().length > 0)
        .slice(0, 12);
      if (cleaned.length > 0) items = cleaned;
    }
    if (!items) {
      engineUsed = 'local';
      items = buildLocalStickyItems(prompt);
    }
    const objects = layoutStickyNotesObjects(items, centerX, centerY, startZ);
    return {
      action: 'stickies',
      engineUsed,
      fallbackNotice,
      summaryText: `Created ${items.length} sticky note${items.length === 1 ? '' : 's'}.`,
      objects,
    };
  }

  if (req.action === 'flowchart') {
    const prompt = req.prompt?.trim() || 'User Onboarding Flow';
    let blueprint: FlowchartBlueprint | null = null;
    const ext = await tryExternal(
      'Return strict JSON: {"title":"string","steps":[{"label":"string","kind":"start|process|decision|end","noBranch":"optional string for decision"}]}. Provide 4 to 7 crisp steps.',
      `Design a clear whiteboard flowchart for: ${prompt}`
    );
    if (
      ext &&
      typeof ext === 'object' &&
      Array.isArray((ext as FlowchartBlueprint).steps) &&
      (ext as FlowchartBlueprint).steps.length >= 2
    ) {
      blueprint = ext as FlowchartBlueprint;
    }
    if (!blueprint) {
      engineUsed = 'local';
      blueprint = buildLocalFlowchartBlueprint(prompt);
    }
    const objects = layoutFlowchartObjects(blueprint, centerX, centerY, startZ);
    return {
      action: 'flowchart',
      engineUsed,
      fallbackNotice,
      summaryText: `Generated "${blueprint.title}" with ${blueprint.steps.length} workflow steps.`,
      objects,
    };
  }

  if (req.action === 'summarize') {
    const snippets = extractBoardTextSnippets(boardObjects, req.selectedIds);
    let blueprint: SummaryBlueprint | null = null;
    if (snippets.length > 0) {
      const ext = await tryExternal(
        'Return strict JSON: {"title":"string","overview":"string","themes":["string"],"actionItems":["string"]}.',
        `Summarize these whiteboard notes:\n${snippets.slice(0, 60).join('\n- ')}`
      );
      if (
        ext &&
        typeof ext === 'object' &&
        typeof (ext as SummaryBlueprint).overview === 'string' &&
        Array.isArray((ext as SummaryBlueprint).actionItems)
      ) {
        blueprint = ext as SummaryBlueprint;
      }
    }
    if (!blueprint) {
      engineUsed = 'local';
      blueprint = buildLocalSummaryBlueprint(snippets, req.prompt);
    }
    const { objects, summaryText } = layoutSummaryObjects(
      blueprint,
      boardObjects,
      centerX,
      centerY,
      startZ
    );
    return {
      action: 'summarize',
      engineUsed,
      fallbackNotice,
      summaryText,
      objects,
    };
  }

  // action === 'cluster'
  const stickiesForExt = Object.values(boardObjects)
    .filter(
      (o) =>
        o.type === 'sticky' &&
        !o.locked &&
        (!req.selectedIds || req.selectedIds.length === 0 || req.selectedIds.includes(o.id))
    )
    .map((s) => ({ id: s.id, text: s.type === 'sticky' ? s.text : '' }));

  let customClusters: Array<{ title: string; stickyIds: string[] }> | undefined;
  if (stickiesForExt.length >= 2) {
    const ext = await tryExternal(
      'Return strict JSON: {"clusters":[{"title":"Short Theme Name","stickyIds":["id1","id2"]}]}. Group every provided sticky ID into 2 to 5 coherent themes.',
      `Organize these sticky notes into themed clusters:\n${JSON.stringify(stickiesForExt.slice(0, 60))}`
    );
    if (
      ext &&
      typeof ext === 'object' &&
      Array.isArray((ext as { clusters?: unknown[] }).clusters)
    ) {
      const valid = (
        ext as { clusters: Array<{ title?: unknown; stickyIds?: unknown }> }
      ).clusters.filter(
        (c): c is { title: string; stickyIds: string[] } =>
          typeof c.title === 'string' &&
          Array.isArray(c.stickyIds) &&
          c.stickyIds.length > 0
      );
      if (valid.length > 0) customClusters = valid;
    }
  }
  if (!customClusters) {
    engineUsed = 'local';
  }

  const clustered = clusterExistingStickyNotes(
    boardObjects,
    req.selectedIds,
    customClusters
  );

  return {
    action: 'cluster',
    engineUsed,
    fallbackNotice,
    summaryText: clustered.summaryText,
    objects: [],
    patches: clustered.patches,
    newFrames: clustered.newFrames,
    clusters: clustered.clusters,
  };
}
