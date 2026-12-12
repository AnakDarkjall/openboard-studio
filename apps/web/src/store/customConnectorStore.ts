import type {
  ArrowheadKind,
  ConnectorKind,
  ConnectorLabelStyle,
  ConnectorLineStyle,
} from '@openboard/shared';
import { create } from 'zustand';

const STORAGE_KEY = 'openboard-studio:custom-connectors:v1';

export interface CustomConnectorTemplate {
  id: string;
  name: string;
  description?: string;
  builtIn?: boolean;
  connectorKind: ConnectorKind;
  lineStyle: ConnectorLineStyle;
  customDash?: number[];
  stroke: string;
  strokeWidth: number;
  startArrow: ArrowheadKind;
  endArrow: ArrowheadKind;
  animatedFlow?: boolean;
  curveStrength?: number;
  headScale?: number;
  doubleGap?: number;
  labelStyle?: ConnectorLabelStyle;
  /** Safe declarative SVG path `d` with tip at (0,0) pointing +X (e.g. "M -14 -7 L 0 0 L -14 7 L -9 0 Z") */
  customStartSvgPath?: string;
  customEndSvgPath?: string;
}

const VALID_KINDS: readonly ConnectorKind[] = [
  'straight',
  'elbow',
  'rounded-elbow',
  'curved',
  'double',
];
const VALID_LINE_STYLES: readonly ConnectorLineStyle[] = [
  'solid',
  'dashed',
  'dotted',
  'dash-dot',
  'custom',
];
const VALID_HEADS: readonly ArrowheadKind[] = [
  'none',
  'arrow',
  'filled-arrow',
  'stealth',
  'dot',
  'hollow-dot',
  'diamond',
  'hollow-diamond',
  'bar',
  'crows-foot',
];
const VALID_LABEL_STYLES: readonly ConnectorLabelStyle[] = [
  'pill',
  'solid',
  'plain',
];

/** Strict character allowlist for declarative SVG path commands (zero XSS/script risk) */
const SAFE_SVG_PATH_RE = /^[0-9MmLlHhVvCcSsQqTtAaZz\s.,+-]+$/;
const HEX_COLOR_RE = /^#[0-9a-fA-F]{3,8}$/;

export const BUILTIN_CONNECTOR_TEMPLATES: CustomConnectorTemplate[] = [
  {
    id: 'builtin-neon-flow',
    name: 'Neon Data Flow',
    description: 'Aliran data animasi melengkung dengan panah tajam',
    builtIn: true,
    connectorKind: 'curved',
    lineStyle: 'dashed',
    stroke: '#06b6d4',
    strokeWidth: 3,
    startArrow: 'dot',
    endArrow: 'stealth',
    animatedFlow: true,
    curveStrength: 1.1,
    headScale: 1.15,
    labelStyle: 'solid',
  },
  {
    id: 'builtin-erd-many',
    name: 'ERD One-to-Many',
    description: 'Relasi database 1 → Banyak (Rounded Elbow)',
    builtIn: true,
    connectorKind: 'rounded-elbow',
    lineStyle: 'solid',
    stroke: '#475569',
    strokeWidth: 2.25,
    startArrow: 'bar',
    endArrow: 'crows-foot',
    animatedFlow: false,
    curveStrength: 1,
    headScale: 1.1,
    labelStyle: 'pill',
  },
  {
    id: 'builtin-uml-dep',
    name: 'UML Dependency',
    description: 'Garis putus-putus dengan diamond berongga',
    builtIn: true,
    connectorKind: 'elbow',
    lineStyle: 'dashed',
    stroke: '#4f46e5',
    strokeWidth: 2,
    startArrow: 'hollow-diamond',
    endArrow: 'arrow',
    animatedFlow: false,
    headScale: 1.1,
    labelStyle: 'pill',
  },
  {
    id: 'builtin-double-highway',
    name: 'Double Highway',
    description: 'Jalur ganda paralel untuk alur utama / pipa penting',
    builtIn: true,
    connectorKind: 'double',
    lineStyle: 'solid',
    stroke: '#059669',
    strokeWidth: 2.5,
    startArrow: 'hollow-dot',
    endArrow: 'filled-arrow',
    doubleGap: 6,
    headScale: 1.25,
    labelStyle: 'solid',
  },
  {
    id: 'builtin-custom-svg-star',
    name: 'Custom SVG Double-Chevron',
    description: 'Contoh kode custom SVG path arrowhead + pola dash khusus',
    builtIn: true,
    connectorKind: 'curved',
    lineStyle: 'custom',
    customDash: [14, 5, 3, 5],
    stroke: '#db2777',
    strokeWidth: 2.75,
    startArrow: 'dot',
    endArrow: 'filled-arrow',
    animatedFlow: true,
    headScale: 1.25,
    customEndSvgPath: 'M -15 -7 L -6 0 L -15 7 L -11 0 Z M -8 -7 L 0 0 L -8 7 L -4 0 Z',
    labelStyle: 'solid',
  },
];

export function serializeConnectorTemplateCode(
  tpl: Omit<CustomConnectorTemplate, 'id' | 'builtIn'>
): string {
  const clean: Record<string, unknown> = {
    name: tpl.name,
    connectorKind: tpl.connectorKind,
    lineStyle: tpl.lineStyle,
    stroke: tpl.stroke,
    strokeWidth: tpl.strokeWidth,
    startArrow: tpl.startArrow,
    endArrow: tpl.endArrow,
    animatedFlow: Boolean(tpl.animatedFlow),
    curveStrength: tpl.curveStrength ?? 1,
    headScale: tpl.headScale ?? 1,
    labelStyle: tpl.labelStyle ?? 'pill',
  };
  if (tpl.lineStyle === 'custom' && tpl.customDash?.length) {
    clean.customDash = tpl.customDash;
  }
  if (tpl.connectorKind === 'double') {
    clean.doubleGap = tpl.doubleGap ?? 6;
  }
  if (tpl.customStartSvgPath?.trim()) {
    clean.customStartSvgPath = tpl.customStartSvgPath.trim();
  }
  if (tpl.customEndSvgPath?.trim()) {
    clean.customEndSvgPath = tpl.customEndSvgPath.trim();
  }
  return JSON.stringify(clean, null, 2);
}

/**
 * Safely parses & validates declarative JSON Connector Template Code (zero eval!).
 */
export function parseConnectorTemplateCode(
  code: string
):
  | { ok: true; template: Omit<CustomConnectorTemplate, 'id' | 'builtIn'> }
  | { ok: false; error: string } {
  let raw: unknown;
  try {
    raw = JSON.parse(code);
  } catch (err) {
    return {
      ok: false,
      error: `Format JSON belum valid: ${err instanceof Error ? err.message : 'cek tanda kutip & koma'}`,
    };
  }

  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
    return { ok: false, error: 'Template harus berupa objek JSON { ... }.' };
  }

  const obj = raw as Record<string, unknown>;
  const name =
    typeof obj.name === 'string' && obj.name.trim()
      ? obj.name.trim().slice(0, 48)
      : 'Custom Connector';

  const connectorKind = VALID_KINDS.includes(obj.connectorKind as ConnectorKind)
    ? (obj.connectorKind as ConnectorKind)
    : null;
  if (!connectorKind) {
    return {
      ok: false,
      error: `connectorKind harus salah satu dari: ${VALID_KINDS.join(', ')}`,
    };
  }

  const lineStyle = VALID_LINE_STYLES.includes(obj.lineStyle as ConnectorLineStyle)
    ? (obj.lineStyle as ConnectorLineStyle)
    : 'solid';

  const stroke =
    typeof obj.stroke === 'string' && HEX_COLOR_RE.test(obj.stroke.trim())
      ? obj.stroke.trim()
      : '#4f46e5';

  const strokeWidth =
    typeof obj.strokeWidth === 'number' && Number.isFinite(obj.strokeWidth)
      ? Math.max(1, Math.min(14, obj.strokeWidth))
      : 2.5;

  const startArrow = VALID_HEADS.includes(obj.startArrow as ArrowheadKind)
    ? (obj.startArrow as ArrowheadKind)
    : 'none';
  const endArrow = VALID_HEADS.includes(obj.endArrow as ArrowheadKind)
    ? (obj.endArrow as ArrowheadKind)
    : 'filled-arrow';

  const labelStyle = VALID_LABEL_STYLES.includes(obj.labelStyle as ConnectorLabelStyle)
    ? (obj.labelStyle as ConnectorLabelStyle)
    : 'pill';

  let customDash: number[] | undefined;
  if (Array.isArray(obj.customDash)) {
    const nums = obj.customDash
      .map((n) => Number(n))
      .filter((n) => Number.isFinite(n) && n > 0 && n <= 120);
    if (nums.length >= 2) customDash = nums.slice(0, 8);
  }

  const validateSvgPath = (val: unknown, label: string): string | undefined | { err: string } => {
    if (val === undefined || val === null || val === '') return undefined;
    if (typeof val !== 'string') return { err: `${label} harus berupa string SVG path.` };
    const trimmed = val.trim();
    if (trimmed.length > 600 || !SAFE_SVG_PATH_RE.test(trimmed)) {
      return {
        err: `${label} hanya boleh berisi perintah SVG path valid (M, L, C, Q, A, Z dan angka).`,
      };
    }
    return trimmed;
  };

  const startSvg = validateSvgPath(obj.customStartSvgPath, 'customStartSvgPath');
  if (typeof startSvg === 'object' && startSvg && 'err' in startSvg) {
    return { ok: false, error: startSvg.err };
  }
  const endSvg = validateSvgPath(obj.customEndSvgPath, 'customEndSvgPath');
  if (typeof endSvg === 'object' && endSvg && 'err' in endSvg) {
    return { ok: false, error: endSvg.err };
  }

  return {
    ok: true,
    template: {
      name,
      connectorKind,
      lineStyle,
      customDash,
      stroke,
      strokeWidth,
      startArrow,
      endArrow,
      animatedFlow: Boolean(obj.animatedFlow),
      curveStrength:
        typeof obj.curveStrength === 'number' && Number.isFinite(obj.curveStrength)
          ? Math.max(0.25, Math.min(2.2, obj.curveStrength))
          : 1,
      headScale:
        typeof obj.headScale === 'number' && Number.isFinite(obj.headScale)
          ? Math.max(0.5, Math.min(2.5, obj.headScale))
          : 1,
      doubleGap:
        typeof obj.doubleGap === 'number' && Number.isFinite(obj.doubleGap)
          ? Math.max(2.5, Math.min(18, obj.doubleGap))
          : 6,
      labelStyle,
      customStartSvgPath: startSvg,
      customEndSvgPath: endSvg,
    },
  };
}

function loadUserTemplates(): CustomConnectorTemplate[] {
  if (typeof window === 'undefined') return [];
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? (parsed as CustomConnectorTemplate[]) : [];
  } catch {
    return [];
  }
}

function saveUserTemplates(list: CustomConnectorTemplate[]): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(list));
  } catch {
    // Ignore storage quota errors
  }
}

interface CustomConnectorStore {
  userTemplates: CustomConnectorTemplate[];
  saveTemplate: (
    tpl: Omit<CustomConnectorTemplate, 'id' | 'builtIn'>
  ) => CustomConnectorTemplate;
  deleteTemplate: (id: string) => void;
}

export const useCustomConnectorStore = create<CustomConnectorStore>((set) => ({
  userTemplates: loadUserTemplates(),

  saveTemplate: (tpl) => {
    const created: CustomConnectorTemplate = {
      ...tpl,
      id: `conn-tpl-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 5)}`,
      builtIn: false,
    };
    set((state) => {
      const next = [created, ...state.userTemplates.slice(0, 23)];
      saveUserTemplates(next);
      return { userTemplates: next };
    });
    return created;
  },

  deleteTemplate: (id) =>
    set((state) => {
      const next = state.userTemplates.filter((t) => t.id !== id);
      saveUserTemplates(next);
      return { userTemplates: next };
    }),
}));
