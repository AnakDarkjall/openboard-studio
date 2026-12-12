import type { BoardObject, FlowOutputFormat, FrameObject } from './objects';

export type AiProviderMode =
  | 'local'
  | 'gemini'
  | 'openrouter'
  | 'groq'
  | 'deepseek'
  | 'openai'
  | 'anthropic'
  | 'ollama'
  | 'openai-compatible';

export type AiActionType =
  | 'mindmap'
  | 'stickies'
  | 'summarize'
  | 'flowchart'
  | 'cluster';

export interface AiProviderOverride {
  mode: AiProviderMode;
  baseUrl?: string;
  model?: string;
  apiKey?: string;
}

export interface AiStatusInfo {
  enabled: boolean;
  defaultProvider: AiProviderMode;
  configuredModel: string;
  externalEndpointConfigured: boolean;
  supportedActions: AiActionType[];
}

export interface AiGenerateRequest {
  action: AiActionType;
  prompt?: string;
  centerX?: number;
  centerY?: number;
  selectedIds?: string[];
  providerOverride?: AiProviderOverride;
}

export interface AiClusterGroupSummary {
  frameTitle: string;
  stickyIds: string[];
  color: string;
}

export interface AiGenerateResponse {
  action: AiActionType;
  engineUsed: AiProviderMode;
  fallbackNotice?: string;
  summaryText?: string;
  /** Newly created objects to add onto the board (mindmap, stickies, flowchart, summarize) */
  objects: BoardObject[];
  /** Existing object patches for non-destructive reorganization (cluster) */
  patches?: Record<string, Partial<BoardObject>>;
  /** Newly created container frames when clustering stickies */
  newFrames?: FrameObject[];
  /** Human-readable cluster summary */
  clusters?: AiClusterGroupSummary[];
}

export interface FlowExecuteRequest {
  stepTitle?: string;
  prompt: string;
  outputFormat: FlowOutputFormat;
  upstreamContext?: string[];
  anchorX: number;
  anchorY: number;
  providerOverride?: AiProviderOverride;
}

export interface FlowExecuteResponse {
  outputFormat: FlowOutputFormat;
  engineUsed: AiProviderMode;
  fallbackNotice?: string;
  summaryText: string;
  objects: BoardObject[];
}

export type DocumentVisualStyle =
  | 'radial-mindmap'
  | 'tree-mindmap'
  | 'visual-summary'
  | 'study-cards';

export type DocumentSummaryDepth = 'brief' | 'standard' | 'detailed';

export interface DocumentOutlineBranch {
  label: string;
  summary?: string;
  children: string[];
}

export interface DocumentOutlineBlueprint {
  title: string;
  overview: string;
  keyTakeaways: string[];
  actionItems: string[];
  branches: DocumentOutlineBranch[];
}

export interface ParsedDocumentPreview {
  fileName: string;
  fileKind: 'pdf' | 'docx' | 'md' | 'txt' | 'text' | 'canvas-doc';
  pageCount?: number;
  wordCount: number;
  charCount: number;
  truncated: boolean;
  extractedText: string;
  warning?: string;
  detectedOutline: DocumentOutlineBlueprint;
}

export interface DocumentVisualizeRequest {
  title?: string;
  text: string;
  style: DocumentVisualStyle;
  depth?: DocumentSummaryDepth;
  centerX?: number;
  centerY?: number;
  providerOverride?: AiProviderOverride;
  prebuiltOutline?: DocumentOutlineBlueprint;
}

export interface DocumentVisualizeResponse {
  style: DocumentVisualStyle;
  engineUsed: AiProviderMode;
  fallbackNotice?: string;
  summaryText: string;
  outline: DocumentOutlineBlueprint;
  objects: BoardObject[];
}
