import {
  computeConnectorGeometry,
  getObjectsBounds,
  isInteractiveFormatObject,
  resolveConnectorDash,
  resolveConnectorEndpoints,
  type BoardDocument,
  type BoardMetadata,
  type BoardObject,
  type ConnectorObject,
  type ImageObject,
  type InteractiveFormatObject,
  type ShapeObject,
  type TextObject,
} from '@openboard/shared';
import React, { useEffect, useMemo, useState } from 'react';
import { apiClient } from '../../api/client';
import { useDashboardStore } from '../../store/dashboardStore';
import { sanitizeCropRect } from '../../utils/imageCrop';
import { buildStarterTemplateObjects } from '../../utils/templateObjects';

const DOC_STORAGE_PREFIX = 'openboard-studio:doc:v1:';
const previewDocCache = new Map<string, Record<string, BoardObject>>();
const inFlightRequests = new Map<string, Promise<Record<string, BoardObject> | null>>();

export function clearBoardPreviewCache(): void {
  previewDocCache.clear();
  inFlightRequests.clear();
}

function readLocalBoardObjects(boardId: string): Record<string, BoardObject> | null {
  if (typeof window === 'undefined') return null;
  try {
    const raw = window.localStorage.getItem(`${DOC_STORAGE_PREFIX}${boardId}`);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<BoardDocument>;
    if (parsed && parsed.objects && typeof parsed.objects === 'object') {
      return parsed.objects;
    }
  } catch {
    // ignore corrupted local cache
  }
  return null;
}

const FORMAT_ACCENTS: Record<InteractiveFormatObject['type'], string> = {
  doc: '#4f46e5',
  table: '#10b981',
  kanban: '#0ea5e9',
  timeline: '#8b5cf6',
  matrix: '#f59e0b',
  prototype: '#ec4899',
  engage: '#d946ef',
  talktrack: '#06b6d4',
  flow_node: '#6366f1',
  browser: '#0ea5e9',
  video: '#f43f5e',
  desktop_app: '#8b5cf6',
};

function renderMiniShape(obj: ShapeObject): React.ReactNode {
  const fill = obj.fill === 'transparent' ? 'none' : obj.fill;
  const stroke = obj.strokeWidth > 0 ? obj.stroke : 'none';
  const sw = Math.max(1.5, obj.strokeWidth);
  const w = Math.max(8, obj.width);
  const h = Math.max(4, obj.height);

  let shapeEl: React.ReactNode;
  switch (obj.shapeKind) {
    case 'circle':
    case 'ellipse':
      shapeEl = (
        <ellipse
          cx={w / 2}
          cy={h / 2}
          rx={w / 2}
          ry={h / 2}
          fill={fill}
          stroke={stroke}
          strokeWidth={sw}
        />
      );
      break;
    case 'triangle':
      shapeEl = (
        <polygon
          points={`${w / 2},0 ${w},${h} 0,${h}`}
          fill={fill}
          stroke={stroke}
          strokeWidth={sw}
          strokeLinejoin="round"
        />
      );
      break;
    case 'diamond':
      shapeEl = (
        <polygon
          points={`${w / 2},0 ${w},${h / 2} ${w / 2},${h} 0,${h / 2}`}
          fill={fill}
          stroke={stroke}
          strokeWidth={sw}
          strokeLinejoin="round"
        />
      );
      break;
    case 'polygon': {
      const sides = Math.max(5, Math.min(10, obj.sides ?? 6));
      const pts: string[] = [];
      for (let i = 0; i < sides; i += 1) {
        const a = (i * 2 * Math.PI) / sides - Math.PI / 2;
        pts.push(
          `${(w / 2 + (w / 2) * Math.cos(a)).toFixed(1)},${(h / 2 + (h / 2) * Math.sin(a)).toFixed(1)}`
        );
      }
      shapeEl = (
        <polygon
          points={pts.join(' ')}
          fill={fill}
          stroke={stroke}
          strokeWidth={sw}
          strokeLinejoin="round"
        />
      );
      break;
    }
    case 'line':
    case 'arrow':
      shapeEl = (
        <g>
          <line
            x1={0}
            y1={h / 2}
            x2={w}
            y2={h / 2}
            stroke={obj.stroke}
            strokeWidth={Math.max(2.5, sw)}
            strokeLinecap="round"
          />
          {obj.shapeKind === 'arrow' && (
            <polygon
              points={`${w},${h / 2} ${Math.max(0, w - 12)},${h / 2 - 5} ${Math.max(0, w - 12)},${h / 2 + 5}`}
              fill={obj.stroke}
            />
          )}
        </g>
      );
      break;
    default:
      shapeEl = (
        <rect
          width={w}
          height={h}
          rx={obj.shapeKind === 'rounded-rectangle' ? obj.cornerRadius ?? 12 : 0}
          fill={fill}
          stroke={stroke}
          strokeWidth={sw}
        />
      );
      break;
  }

  return (
    <g
      key={obj.id}
      transform={`translate(${obj.x}, ${obj.y}) rotate(${obj.rotation})`}
      opacity={obj.opacity}
    >
      {shapeEl}
    </g>
  );
}

function renderMiniConnector(
  conn: ConnectorObject,
  objects: Record<string, BoardObject>
): React.ReactNode {
  const resolved = resolveConnectorEndpoints(conn, objects);
  const geom = computeConnectorGeometry(resolved, conn.connectorKind, {
    controlPoint: conn.controlPoint,
    curveStrength: conn.curveStrength,
  });
  const pts: string[] = [];
  for (let i = 0; i < geom.points.length - 1; i += 2) {
    pts.push(`${(geom.points[i] ?? 0).toFixed(1)},${(geom.points[i + 1] ?? 0).toFixed(1)}`);
  }
  const dash = resolveConnectorDash(conn.lineStyle, conn.strokeWidth, conn.customDash);
  const headLen = Math.max(10, conn.strokeWidth * 4);
  const a = geom.endAngle;
  const spread = Math.PI / 6;
  const lx = resolved.end.x - headLen * Math.cos(a - spread);
  const ly = resolved.end.y - headLen * Math.sin(a - spread);
  const rx = resolved.end.x - headLen * Math.cos(a + spread);
  const ry = resolved.end.y - headLen * Math.sin(a + spread);

  return (
    <g key={conn.id} opacity={conn.opacity}>
      <polyline
        points={pts.join(' ')}
        fill="none"
        stroke={conn.stroke}
        strokeWidth={Math.max(2.2, conn.strokeWidth)}
        strokeDasharray={dash?.join(' ')}
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      {conn.endArrow !== 'none' && (
        <polygon
          points={`${lx.toFixed(1)},${ly.toFixed(1)} ${resolved.end.x.toFixed(1)},${resolved.end.y.toFixed(1)} ${rx.toFixed(1)},${ry.toFixed(1)}`}
          fill={conn.stroke}
        />
      )}
    </g>
  );
}

function renderMiniText(obj: TextObject): React.ReactNode {
  const bg =
    obj.backgroundColor && obj.backgroundColor !== 'transparent'
      ? obj.backgroundColor
      : null;
  const hasBorder = (obj.borderWidth ?? 0) > 0 && obj.borderColor;
  const lines = obj.text
    .split('\n')
    .filter((l) => l.trim().length > 0)
    .slice(0, 4);

  return (
    <g
      key={obj.id}
      transform={`translate(${obj.x}, ${obj.y}) rotate(${obj.rotation})`}
      opacity={obj.opacity}
    >
      {(bg || hasBorder) && (
        <rect
          width={obj.width}
          height={Math.max(32, obj.height)}
          rx={obj.cornerRadius ?? (obj.backgroundStyle === 'pill' ? 20 : 8)}
          fill={bg ?? 'none'}
          fillOpacity={obj.backgroundOpacity ?? 1}
          stroke={hasBorder ? obj.borderColor : 'none'}
          strokeWidth={obj.borderWidth ?? 0}
        />
      )}
      {lines.map((line, i) => (
        <text
          key={i}
          x={8}
          y={8 + obj.fontSize * (i * (obj.lineHeight ?? 1.35) + 0.9)}
          fontSize={obj.fontSize}
          fontFamily={obj.fontFamily}
          fontWeight={obj.fontWeight}
          fill={obj.textColor}
        >
          {line.slice(0, 42)}
        </text>
      ))}
    </g>
  );
}

function renderMiniImage(obj: ImageObject, previewIdPrefix: string): React.ReactNode {
  const clipId = `${previewIdPrefix}-img-${obj.id.replace(/[^a-zA-Z0-9_-]/g, '')}`;
  const cropShape = obj.cropShape ?? 'rect';
  const radius =
    cropShape === 'rounded'
      ? Math.max(obj.cornerRadius ?? 8, Math.round(Math.min(obj.width, obj.height) * 0.14))
      : obj.cornerRadius ?? 8;
  const pad =
    obj.frameStyle && obj.frameStyle !== 'none' ? obj.framePadding ?? 10 : 0;
  const bg =
    obj.backgroundColor && obj.backgroundColor !== 'transparent'
      ? obj.backgroundColor
      : obj.frameStyle === 'polaroid' || obj.frameStyle === 'sticker'
        ? '#ffffff'
        : null;

  const innerW = Math.max(8, obj.width - pad * 2);
  const innerH = Math.max(8, obj.height - pad * 2);
  const natW = Math.max(1, obj.naturalWidth || Math.round(obj.width));
  const natH = Math.max(1, obj.naturalHeight || Math.round(obj.height));
  const activeCrop = obj.crop ? sanitizeCropRect(obj.crop, natW, natH) : null;

  let imgX = pad;
  let imgY = pad;
  let imgW = innerW;
  let imgH = innerH;
  if (activeCrop) {
    const sx = innerW / activeCrop.width;
    const sy = innerH / activeCrop.height;
    imgX = pad - activeCrop.x * sx;
    imgY = pad - activeCrop.y * sy;
    imgW = natW * sx;
    imgH = natH * sy;
  }

  const cx = pad + innerW / 2;
  const cy = pad + innerH / 2;
  const flipTransform =
    obj.flipX || obj.flipY
      ? `translate(${cx}, ${cy}) scale(${obj.flipX ? -1 : 1}, ${obj.flipY ? -1 : 1}) translate(${-cx}, ${-cy})`
      : undefined;

  const renderClipShape = () => {
    if (cropShape === 'circle') {
      return (
        <ellipse
          cx={pad + innerW / 2}
          cy={pad + innerH / 2}
          rx={innerW / 2}
          ry={innerH / 2}
        />
      );
    }
    if (cropShape === 'diamond') {
      return (
        <polygon
          points={`${pad + innerW / 2},${pad} ${pad + innerW},${pad + innerH / 2} ${pad + innerW / 2},${pad + innerH} ${pad},${pad + innerH / 2}`}
        />
      );
    }
    if (cropShape === 'hexagon') {
      return (
        <polygon
          points={`${pad + innerW * 0.25},${pad} ${pad + innerW * 0.75},${pad} ${pad + innerW},${pad + innerH * 0.5} ${pad + innerW * 0.75},${pad + innerH} ${pad + innerW * 0.25},${pad + innerH} ${pad},${pad + innerH * 0.5}`}
        />
      );
    }
    return (
      <rect
        x={pad}
        y={pad}
        width={innerW}
        height={innerH}
        rx={Math.max(0, radius - pad / 2)}
      />
    );
  };

  return (
    <g
      key={obj.id}
      transform={`translate(${obj.x}, ${obj.y}) rotate(${obj.rotation})`}
      opacity={obj.opacity}
    >
      <defs>
        <clipPath id={clipId}>{renderClipShape()}</clipPath>
      </defs>
      {bg && (
        <rect
          width={obj.width}
          height={obj.height}
          rx={radius}
          fill={bg}
          fillOpacity={obj.backgroundOpacity ?? 1}
        />
      )}
      <g clipPath={`url(#${clipId})`}>
        <g transform={flipTransform}>
          <image
            href={obj.src}
            x={imgX}
            y={imgY}
            width={imgW}
            height={imgH}
            preserveAspectRatio={activeCrop ? 'none' : 'xMidYMid meet'}
          />
        </g>
      </g>
      {(obj.borderWidth ?? 0) > 0 && obj.borderColor && (
        <rect
          width={obj.width}
          height={obj.height}
          rx={radius}
          fill="none"
          stroke={obj.borderColor}
          strokeWidth={obj.borderWidth}
        />
      )}
    </g>
  );
}

interface BoardLivePreviewProps {
  board: BoardMetadata;
  compact?: boolean;
}

export const BoardLivePreview: React.FC<BoardLivePreviewProps> = ({
  board,
  compact = false,
}) => {
  const backendStatus = useDashboardStore((s) => s.backendStatus);
  const cacheKey = `${board.id}:${board.updatedAt}`;

  const [objects, setObjects] = useState<Record<string, BoardObject> | null>(() => {
    const cached = previewDocCache.get(cacheKey);
    if (cached) return cached;
    const local = readLocalBoardObjects(board.id);
    if (local) return local;
    if (board.templateId !== 'blank' && board.objectCount > 0) {
      return buildStarterTemplateObjects(board.templateId);
    }
    return null;
  });

  useEffect(() => {
    const cached = previewDocCache.get(cacheKey);
    if (cached) {
      setObjects(cached);
      return;
    }

    const local = readLocalBoardObjects(board.id);
    if (local) {
      setObjects(local);
    }

    if (backendStatus !== 'connected') {
      if (!local && board.templateId !== 'blank' && board.objectCount > 0) {
        setObjects(buildStarterTemplateObjects(board.templateId));
      }
      return;
    }

    let cancelled = false;
    let promise = inFlightRequests.get(cacheKey);
    if (!promise) {
      const req = apiClient
        .getBoard(board.id)
        .then(({ document }) => {
          const objs = document?.objects ?? {};
          previewDocCache.set(cacheKey, objs);
          return objs;
        })
        .catch(() => null)
        .finally(() => {
          inFlightRequests.delete(cacheKey);
        });
      inFlightRequests.set(cacheKey, req);
      promise = req;
    }

    void promise.then((fetched) => {
      if (!cancelled && fetched) {
        setObjects(fetched);
      }
    });

    return () => {
      cancelled = true;
    };
  }, [backendStatus, board.id, board.objectCount, board.templateId, cacheKey]);

  const renderedScene = useMemo(() => {
    if (!objects) return null;
    const list = Object.values(objects).filter((o) => !o.hidden);
    if (list.length === 0) return { empty: true as const, count: 0 };

    const sorted = [...list].sort((a, b) => {
      if (a.type === 'frame' && b.type !== 'frame') return -1;
      if (a.type !== 'frame' && b.type === 'frame') return 1;
      return a.zIndex - b.zIndex;
    });

    // Limit to 120 most important elements so even 2,200-object stress boards render instantly
    const previewItems = sorted.slice(0, 120);
    const bounds = getObjectsBounds(previewItems, objects);
    if (!bounds) return { empty: true as const, count: list.length };

    const rawW = Math.max(120, bounds.maxX - bounds.minX);
    const rawH = Math.max(80, bounds.maxY - bounds.minY);
    const padX = Math.max(36, rawW * 0.12);
    const padY = Math.max(28, rawH * 0.14);

    return {
      empty: false as const,
      count: list.length,
      viewBox: `${(bounds.minX - padX).toFixed(1)} ${(bounds.minY - padY).toFixed(1)} ${(rawW + padX * 2).toFixed(1)} ${(rawH + padY * 2).toFixed(1)}`,
      items: previewItems,
    };
  }, [objects]);

  const patternId = `live-prev-grid-${board.id.replace(/[^a-zA-Z0-9_-]/g, '')}`;

  // True Empty Canvas preview
  if (!renderedScene || renderedScene.empty) {
    return (
      <div
        data-testid={`board-live-preview-${board.id}`}
        data-preview-mode="empty"
        className="relative flex h-full w-full items-center justify-center bg-slate-50/90 dark:bg-slate-950/70"
      >
        <svg viewBox="0 0 240 144" className="h-full w-full" aria-hidden="true">
          <defs>
            <pattern
              id={patternId}
              width="14"
              height="14"
              patternUnits="userSpaceOnUse"
            >
              <circle
                cx="2"
                cy="2"
                r="0.9"
                className="fill-slate-300/80 dark:fill-slate-700/80"
              />
            </pattern>
          </defs>
          <rect width="240" height="144" fill={`url(#${patternId})`} />
        </svg>
        {!compact && (
          <span className="pointer-events-none absolute rounded-full border border-slate-200/90 bg-white/90 px-2.5 py-0.5 text-[10px] font-medium text-slate-400 shadow-2xs dark:border-slate-700 dark:bg-slate-900/90">
            Blank canvas
          </span>
        )}
      </div>
    );
  }

  return (
    <div
      data-testid={`board-live-preview-${board.id}`}
      data-preview-mode="live"
      className="relative h-full w-full overflow-hidden bg-slate-50/95 dark:bg-slate-950/80"
    >
      {/* Subtle canvas dot surface behind the real project objects */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 opacity-60 [background-image:radial-gradient(#cbd5e1_1px,transparent_1px)] [background-size:12px_12px] dark:[background-image:radial-gradient(#334155_1px,transparent_1px)]"
      />
      <svg
        viewBox={renderedScene.viewBox}
        preserveAspectRatio="xMidYMid meet"
        className="relative z-10 h-full w-full transition-transform duration-300 group-hover:scale-[1.03]"
        aria-hidden="true"
      >
        {renderedScene.items.map((obj) => {
          if (obj.type === 'frame') {
            return (
              <g key={obj.id} opacity={obj.opacity}>
                <rect
                  x={obj.x}
                  y={obj.y}
                  width={obj.width}
                  height={obj.height}
                  rx={12}
                  fill={obj.fill}
                  stroke={obj.stroke}
                  strokeWidth={2}
                />
                <rect
                  x={obj.x}
                  y={obj.y - 24}
                  width={Math.min(obj.width, Math.max(76, obj.title.length * 8 + 20))}
                  height={18}
                  rx={5}
                  fill="#e2e8f0"
                />
                <text
                  x={obj.x + 8}
                  y={obj.y - 11}
                  fontSize={11}
                  fontWeight={700}
                  fill="#334155"
                >
                  {obj.title.slice(0, 24)}
                </text>
              </g>
            );
          }

          if (obj.type === 'sticky') {
            const lines = obj.text.split('\n').slice(0, 3);
            return (
              <g
                key={obj.id}
                transform={`translate(${obj.x}, ${obj.y}) rotate(${obj.rotation})`}
                opacity={obj.opacity}
              >
                <rect
                  width={obj.width}
                  height={obj.height}
                  rx={8}
                  fill={obj.fill}
                  stroke="rgba(15,23,42,0.12)"
                  strokeWidth={1.5}
                />
                {lines.map((line, i) => (
                  <text
                    key={i}
                    x={12}
                    y={26 + i * (obj.fontSize * 1.35)}
                    fontSize={obj.fontSize}
                    fill={obj.textColor}
                  >
                    {line.slice(0, 26)}
                  </text>
                ))}
              </g>
            );
          }

          if (obj.type === 'text') {
            return renderMiniText(obj);
          }

          if (obj.type === 'shape') {
            return renderMiniShape(obj);
          }

          if (obj.type === 'connector') {
            return renderMiniConnector(obj, objects ?? {});
          }

          if (obj.type === 'freehand' && obj.points.length >= 2) {
            const pts: string[] = [];
            for (let i = 0; i < obj.points.length - 1; i += 2) {
              pts.push(
                `${(obj.points[i] ?? 0).toFixed(1)},${(obj.points[i + 1] ?? 0).toFixed(1)}`
              );
            }
            return (
              <g
                key={obj.id}
                transform={`translate(${obj.x}, ${obj.y}) rotate(${obj.rotation})`}
                opacity={obj.opacity * (obj.mode === 'highlighter' ? 0.45 : 1)}
              >
                <polyline
                  points={pts.join(' ')}
                  fill="none"
                  stroke={obj.stroke}
                  strokeWidth={Math.max(2, obj.strokeWidth)}
                  strokeLinecap="round"
                  strokeLinejoin="round"
                />
              </g>
            );
          }

          if (obj.type === 'image') {
            return renderMiniImage(obj, patternId);
          }

          if (isInteractiveFormatObject(obj)) {
            const accent =
              obj.type === 'doc'
                ? obj.accentColor || FORMAT_ACCENTS.doc
                : FORMAT_ACCENTS[obj.type];
            return (
              <g
                key={obj.id}
                transform={`translate(${obj.x}, ${obj.y})`}
                opacity={obj.opacity}
              >
                <rect
                  width={obj.width}
                  height={obj.height}
                  rx={14}
                  fill="#ffffff"
                  stroke="#cbd5e1"
                  strokeWidth={2}
                />
                <rect width={obj.width} height={10} rx={5} fill={accent} />
                <text
                  x={16}
                  y={36}
                  fontSize={16}
                  fontWeight={700}
                  fill="#0f172a"
                >
                  {obj.title.slice(0, 26)}
                </text>
                <rect
                  x={16}
                  y={52}
                  width={obj.width * 0.65}
                  height={10}
                  rx={5}
                  fill="#e2e8f0"
                />
                <rect
                  x={16}
                  y={72}
                  width={obj.width * 0.48}
                  height={10}
                  rx={5}
                  fill="#f1f5f9"
                />
              </g>
            );
          }

          return null;
        })}
      </svg>

      {!compact && (
        <span
          data-testid="board-preview-count"
          className="pointer-events-none absolute right-2 bottom-2 z-20 rounded-full border border-slate-200/80 bg-white/90 px-2 py-0.5 text-[10px] font-semibold text-slate-600 shadow-2xs backdrop-blur-xs dark:border-slate-700 dark:bg-slate-900/90 dark:text-slate-300"
        >
          {renderedScene.count} objek
        </span>
      )}
    </div>
  );
};
