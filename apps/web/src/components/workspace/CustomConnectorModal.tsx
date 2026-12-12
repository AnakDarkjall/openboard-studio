import {
  computeConnectorGeometry,
  offsetPolyline,
  resolveConnectorDash,
  type ArrowheadKind,
  type ConnectorKind,
  type ConnectorLabelStyle,
  type ConnectorLineStyle,
  type ConnectorObject,
  type Point,
} from '@openboard/shared';
import {
  ArrowLeftRight,
  Check,
  Code2,
  Copy,
  Play,
  Save,
  Sliders,
  Sparkles,
  Trash2,
  Wand2,
  X,
} from 'lucide-react';
import React, { useEffect, useMemo, useState } from 'react';
import { useBoardDocumentStore } from '../../store/boardDocumentStore';
import { useCanvasStore } from '../../store/canvasStore';
import {
  BUILTIN_CONNECTOR_TEMPLATES,
  parseConnectorTemplateCode,
  serializeConnectorTemplateCode,
  useCustomConnectorStore,
  type CustomConnectorTemplate,
} from '../../store/customConnectorStore';
import { useToastStore } from '../../store/toastStore';
import { STROKE_PALETTE } from '../../utils/templateObjects';
import {
  ARROWHEAD_OPTIONS,
  CONNECTOR_LINE_STYLE_OPTIONS,
  CONNECTOR_PATH_OPTIONS,
} from './canvas/ConnectorNode';

interface CustomConnectorModalProps {
  isOpen: boolean;
  onClose: () => void;
  selectedConnector?: ConnectorObject | null;
}

type DraftTemplate = Omit<CustomConnectorTemplate, 'id' | 'builtIn'>;

const SVG_PATH_SNIPPETS: { label: string; d: string }[] = [
  {
    label: 'Double Chevron',
    d: 'M -15 -7 L -6 0 L -15 7 L -11 0 Z M -8 -7 L 0 0 L -8 7 L -4 0 Z',
  },
  {
    label: 'Star Tip',
    d: 'M 0 0 L -4 -3 L -5 -8 L -8 -3 L -14 -3 L -9 1 L -11 7 L -6 3 L -1 7 L -3 1 Z',
  },
  {
    label: 'Spearhead',
    d: 'M -16 -6 L 0 0 L -16 6 L -10 0 Z',
  },
  {
    label: 'Hook / Bolt',
    d: 'M -14 -6 L -5 -6 L -8 -1 L 0 0 L -10 7 L -7 2 L -14 2 Z',
  },
];

function renderPreviewArrowhead(
  kind: ArrowheadKind,
  tip: Point,
  angle: number,
  color: string,
  strokeWidth: number,
  headScale = 1,
  customSvgPath?: string
): React.ReactNode {
  const scale = Math.max(0.5, Math.min(2.5, headScale));
  const deg = (angle * 180) / Math.PI;

  if (customSvgPath && customSvgPath.trim()) {
    const pathScale = Math.max(0.6, (strokeWidth / 2.25) * 0.85 * scale);
    return (
      <g
        transform={`translate(${tip.x.toFixed(1)}, ${tip.y.toFixed(1)}) rotate(${deg.toFixed(1)}) scale(${pathScale.toFixed(2)})`}
      >
        <path
          d={customSvgPath.trim()}
          fill={color}
          stroke={color}
          strokeWidth={1.2}
          strokeLinejoin="round"
        />
      </g>
    );
  }

  if (kind === 'none') return null;

  const headLength = Math.max(11, strokeWidth * 4.5) * scale;
  const sw = Math.max(1.8, strokeWidth);

  if (kind === 'dot' || kind === 'hollow-dot') {
    const r = Math.max(4, strokeWidth * 1.9) * scale;
    return (
      <circle
        cx={tip.x}
        cy={tip.y}
        r={r}
        fill={kind === 'hollow-dot' ? '#ffffff' : color}
        stroke={color}
        strokeWidth={kind === 'hollow-dot' ? Math.max(2, sw) : 1}
      />
    );
  }

  if (kind === 'bar') {
    const half = headLength * 0.62;
    const perp = angle + Math.PI / 2;
    return (
      <line
        x1={tip.x - half * Math.cos(perp)}
        y1={tip.y - half * Math.sin(perp)}
        x2={tip.x + half * Math.cos(perp)}
        y2={tip.y + half * Math.sin(perp)}
        stroke={color}
        strokeWidth={Math.max(2.2, sw * 1.15)}
        strokeLinecap="round"
      />
    );
  }

  if (kind === 'diamond' || kind === 'hollow-diamond') {
    const len = headLength * 1.15;
    const halfW = headLength * 0.44;
    const cos = Math.cos(angle);
    const sin = Math.sin(angle);
    const midX = tip.x - (len / 2) * cos;
    const midY = tip.y - (len / 2) * sin;
    const tailX = tip.x - len * cos;
    const tailY = tip.y - len * sin;
    const pts = `${tip.x},${tip.y} ${midX - halfW * sin},${midY + halfW * cos} ${tailX},${tailY} ${midX + halfW * sin},${midY - halfW * cos}`;
    return (
      <polygon
        points={pts}
        fill={kind === 'hollow-diamond' ? '#ffffff' : color}
        stroke={color}
        strokeWidth={Math.max(1.8, sw)}
        strokeLinejoin="round"
      />
    );
  }

  if (kind === 'crows-foot') {
    const stemLen = headLength * 0.95;
    const baseX = tip.x - stemLen * Math.cos(angle);
    const baseY = tip.y - stemLen * Math.sin(angle);
    const lx = tip.x + headLength * 0.1 * Math.cos(angle) - headLength * 0.55 * Math.sin(angle);
    const ly = tip.y + headLength * 0.1 * Math.sin(angle) + headLength * 0.55 * Math.cos(angle);
    const rx = tip.x + headLength * 0.1 * Math.cos(angle) + headLength * 0.55 * Math.sin(angle);
    const ry = tip.y + headLength * 0.1 * Math.sin(angle) - headLength * 0.55 * Math.cos(angle);
    const barHalf = headLength * 0.36;
    const perp = angle + Math.PI / 2;
    return (
      <g>
        <polyline
          points={`${lx},${ly} ${baseX},${baseY} ${rx},${ry}`}
          fill="none"
          stroke={color}
          strokeWidth={Math.max(1.8, sw)}
          strokeLinecap="round"
          strokeLinejoin="round"
        />
        <line
          x1={baseX}
          y1={baseY}
          x2={tip.x}
          y2={tip.y}
          stroke={color}
          strokeWidth={Math.max(1.8, sw)}
          strokeLinecap="round"
        />
        <line
          x1={baseX - barHalf * Math.cos(perp)}
          y1={baseY - barHalf * Math.sin(perp)}
          x2={baseX + barHalf * Math.cos(perp)}
          y2={baseY + barHalf * Math.sin(perp)}
          stroke={color}
          strokeWidth={Math.max(1.6, sw * 0.95)}
          strokeLinecap="round"
        />
      </g>
    );
  }

  if (kind === 'stealth') {
    const spread = Math.PI / 7;
    const leftX = tip.x - headLength * 1.15 * Math.cos(angle - spread);
    const leftY = tip.y - headLength * 1.15 * Math.sin(angle - spread);
    const rightX = tip.x - headLength * 1.15 * Math.cos(angle + spread);
    const rightY = tip.y - headLength * 1.15 * Math.sin(angle + spread);
    const notchX = tip.x - headLength * 0.72 * Math.cos(angle);
    const notchY = tip.y - headLength * 0.72 * Math.sin(angle);
    return (
      <polygon
        points={`${leftX},${leftY} ${tip.x},${tip.y} ${rightX},${rightY} ${notchX},${notchY}`}
        fill={color}
        stroke={color}
        strokeWidth={1}
        strokeLinejoin="round"
      />
    );
  }

  const spread = Math.PI / 6.2;
  const leftX = tip.x - headLength * Math.cos(angle - spread);
  const leftY = tip.y - headLength * Math.sin(angle - spread);
  const rightX = tip.x - headLength * Math.cos(angle + spread);
  const rightY = tip.y - headLength * Math.sin(angle + spread);
  const pts = `${leftX},${leftY} ${tip.x},${tip.y} ${rightX},${rightY}`;

  if (kind === 'filled-arrow') {
    return (
      <polygon
        points={pts}
        fill={color}
        stroke={color}
        strokeWidth={1}
        strokeLinejoin="round"
      />
    );
  }

  return (
    <polyline
      points={pts}
      fill="none"
      stroke={color}
      strokeWidth={Math.max(2, sw)}
      strokeLinecap="round"
      strokeLinejoin="round"
    />
  );
}

function pointsToSvgString(flat: number[]): string {
  const parts: string[] = [];
  for (let i = 0; i < flat.length - 1; i += 2) {
    parts.push(`${(flat[i] ?? 0).toFixed(1)},${(flat[i + 1] ?? 0).toFixed(1)}`);
  }
  return parts.join(' ');
}

export const CustomConnectorModal: React.FC<CustomConnectorModalProps> = ({
  isOpen,
  onClose,
  selectedConnector = null,
}) => {
  const toolDefaults = useBoardDocumentStore((s) => s.toolDefaults);
  const updateToolDefaults = useBoardDocumentStore((s) => s.updateToolDefaults);
  const updateObject = useBoardDocumentStore((s) => s.updateObject);
  const setActiveTool = useCanvasStore((s) => s.setActiveTool);
  const userTemplates = useCustomConnectorStore((s) => s.userTemplates);
  const saveTemplate = useCustomConnectorStore((s) => s.saveTemplate);
  const deleteTemplate = useCustomConnectorStore((s) => s.deleteTemplate);
  const pushToast = useToastStore((s) => s.pushToast);

  const [tab, setTab] = useState<'visual' | 'code'>('visual');
  const [draft, setDraft] = useState<DraftTemplate>(() => ({
    name: 'My Custom Connector',
    connectorKind: 'curved',
    lineStyle: 'solid',
    stroke: '#4f46e5',
    strokeWidth: 2.5,
    startArrow: 'none',
    endArrow: 'filled-arrow',
    animatedFlow: false,
    curveStrength: 1,
    headScale: 1,
    doubleGap: 6,
    labelStyle: 'pill',
  }));
  const [dashInput, setDashInput] = useState('14, 5, 3, 5');
  const [codeText, setCodeText] = useState('');
  const [codeError, setCodeError] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);

  // Sync draft when modal opens
  useEffect(() => {
    if (!isOpen) return;
    const nextDraft: DraftTemplate = selectedConnector
      ? {
          name: selectedConnector.templateName || 'Custom Connector',
          connectorKind: selectedConnector.connectorKind,
          lineStyle: selectedConnector.lineStyle ?? 'solid',
          customDash: selectedConnector.customDash,
          stroke: selectedConnector.stroke,
          strokeWidth: selectedConnector.strokeWidth,
          startArrow: selectedConnector.startArrow,
          endArrow: selectedConnector.endArrow,
          animatedFlow: Boolean(selectedConnector.animatedFlow),
          curveStrength: selectedConnector.curveStrength ?? 1,
          headScale: selectedConnector.headScale ?? 1,
          doubleGap: selectedConnector.doubleGap ?? 6,
          labelStyle: selectedConnector.labelStyle ?? 'pill',
          customStartSvgPath: selectedConnector.customStartSvgPath,
          customEndSvgPath: selectedConnector.customEndSvgPath,
        }
      : {
          name: toolDefaults.connectorTemplateName || 'Custom Connector',
          connectorKind: toolDefaults.connectorKind,
          lineStyle: toolDefaults.connectorLineStyle ?? 'solid',
          customDash: toolDefaults.connectorCustomDash,
          stroke: toolDefaults.connectorStroke,
          strokeWidth: toolDefaults.connectorStrokeWidth,
          startArrow: toolDefaults.connectorStartArrow,
          endArrow: toolDefaults.connectorEndArrow,
          animatedFlow: Boolean(toolDefaults.connectorAnimatedFlow),
          curveStrength: toolDefaults.connectorCurveStrength ?? 1,
          headScale: toolDefaults.connectorHeadScale ?? 1,
          doubleGap: toolDefaults.connectorDoubleGap ?? 6,
          labelStyle: toolDefaults.connectorLabelStyle ?? 'pill',
          customStartSvgPath: toolDefaults.connectorCustomStartSvgPath,
          customEndSvgPath: toolDefaults.connectorCustomEndSvgPath,
        };
    setDraft(nextDraft);
    setDashInput(
      nextDraft.customDash?.length ? nextDraft.customDash.join(', ') : '14, 5, 3, 5'
    );
    setCodeText(serializeConnectorTemplateCode(nextDraft));
    setCodeError(null);
  }, [isOpen, selectedConnector, toolDefaults]);

  // Close on Escape
  useEffect(() => {
    if (!isOpen) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.stopPropagation();
        onClose();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [isOpen, onClose]);

  const updateDraftVisual = (patch: Partial<DraftTemplate>) => {
    setDraft((prev) => {
      const next = { ...prev, ...patch };
      setCodeText(serializeConnectorTemplateCode(next));
      setCodeError(null);
      return next;
    });
  };

  const handleLoadTemplate = (tpl: CustomConnectorTemplate) => {
    const clean: DraftTemplate = {
      name: tpl.name,
      description: tpl.description,
      connectorKind: tpl.connectorKind,
      lineStyle: tpl.lineStyle,
      customDash: tpl.customDash ? [...tpl.customDash] : undefined,
      stroke: tpl.stroke,
      strokeWidth: tpl.strokeWidth,
      startArrow: tpl.startArrow,
      endArrow: tpl.endArrow,
      animatedFlow: Boolean(tpl.animatedFlow),
      curveStrength: tpl.curveStrength ?? 1,
      headScale: tpl.headScale ?? 1,
      doubleGap: tpl.doubleGap ?? 6,
      labelStyle: tpl.labelStyle ?? 'pill',
      customStartSvgPath: tpl.customStartSvgPath,
      customEndSvgPath: tpl.customEndSvgPath,
    };
    setDraft(clean);
    setDashInput(clean.customDash?.length ? clean.customDash.join(', ') : '14, 5, 3, 5');
    setCodeText(serializeConnectorTemplateCode(clean));
    setCodeError(null);
  };

  const handleCodeChange = (nextText: string) => {
    setCodeText(nextText);
    const parsed = parseConnectorTemplateCode(nextText);
    if (parsed.ok) {
      setCodeError(null);
      setDraft(parsed.template);
      if (parsed.template.customDash?.length) {
        setDashInput(parsed.template.customDash.join(', '));
      }
    } else {
      setCodeError(parsed.error);
    }
  };

  const handleSaveToLibrary = () => {
    if (codeError) return;
    const saved = saveTemplate(draft);
    pushToast({
      title: `Template connector "${saved.name}" tersimpan di Library`,
      variant: 'success',
    });
  };

  const handleUseForTool = () => {
    if (codeError) return;
    updateToolDefaults({
      connectorKind: draft.connectorKind,
      connectorLineStyle: draft.lineStyle,
      connectorCustomDash: draft.lineStyle === 'custom' ? draft.customDash : undefined,
      connectorStroke: draft.stroke,
      connectorStrokeWidth: draft.strokeWidth,
      connectorStartArrow: draft.startArrow,
      connectorEndArrow: draft.endArrow,
      connectorAnimatedFlow: Boolean(draft.animatedFlow),
      connectorCurveStrength: draft.curveStrength ?? 1,
      connectorHeadScale: draft.headScale ?? 1,
      connectorDoubleGap: draft.doubleGap ?? 6,
      connectorLabelStyle: draft.labelStyle ?? 'pill',
      connectorCustomStartSvgPath: draft.customStartSvgPath,
      connectorCustomEndSvgPath: draft.customEndSvgPath,
      connectorTemplateName: draft.name,
    });
    setActiveTool('connector');
    pushToast({
      title: `Tool Connector memakai gaya "${draft.name}" — siap digambar!`,
      variant: 'success',
    });
    onClose();
  };

  const handleApplyToSelected = () => {
    if (!selectedConnector || codeError) return;
    updateObject(
      selectedConnector.id,
      {
        connectorKind: draft.connectorKind,
        lineStyle: draft.lineStyle,
        customDash: draft.lineStyle === 'custom' ? draft.customDash : undefined,
        stroke: draft.stroke,
        strokeWidth: draft.strokeWidth,
        startArrow: draft.startArrow,
        endArrow: draft.endArrow,
        animatedFlow: Boolean(draft.animatedFlow),
        curveStrength: draft.curveStrength ?? 1,
        headScale: draft.headScale ?? 1,
        doubleGap: draft.doubleGap ?? 6,
        labelStyle: draft.labelStyle ?? 'pill',
        customStartSvgPath: draft.customStartSvgPath,
        customEndSvgPath: draft.customEndSvgPath,
        templateName: draft.name,
      },
      { recordHistory: true }
    );
    pushToast({
      title: `Gaya "${draft.name}" diterapkan ke connector terpilih`,
      variant: 'success',
    });
    onClose();
  };

  const handleCopyCode = async () => {
    try {
      await navigator.clipboard.writeText(codeText);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1600);
    } catch {
      pushToast({ title: 'Gagal menyalin ke clipboard', variant: 'error' });
    }
  };

  // Compute live SVG preview geometry matching canvas 1:1
  const preview = useMemo(() => {
    const start: Point = { x: 88, y: 68 };
    const end: Point = { x: 352, y: 36 };
    const geom = computeConnectorGeometry(
      { start, end, startSide: 'right', endSide: 'left' },
      draft.connectorKind,
      { curveStrength: draft.curveStrength ?? 1 }
    );
    const isDouble = draft.connectorKind === 'double';
    const gap = Math.max(2.5, draft.doubleGap ?? 6);
    const rail1 = isDouble ? offsetPolyline(geom.points, gap / 2) : geom.points;
    const rail2 = isDouble ? offsetPolyline(geom.points, -gap / 2) : null;
    const baseDash = resolveConnectorDash(
      draft.lineStyle,
      draft.strokeWidth,
      draft.customDash
    );
    const effectiveDash =
      draft.animatedFlow && !baseDash
        ? [Math.max(8, draft.strokeWidth * 3.5), Math.max(6, draft.strokeWidth * 2.5)]
        : baseDash;
    return {
      start,
      end,
      geom,
      isDouble,
      rail1,
      rail2,
      effectiveDash,
    };
  }, [draft]);

  if (!isOpen) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/55 p-4 backdrop-blur-xs"
      role="dialog"
      aria-modal="true"
      aria-label="Custom Connector & Template Code Studio"
      data-testid="custom-connector-modal"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <style>{`
        @keyframes obs-connector-flow {
          from { stroke-dashoffset: 48; }
          to { stroke-dashoffset: 0; }
        }
        .obs-connector-flow-anim {
          animation: obs-connector-flow 1.3s linear infinite;
        }
      `}</style>

      <div className="flex max-h-[90vh] w-full max-w-4xl flex-col overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-2xl dark:border-slate-700 dark:bg-slate-900">
        {/* Header */}
        <div className="flex items-center justify-between border-b border-slate-200 px-5 py-3.5 dark:border-slate-800">
          <div className="flex items-center gap-2.5">
            <div className="flex h-8 w-8 items-center justify-center rounded-xl bg-indigo-600 text-white shadow-sm">
              <Wand2 className="h-4 w-4" />
            </div>
            <div>
              <h2 className="text-sm font-bold text-slate-900 dark:text-white">
                Custom Connector &amp; Code Template Studio
              </h2>
              <p className="text-[11px] text-slate-500 dark:text-slate-400">
                Desain gaya connector sendiri secara visual atau tulis langsung lewat Template Code (JSON + SVG Path)
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close Connector Studio"
            className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-700 dark:hover:bg-slate-800 dark:hover:text-slate-200"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Live Preview Banner */}
        <div className="border-b border-slate-200 bg-slate-50/90 px-5 py-3 dark:border-slate-800 dark:bg-slate-950/60">
          <div className="mb-1.5 flex items-center justify-between text-[11px]">
            <span className="font-semibold text-slate-600 dark:text-slate-300">
              Live Preview — <span className="text-indigo-600 dark:text-indigo-400">{draft.name}</span>
            </span>
            <span className="text-[10px] text-slate-400">
              {draft.connectorKind} · {draft.lineStyle}
              {draft.animatedFlow ? ' · animated' : ''}
              {draft.customEndSvgPath ? ' · custom SVG head' : ''}
            </span>
          </div>
          <div className="flex items-center justify-center rounded-xl border border-slate-200/90 bg-white py-2 dark:border-slate-800 dark:bg-slate-900">
            <svg
              viewBox="0 0 440 104"
              className="h-24 w-full max-w-[460px]"
              aria-label="Live connector preview"
            >
              {/* Start sample node */}
              <rect
                x={14}
                y={48}
                width={74}
                height={40}
                rx={10}
                fill="#eef2ff"
                stroke="#818cf8"
                strokeWidth={1.5}
              />
              <text
                x={51}
                y={72}
                textAnchor="middle"
                fontSize={11}
                fontWeight={600}
                fill="#312e81"
              >
                Node A
              </text>

              {/* End sample node */}
              <rect
                x={352}
                y={16}
                width={74}
                height={40}
                rx={10}
                fill="#ecfdf5"
                stroke="#34d399"
                strokeWidth={1.5}
              />
              <text
                x={389}
                y={40}
                textAnchor="middle"
                fontSize={11}
                fontWeight={600}
                fill="#065f46"
              >
                Node B
              </text>

              {/* Connector rail(s) */}
              <polyline
                points={pointsToSvgString(preview.rail1)}
                fill="none"
                stroke={draft.stroke}
                strokeWidth={
                  preview.isDouble
                    ? Math.max(1.5, draft.strokeWidth * 0.8)
                    : draft.strokeWidth
                }
                strokeDasharray={preview.effectiveDash?.join(' ')}
                strokeLinecap="round"
                strokeLinejoin="round"
                className={draft.animatedFlow ? 'obs-connector-flow-anim' : undefined}
              />
              {preview.isDouble && preview.rail2 && (
                <polyline
                  points={pointsToSvgString(preview.rail2)}
                  fill="none"
                  stroke={draft.stroke}
                  strokeWidth={Math.max(1.5, draft.strokeWidth * 0.8)}
                  strokeDasharray={preview.effectiveDash?.join(' ')}
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  className={draft.animatedFlow ? 'obs-connector-flow-anim' : undefined}
                />
              )}

              {/* Arrowheads */}
              {renderPreviewArrowhead(
                draft.startArrow,
                preview.start,
                preview.geom.startAngle,
                draft.stroke,
                draft.strokeWidth,
                draft.headScale,
                draft.customStartSvgPath
              )}
              {renderPreviewArrowhead(
                draft.endArrow,
                preview.end,
                preview.geom.endAngle,
                draft.stroke,
                draft.strokeWidth,
                draft.headScale,
                draft.customEndSvgPath
              )}

              {/* Sample label pill */}
              <g
                transform={`translate(${preview.geom.midpoint.x.toFixed(1)}, ${preview.geom.midpoint.y.toFixed(1)})`}
              >
                {draft.labelStyle === 'solid' ? (
                  <rect x={-30} y={-11} width={60} height={22} rx={11} fill={draft.stroke} />
                ) : draft.labelStyle === 'plain' ? (
                  <rect
                    x={-30}
                    y={-10}
                    width={60}
                    height={20}
                    rx={6}
                    fill="rgba(248, 250, 252, 0.9)"
                  />
                ) : (
                  <rect
                    x={-30}
                    y={-11}
                    width={60}
                    height={22}
                    rx={11}
                    fill="#ffffff"
                    stroke={draft.stroke}
                    strokeWidth={1.25}
                  />
                )}
                <text
                  x={0}
                  y={3.5}
                  textAnchor="middle"
                  fontSize={10}
                  fontWeight={600}
                  fill={draft.labelStyle === 'solid' ? '#ffffff' : '#1e293b'}
                >
                  Flow
                </text>
              </g>
            </svg>
          </div>
        </div>

        {/* Main 2-column body */}
        <div className="grid min-h-0 flex-1 grid-cols-1 overflow-y-auto md:grid-cols-[1fr_270px]">
          {/* Left column: Visual Builder / JSON Code Editor */}
          <div className="flex flex-col border-b border-slate-200 p-5 md:border-r md:border-b-0 dark:border-slate-800">
            <div className="mb-4 flex items-center justify-between gap-2">
              <div className="inline-flex rounded-xl bg-slate-100 p-1 dark:bg-slate-800">
                <button
                  type="button"
                  data-testid="connector-tab-visual"
                  onClick={() => setTab('visual')}
                  className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-semibold transition-colors ${
                    tab === 'visual'
                      ? 'bg-white text-indigo-600 shadow-xs dark:bg-slate-700 dark:text-indigo-300'
                      : 'text-slate-500 hover:text-slate-800 dark:text-slate-400'
                  }`}
                >
                  <Sliders className="h-3.5 w-3.5" />
                  Visual Builder
                </button>
                <button
                  type="button"
                  data-testid="connector-tab-code"
                  onClick={() => setTab('code')}
                  className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-semibold transition-colors ${
                    tab === 'code'
                      ? 'bg-white text-indigo-600 shadow-xs dark:bg-slate-700 dark:text-indigo-300'
                      : 'text-slate-500 hover:text-slate-800 dark:text-slate-400'
                  }`}
                >
                  <Code2 className="h-3.5 w-3.5" />
                  Template Code (JSON)
                </button>
              </div>
              {codeError && (
                <span className="rounded-md bg-rose-100 px-2 py-0.5 text-[10px] font-semibold text-rose-700 dark:bg-rose-500/20 dark:text-rose-300">
                  Kode belum valid
                </span>
              )}
            </div>

            {tab === 'visual' ? (
              <div className="space-y-4">
                {/* Template Name */}
                <label className="block">
                  <span className="mb-1 block text-[11px] font-semibold text-slate-600 dark:text-slate-300">
                    Nama Template Connector
                  </span>
                  <input
                    type="text"
                    data-testid="connector-template-name"
                    value={draft.name}
                    onChange={(e) => updateDraftVisual({ name: e.target.value })}
                    placeholder="mis. Neon API Stream"
                    className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-1.5 text-xs text-slate-900 outline-none focus:border-indigo-500 dark:border-slate-700 dark:bg-slate-800 dark:text-white"
                  />
                </label>

                {/* Path Kind (5 variants) */}
                <div>
                  <span className="mb-1.5 block text-[11px] font-semibold text-slate-600 dark:text-slate-300">
                    Bentuk Jalur (Path Geometry)
                  </span>
                  <div className="grid grid-cols-5 gap-1 rounded-xl bg-slate-100 p-1 dark:bg-slate-800">
                    {CONNECTOR_PATH_OPTIONS.map((opt) => (
                      <button
                        key={opt.id}
                        type="button"
                        onClick={() => updateDraftVisual({ connectorKind: opt.id as ConnectorKind })}
                        className={`rounded-lg py-1.5 text-[11px] font-medium transition-colors ${
                          draft.connectorKind === opt.id
                            ? 'bg-white text-indigo-600 shadow-xs dark:bg-slate-700 dark:text-indigo-300'
                            : 'text-slate-500 hover:text-slate-800 dark:text-slate-400'
                        }`}
                      >
                        {opt.label}
                      </button>
                    ))}
                  </div>
                </div>

                {/* Line Style (5 variants) + Animated Flow */}
                <div className="space-y-2">
                  <div className="flex items-center justify-between">
                    <span className="text-[11px] font-semibold text-slate-600 dark:text-slate-300">
                      Pola Garis (Line Style)
                    </span>
                    <button
                      type="button"
                      onClick={() =>
                        updateDraftVisual({ animatedFlow: !draft.animatedFlow })
                      }
                      className={`inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-[10px] font-semibold transition-colors ${
                        draft.animatedFlow
                          ? 'bg-cyan-500 text-white shadow-xs'
                          : 'bg-slate-100 text-slate-600 hover:bg-slate-200 dark:bg-slate-800 dark:text-slate-300'
                      }`}
                    >
                      <Play className="h-2.5 w-2.5" />
                      Animated Flow {draft.animatedFlow ? 'ON' : 'OFF'}
                    </button>
                  </div>
                  <div className="grid grid-cols-5 gap-1 rounded-xl bg-slate-100 p-1 dark:bg-slate-800">
                    {CONNECTOR_LINE_STYLE_OPTIONS.map((opt) => (
                      <button
                        key={opt.id}
                        type="button"
                        onClick={() => {
                          const patch: Partial<DraftTemplate> = {
                            lineStyle: opt.id as ConnectorLineStyle,
                          };
                          if (opt.id === 'custom' && !draft.customDash?.length) {
                            patch.customDash = [14, 5, 3, 5];
                          }
                          updateDraftVisual(patch);
                        }}
                        className={`rounded-lg py-1.5 text-[11px] font-medium transition-colors ${
                          draft.lineStyle === opt.id
                            ? 'bg-white text-indigo-600 shadow-xs dark:bg-slate-700 dark:text-indigo-300'
                            : 'text-slate-500 hover:text-slate-800 dark:text-slate-400'
                        }`}
                      >
                        {opt.label}
                      </button>
                    ))}
                  </div>

                  {draft.lineStyle === 'custom' && (
                    <label className="block">
                      <span className="mb-1 block text-[10px] text-slate-500">
                        Pola Dash Custom (angka dipisah koma, mis. <code>14, 5, 3, 5</code>)
                      </span>
                      <input
                        type="text"
                        value={dashInput}
                        onChange={(e) => {
                          setDashInput(e.target.value);
                          const nums = e.target.value
                            .split(/[,\s]+/)
                            .map((s) => Number(s.trim()))
                            .filter((n) => Number.isFinite(n) && n > 0 && n <= 120);
                          if (nums.length >= 2) {
                            updateDraftVisual({ customDash: nums.slice(0, 8) });
                          }
                        }}
                        className="font-mono-num w-full rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1 text-xs outline-none focus:border-indigo-500 dark:border-slate-700 dark:bg-slate-800"
                      />
                    </label>
                  )}
                </div>

                {/* Start & End Arrowheads + Swap */}
                <div className="grid grid-cols-[1fr_auto_1fr] items-end gap-2">
                  <label className="block">
                    <span className="mb-1 block text-[11px] font-semibold text-slate-600 dark:text-slate-300">
                      Ujung Awal (Start)
                    </span>
                    <select
                      aria-label="Template start arrowhead"
                      value={draft.startArrow}
                      onChange={(e) =>
                        updateDraftVisual({ startArrow: e.target.value as ArrowheadKind })
                      }
                      className="w-full rounded-xl border border-slate-200 bg-slate-50 px-2.5 py-1.5 text-xs dark:border-slate-700 dark:bg-slate-800"
                    >
                      {ARROWHEAD_OPTIONS.map((opt) => (
                        <option key={opt.id} value={opt.id}>
                          {opt.label}
                        </option>
                      ))}
                    </select>
                  </label>

                  <button
                    type="button"
                    title="Tukar ujung Start & End"
                    onClick={() =>
                      updateDraftVisual({
                        startArrow: draft.endArrow,
                        endArrow: draft.startArrow,
                        customStartSvgPath: draft.customEndSvgPath,
                        customEndSvgPath: draft.customStartSvgPath,
                      })
                    }
                    className="mb-0.5 inline-flex h-8 w-8 items-center justify-center rounded-xl border border-slate-200 bg-slate-50 text-slate-600 hover:bg-indigo-50 hover:text-indigo-600 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300"
                  >
                    <ArrowLeftRight className="h-3.5 w-3.5" />
                  </button>

                  <label className="block">
                    <span className="mb-1 block text-[11px] font-semibold text-slate-600 dark:text-slate-300">
                      Ujung Akhir (End)
                    </span>
                    <select
                      aria-label="Template end arrowhead"
                      value={draft.endArrow}
                      onChange={(e) =>
                        updateDraftVisual({ endArrow: e.target.value as ArrowheadKind })
                      }
                      className="w-full rounded-xl border border-slate-200 bg-slate-50 px-2.5 py-1.5 text-xs dark:border-slate-700 dark:bg-slate-800"
                    >
                      {ARROWHEAD_OPTIONS.map((opt) => (
                        <option key={opt.id} value={opt.id}>
                          {opt.label}
                        </option>
                      ))}
                    </select>
                  </label>
                </div>

                {/* Color, Thickness, Head Scale, Curve/Double Gap, Label Style */}
                <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                  <div>
                    <span className="mb-1.5 block text-[11px] font-semibold text-slate-600 dark:text-slate-300">
                      Warna Garis
                    </span>
                    <div className="flex flex-wrap items-center gap-1.5">
                      {STROKE_PALETTE.map((c) => (
                        <button
                          key={c}
                          type="button"
                          onClick={() => updateDraftVisual({ stroke: c })}
                          className={`h-5 w-5 rounded-full border ${
                            draft.stroke.toLowerCase() === c.toLowerCase()
                              ? 'scale-110 ring-2 ring-indigo-500'
                              : 'border-slate-300'
                          }`}
                          style={{ backgroundColor: c }}
                        />
                      ))}
                      <input
                        type="color"
                        aria-label="Custom connector stroke color"
                        value={draft.stroke}
                        onChange={(e) => updateDraftVisual({ stroke: e.target.value })}
                        className="h-6 w-7 cursor-pointer rounded border border-slate-300 bg-transparent"
                      />
                    </div>
                  </div>

                  <div>
                    <span className="mb-1.5 block text-[11px] font-semibold text-slate-600 dark:text-slate-300">
                      Gaya Badge Label
                    </span>
                    <div className="grid grid-cols-3 gap-1 rounded-xl bg-slate-100 p-0.5 dark:bg-slate-800">
                      {(['pill', 'solid', 'plain'] as ConnectorLabelStyle[]).map((ls) => (
                        <button
                          key={ls}
                          type="button"
                          onClick={() => updateDraftVisual({ labelStyle: ls })}
                          className={`rounded-lg py-1 text-[11px] font-medium capitalize ${
                            (draft.labelStyle ?? 'pill') === ls
                              ? 'bg-white text-indigo-600 shadow-xs dark:bg-slate-700 dark:text-indigo-300'
                              : 'text-slate-500'
                          }`}
                        >
                          {ls}
                        </button>
                      ))}
                    </div>
                  </div>
                </div>

                <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
                  <label className="block">
                    <div className="mb-0.5 flex justify-between text-[11px] text-slate-500">
                      <span>Ketebalan</span>
                      <span className="font-mono-num">{draft.strokeWidth}px</span>
                    </div>
                    <input
                      type="range"
                      min={1}
                      max={10}
                      step={0.5}
                      value={draft.strokeWidth}
                      onChange={(e) =>
                        updateDraftVisual({ strokeWidth: Number(e.target.value) })
                      }
                      className="h-1.5 w-full accent-indigo-600"
                    />
                  </label>
                  <label className="block">
                    <div className="mb-0.5 flex justify-between text-[11px] text-slate-500">
                      <span>Ukuran Panah</span>
                      <span className="font-mono-num">{(draft.headScale ?? 1).toFixed(2)}x</span>
                    </div>
                    <input
                      type="range"
                      min={0.6}
                      max={2.2}
                      step={0.05}
                      value={draft.headScale ?? 1}
                      onChange={(e) =>
                        updateDraftVisual({ headScale: Number(e.target.value) })
                      }
                      className="h-1.5 w-full accent-indigo-600"
                    />
                  </label>
                  {draft.connectorKind === 'double' ? (
                    <label className="block">
                      <div className="mb-0.5 flex justify-between text-[11px] text-slate-500">
                        <span>Jarak Rel</span>
                        <span className="font-mono-num">{draft.doubleGap ?? 6}px</span>
                      </div>
                      <input
                        type="range"
                        min={3}
                        max={16}
                        step={1}
                        value={draft.doubleGap ?? 6}
                        onChange={(e) =>
                          updateDraftVisual({ doubleGap: Number(e.target.value) })
                        }
                        className="h-1.5 w-full accent-indigo-600"
                      />
                    </label>
                  ) : (
                    <label className="block">
                      <div className="mb-0.5 flex justify-between text-[11px] text-slate-500">
                        <span>Kelengkungan</span>
                        <span className="font-mono-num">
                          {(draft.curveStrength ?? 1).toFixed(1)}
                        </span>
                      </div>
                      <input
                        type="range"
                        min={0.3}
                        max={2}
                        step={0.1}
                        value={draft.curveStrength ?? 1}
                        onChange={(e) =>
                          updateDraftVisual({ curveStrength: Number(e.target.value) })
                        }
                        className="h-1.5 w-full accent-indigo-600"
                      />
                    </label>
                  )}
                </div>

                {/* Custom SVG Arrowhead Path */}
                <div className="space-y-2 rounded-xl border border-indigo-200/70 bg-indigo-50/40 p-3 dark:border-indigo-500/25 dark:bg-indigo-500/10">
                  <div className="flex items-center justify-between">
                    <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-indigo-900 dark:text-indigo-200">
                      <Sparkles className="h-3.5 w-3.5 text-indigo-500" />
                      Custom SVG Path Ujung Panah (Opsional)
                    </span>
                    {(draft.customStartSvgPath || draft.customEndSvgPath) && (
                      <button
                        type="button"
                        onClick={() =>
                          updateDraftVisual({
                            customStartSvgPath: undefined,
                            customEndSvgPath: undefined,
                          })
                        }
                        className="text-[10px] font-semibold text-rose-600 hover:underline dark:text-rose-400"
                      >
                        Reset SVG
                      </button>
                    )}
                  </div>
                  <p className="text-[10px] text-slate-500 dark:text-slate-400">
                    Koordinat ujung panah ada di <code>(0, 0)</code> mengarah ke kanan (<code>+X</code>). Klik contoh cepat di bawah atau tulis sendiri:
                  </p>
                  <div className="flex flex-wrap gap-1">
                    {SVG_PATH_SNIPPETS.map((sn) => (
                      <button
                        key={sn.label}
                        type="button"
                        onClick={() => updateDraftVisual({ customEndSvgPath: sn.d })}
                        className="rounded-md border border-indigo-200 bg-white px-2 py-0.5 text-[10px] font-medium text-indigo-700 hover:bg-indigo-100 dark:border-indigo-500/40 dark:bg-slate-900 dark:text-indigo-300"
                      >
                        + {sn.label}
                      </button>
                    ))}
                  </div>
                  <input
                    type="text"
                    aria-label="Custom End SVG path"
                    placeholder="End SVG d (mis. M -15 -7 L 0 0 L -15 7 L -10 0 Z)"
                    value={draft.customEndSvgPath ?? ''}
                    onChange={(e) =>
                      updateDraftVisual({
                        customEndSvgPath: e.target.value.trim() ? e.target.value : undefined,
                      })
                    }
                    className="font-mono-num w-full rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-[11px] outline-none focus:border-indigo-500 dark:border-slate-700 dark:bg-slate-900"
                  />
                </div>
              </div>
            ) : (
              /* Code / JSON Template Editor Tab */
              <div className="flex flex-1 flex-col space-y-2.5">
                <div className="rounded-xl border border-slate-200 bg-slate-50 p-2.5 text-[11px] text-slate-600 dark:border-slate-700 dark:bg-slate-800/70 dark:text-slate-300">
                  <div className="mb-1 flex items-center justify-between">
                    <span className="font-semibold text-slate-800 dark:text-slate-100">
                      Schema Template Code (JSON Aman, Real-Time)
                    </span>
                    <button
                      type="button"
                      onClick={handleCopyCode}
                      className="inline-flex items-center gap-1 rounded-md border border-slate-200 bg-white px-2 py-0.5 text-[10px] font-semibold text-slate-700 hover:bg-slate-100 dark:border-slate-600 dark:bg-slate-900 dark:text-slate-200"
                    >
                      {copied ? (
                        <>
                          <Check className="h-3 w-3 text-emerald-500" />
                          Tersalin
                        </>
                      ) : (
                        <>
                          <Copy className="h-3 w-3" />
                          Salin JSON
                        </>
                      )}
                    </button>
                  </div>
                  <p className="text-[10px] leading-relaxed text-slate-500 dark:text-slate-400">
                    <code>connectorKind</code>: straight | elbow | rounded-elbow | curved | double ·{' '}
                    <code>lineStyle</code>: solid | dashed | dotted | dash-dot | custom ·{' '}
                    <code>startArrow/endArrow</code>: none | filled-arrow | arrow | stealth | dot | hollow-dot | diamond | hollow-diamond | bar | crows-foot ·{' '}
                    <code>customEndSvgPath</code>: SVG path <code>d</code>
                  </p>
                </div>

                <textarea
                  data-testid="connector-code-editor"
                  aria-label="Connector template JSON code editor"
                  spellCheck={false}
                  value={codeText}
                  onChange={(e) => handleCodeChange(e.target.value)}
                  rows={14}
                  className="font-mono-num min-h-[260px] w-full flex-1 resize-y rounded-xl border border-slate-300 bg-slate-950 p-3 text-xs leading-relaxed text-emerald-300 outline-none focus:border-indigo-500 dark:border-slate-700"
                />

                {codeError && (
                  <div
                    role="alert"
                    data-testid="connector-code-error"
                    className="rounded-xl border border-rose-200 bg-rose-50 px-3 py-2 text-[11px] font-medium text-rose-700 dark:border-rose-500/30 dark:bg-rose-500/15 dark:text-rose-300"
                  >
                    {codeError}
                  </div>
                )}
              </div>
            )}
          </div>

          {/* Right column: Starter & Saved Template Library */}
          <div className="flex flex-col space-y-4 bg-slate-50/70 p-4 dark:bg-slate-950/40">
            <div>
              <h3 className="mb-2 text-[11px] font-bold tracking-wide text-slate-500 uppercase dark:text-slate-400">
                My Connectors ({userTemplates.length})
              </h3>
              {userTemplates.length === 0 ? (
                <p className="rounded-xl border border-dashed border-slate-300 p-3 text-[11px] text-slate-400 dark:border-slate-700">
                  Belum ada template tersimpan. Klik <strong>Simpan ke Library</strong> untuk menyimpan gaya connector buatanmu.
                </p>
              ) : (
                <div className="space-y-1.5">
                  {userTemplates.map((tpl) => (
                    <div
                      key={tpl.id}
                      data-testid={`saved-connector-item-${tpl.id}`}
                      className="flex items-center justify-between gap-1.5 rounded-xl border border-slate-200 bg-white px-2.5 py-2 dark:border-slate-800 dark:bg-slate-900"
                    >
                      <button
                        type="button"
                        onClick={() => handleLoadTemplate(tpl)}
                        className="min-w-0 flex-1 text-left"
                      >
                        <div className="flex items-center gap-1.5">
                          <span
                            className="h-2.5 w-2.5 shrink-0 rounded-full"
                            style={{ backgroundColor: tpl.stroke }}
                          />
                          <span className="truncate text-xs font-semibold text-slate-800 dark:text-slate-100">
                            {tpl.name}
                          </span>
                        </div>
                        <span className="block truncate text-[10px] text-slate-400">
                          {tpl.connectorKind} · {tpl.lineStyle}
                          {tpl.animatedFlow ? ' · flow' : ''}
                        </span>
                      </button>
                      <button
                        type="button"
                        aria-label={`Delete template ${tpl.name}`}
                        onClick={() => deleteTemplate(tpl.id)}
                        className="rounded-lg p-1 text-slate-400 hover:bg-rose-50 hover:text-rose-500 dark:hover:bg-rose-500/15"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  ))}
                </div>
              )}
            </div>

            <div>
              <h3 className="mb-2 text-[11px] font-bold tracking-wide text-slate-500 uppercase dark:text-slate-400">
                Template Bawaan (Klik untuk Remix)
              </h3>
              <div className="space-y-1.5">
                {BUILTIN_CONNECTOR_TEMPLATES.map((tpl) => (
                  <button
                    key={tpl.id}
                    type="button"
                    data-testid={`builtin-connector-${tpl.id}`}
                    onClick={() => handleLoadTemplate(tpl)}
                    className="w-full rounded-xl border border-slate-200 bg-white px-2.5 py-2 text-left transition-colors hover:border-indigo-400 hover:bg-indigo-50/40 dark:border-slate-800 dark:bg-slate-900 dark:hover:border-indigo-500/50"
                  >
                    <div className="flex items-center gap-1.5">
                      <span
                        className="h-2.5 w-2.5 shrink-0 rounded-full"
                        style={{ backgroundColor: tpl.stroke }}
                      />
                      <span className="truncate text-xs font-semibold text-slate-800 dark:text-slate-100">
                        {tpl.name}
                      </span>
                    </div>
                    {tpl.description && (
                      <p className="mt-0.5 line-clamp-2 text-[10px] text-slate-500 dark:text-slate-400">
                        {tpl.description}
                      </p>
                    )}
                  </button>
                ))}
              </div>
            </div>
          </div>
        </div>

        {/* Footer Actions */}
        <div className="flex flex-wrap items-center justify-between gap-2 border-t border-slate-200 bg-slate-50 px-5 py-3 dark:border-slate-800 dark:bg-slate-900/90">
          <button
            type="button"
            disabled={Boolean(codeError)}
            data-testid="save-connector-template-btn"
            onClick={handleSaveToLibrary}
            className="inline-flex items-center gap-1.5 rounded-xl border border-slate-300 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-100 disabled:opacity-45 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700"
          >
            <Save className="h-3.5 w-3.5" />
            Simpan ke Library
          </button>

          <div className="flex flex-wrap items-center gap-2">
            {selectedConnector && (
              <button
                type="button"
                disabled={Boolean(codeError)}
                data-testid="apply-selected-connector-btn"
                onClick={handleApplyToSelected}
                className="inline-flex items-center gap-1.5 rounded-xl border border-indigo-300 bg-indigo-50 px-3 py-1.5 text-xs font-semibold text-indigo-700 hover:bg-indigo-100 disabled:opacity-45 dark:border-indigo-500/40 dark:bg-indigo-500/20 dark:text-indigo-200"
              >
                Terapkan ke Connector Terpilih
              </button>
            )}
            <button
              type="button"
              disabled={Boolean(codeError)}
              data-testid="use-connector-tool-btn"
              onClick={handleUseForTool}
              className="inline-flex items-center gap-1.5 rounded-xl bg-indigo-600 px-3.5 py-1.5 text-xs font-semibold text-white shadow-xs hover:bg-indigo-700 disabled:opacity-45"
            >
              <Wand2 className="h-3.5 w-3.5" />
              Pakai untuk Tool Connector
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
