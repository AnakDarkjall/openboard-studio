import {
  computeConnectorGeometry,
  offsetPolyline,
  resolveConnectorDash,
  resolveConnectorEndpoints,
  type ArrowheadKind,
  type BoardObject,
  type ConnectorKind,
  type ConnectorLineStyle,
  type ConnectorObject,
  type Point,
} from '@openboard/shared';
import type Konva from 'konva';
import React, { useEffect, useRef, useState } from 'react';
import { Circle, Group, Line, Path, Rect, Text } from 'react-konva';

export const ARROWHEAD_OPTIONS: { id: ArrowheadKind; label: string }[] = [
  { id: 'none', label: 'No Head' },
  { id: 'filled-arrow', label: 'Filled Arrow' },
  { id: 'arrow', label: 'Open Arrow' },
  { id: 'stealth', label: 'Stealth Arrow' },
  { id: 'dot', label: 'Filled Dot' },
  { id: 'hollow-dot', label: 'Hollow Circle' },
  { id: 'diamond', label: 'Filled Diamond' },
  { id: 'hollow-diamond', label: 'Hollow Diamond' },
  { id: 'bar', label: 'Bar / Stop (|)' },
  { id: 'crows-foot', label: "Crow's Foot (ERD)" },
];

export const CONNECTOR_PATH_OPTIONS: { id: ConnectorKind; label: string }[] = [
  { id: 'straight', label: 'Straight' },
  { id: 'elbow', label: 'Elbow' },
  { id: 'rounded-elbow', label: 'Rounded' },
  { id: 'curved', label: 'Curved' },
  { id: 'double', label: 'Double' },
];

export const CONNECTOR_LINE_STYLE_OPTIONS: {
  id: ConnectorLineStyle;
  label: string;
}[] = [
  { id: 'solid', label: 'Solid' },
  { id: 'dashed', label: 'Dashed' },
  { id: 'dotted', label: 'Dotted' },
  { id: 'dash-dot', label: 'Dash-Dot' },
  { id: 'custom', label: 'Custom' },
];

const ArrowheadShape: React.FC<{
  kind: ArrowheadKind;
  tip: Point;
  angle: number;
  color: string;
  strokeWidth: number;
  headScale?: number;
  customSvgPath?: string;
  isDark?: boolean;
}> = ({
  kind,
  tip,
  angle,
  color,
  strokeWidth,
  headScale = 1,
  customSvgPath,
  isDark = false,
}) => {
  const scale = Math.max(0.5, Math.min(2.5, headScale));
  const deg = (angle * 180) / Math.PI;
  const bgFill = isDark ? '#0f172a' : '#ffffff';

  // Custom user-coded SVG path arrowhead (tip at 0,0 pointing +X)
  if (customSvgPath && customSvgPath.trim().length > 0) {
    const pathScale = Math.max(0.6, (strokeWidth / 2.25) * 0.85 * scale);
    return (
      <Path
        x={tip.x}
        y={tip.y}
        rotation={deg}
        scaleX={pathScale}
        scaleY={pathScale}
        data={customSvgPath.trim()}
        fill={color}
        stroke={color}
        strokeWidth={1.2}
        lineJoin="round"
        listening={false}
      />
    );
  }

  if (kind === 'none') return null;

  const headLength = Math.max(11, strokeWidth * 4.5) * scale;
  const sw = Math.max(1.8, strokeWidth);

  if (kind === 'dot' || kind === 'hollow-dot') {
    const r = Math.max(4, strokeWidth * 1.9) * scale;
    return (
      <Circle
        x={tip.x}
        y={tip.y}
        radius={r}
        fill={kind === 'hollow-dot' ? bgFill : color}
        stroke={color}
        strokeWidth={kind === 'hollow-dot' ? Math.max(2, sw) : 1}
        listening={false}
      />
    );
  }

  if (kind === 'bar') {
    const half = headLength * 0.62;
    const perp = angle + Math.PI / 2;
    return (
      <Line
        points={[
          tip.x - half * Math.cos(perp),
          tip.y - half * Math.sin(perp),
          tip.x + half * Math.cos(perp),
          tip.y + half * Math.sin(perp),
        ]}
        stroke={color}
        strokeWidth={Math.max(2.2, sw * 1.15)}
        lineCap="round"
        listening={false}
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
    const pLeftX = midX - halfW * sin;
    const pLeftY = midY + halfW * cos;
    const pRightX = midX + halfW * sin;
    const pRightY = midY - halfW * cos;

    return (
      <Line
        points={[tip.x, tip.y, pLeftX, pLeftY, tailX, tailY, pRightX, pRightY]}
        closed
        fill={kind === 'hollow-diamond' ? bgFill : color}
        stroke={color}
        strokeWidth={Math.max(1.8, sw)}
        lineJoin="round"
        listening={false}
      />
    );
  }

  if (kind === 'crows-foot') {
    const spread = Math.PI / 4.8;
    const stemLen = headLength * 0.95;
    const baseX = tip.x - stemLen * Math.cos(angle);
    const baseY = tip.y - stemLen * Math.sin(angle);
    const wingLen = headLength * 0.9;
    const leftX = baseX + wingLen * Math.cos(angle - spread);
    const leftY = baseY + wingLen * Math.sin(angle - spread);
    const rightX = baseX + wingLen * Math.cos(angle + spread);
    const rightY = baseY + wingLen * Math.sin(angle + spread);
    return (
      <Group listening={false}>
        <Line
          points={[leftX, leftY, baseX, baseY, rightX, rightY]}
          stroke={color}
          strokeWidth={sw}
          lineCap="round"
          lineJoin="round"
        />
        <Line
          points={[baseX, baseY, tip.x, tip.y]}
          stroke={color}
          strokeWidth={sw}
          lineCap="round"
        />
      </Group>
    );
  }

  const spread = kind === 'stealth' ? Math.PI / 7.5 : Math.PI / 6.2;
  const leftX = tip.x - headLength * Math.cos(angle - spread);
  const leftY = tip.y - headLength * Math.sin(angle - spread);
  const rightX = tip.x - headLength * Math.cos(angle + spread);
  const rightY = tip.y - headLength * Math.sin(angle + spread);

  if (kind === 'stealth') {
    const notchLen = headLength * 0.68;
    const notchX = tip.x - notchLen * Math.cos(angle);
    const notchY = tip.y - notchLen * Math.sin(angle);
    return (
      <Line
        points={[leftX, leftY, tip.x, tip.y, rightX, rightY, notchX, notchY]}
        closed
        fill={color}
        stroke={color}
        strokeWidth={1}
        lineJoin="round"
        listening={false}
      />
    );
  }

  if (kind === 'filled-arrow') {
    return (
      <Line
        points={[leftX, leftY, tip.x, tip.y, rightX, rightY]}
        closed
        fill={color}
        stroke={color}
        strokeWidth={1}
        lineJoin="round"
        listening={false}
      />
    );
  }

  return (
    <Line
      points={[leftX, leftY, tip.x, tip.y, rightX, rightY]}
      stroke={color}
      strokeWidth={Math.max(2, sw)}
      lineCap="round"
      lineJoin="round"
      listening={false}
    />
  );
};

export interface ConnectorNodeProps {
  connector: ConnectorObject;
  objects: Record<string, BoardObject>;
  isSelected: boolean;
  isEditing: boolean;
  isDark: boolean;
  onSelect: (id: string, additive: boolean) => void;
  onStartEdit: (id: string) => void;
  onContextMenuObj: (id: string, evt: PointerEvent) => void;
  onEndpointDragEnd: (
    connectorId: string,
    endKey: 'start' | 'end',
    worldPoint: Point
  ) => void;
  onControlPointDragEnd?: (
    connectorId: string,
    controlPoint: Point | null
  ) => void;
}

export const ConnectorNode: React.FC<ConnectorNodeProps> = React.memo(
  ({
    connector,
    objects,
    isSelected,
    isEditing,
    isDark,
    onSelect,
    onStartEdit,
    onContextMenuObj,
    onEndpointDragEnd,
    onControlPointDragEnd,
  }) => {
    const [liveControlPt, setLiveControlPt] = useState<Point | null>(null);
    const lineRef = useRef<Konva.Line | null>(null);
    const secondLineRef = useRef<Konva.Line | null>(null);

    const activeControl = liveControlPt ?? connector.controlPoint ?? null;
    const resolved = resolveConnectorEndpoints(connector, objects);
    const geometry = computeConnectorGeometry(resolved, connector.connectorKind, {
      controlPoint: activeControl,
      curveStrength: connector.curveStrength,
    });

    const strokeColor = isSelected ? '#4f46e5' : connector.stroke;
    const baseDash = resolveConnectorDash(
      connector.lineStyle,
      connector.strokeWidth,
      connector.customDash
    );
    const effectiveDash =
      connector.animatedFlow && !baseDash
        ? [Math.max(8, connector.strokeWidth * 3.5), Math.max(6, connector.strokeWidth * 2.5)]
        : baseDash;

    // Lightweight imperative marching-ants animation when animatedFlow is enabled
    useEffect(() => {
      if (!connector.animatedFlow) {
        lineRef.current?.dashOffset(0);
        secondLineRef.current?.dashOffset(0);
        return;
      }
      let rafId = 0;
      let offset = 0;
      let lastTs = performance.now();
      const tick = (now: number) => {
        const dt = Math.min(64, now - lastTs);
        lastTs = now;
        offset -= (dt / 1000) * 32;
        if (lineRef.current) {
          lineRef.current.dashOffset(offset);
          lineRef.current.getLayer()?.batchDraw();
        }
        if (secondLineRef.current) {
          secondLineRef.current.dashOffset(offset);
        }
        rafId = window.requestAnimationFrame(tick);
      };
      rafId = window.requestAnimationFrame(tick);
      return () => {
        window.cancelAnimationFrame(rafId);
      };
    }, [connector.animatedFlow]);

    const isDouble = connector.connectorKind === 'double';
    const doubleGap = Math.max(2.5, connector.doubleGap ?? connector.strokeWidth * 1.4 + 2);
    const rail1 = isDouble ? offsetPolyline(geometry.points, doubleGap / 2) : geometry.points;
    const rail2 = isDouble ? offsetPolyline(geometry.points, -doubleGap / 2) : null;

    const labelText = connector.label?.trim() ?? '';
    const labelW = Math.max(44, labelText.length * 7.2 + 18);
    const labelStyle = connector.labelStyle ?? 'pill';

    const commonLineEvents = {
      onMouseDown: (e: Konva.KonvaEventObject<MouseEvent>) => {
        if (e.evt.button !== 0) return;
        e.cancelBubble = true;
        const additive = e.evt.shiftKey || e.evt.metaKey || e.evt.ctrlKey;
        onSelect(connector.id, additive);
      },
      onDblClick: (e: Konva.KonvaEventObject<MouseEvent>) => {
        if (connector.locked) return;
        e.cancelBubble = true;
        onStartEdit(connector.id);
      },
      onContextMenu: (e: Konva.KonvaEventObject<PointerEvent>) => {
        e.evt.preventDefault();
        e.cancelBubble = true;
        if (!isSelected) {
          onSelect(connector.id, false);
        }
        onContextMenuObj(connector.id, e.evt);
      },
    };

    return (
      <Group opacity={connector.opacity}>
        {/* Highlight halo when selected */}
        {isSelected && (
          <Line
            points={geometry.points}
            stroke="rgba(79, 70, 229, 0.22)"
            strokeWidth={connector.strokeWidth + (isDouble ? doubleGap + 6 : 6)}
            lineCap="round"
            lineJoin="round"
            listening={false}
          />
        )}

        {/* Primary stroke (or first rail of double connector) */}
        <Line
          ref={lineRef}
          points={rail1}
          stroke={strokeColor}
          strokeWidth={isDouble ? Math.max(1.5, connector.strokeWidth * 0.8) : connector.strokeWidth}
          dash={effectiveDash}
          lineCap="round"
          lineJoin="round"
          hitStrokeWidth={18}
          perfectDrawEnabled={false}
          shadowForStrokeEnabled={false}
          {...commonLineEvents}
        />

        {/* Second parallel rail for Double connectors */}
        {isDouble && rail2 && (
          <Line
            ref={secondLineRef}
            points={rail2}
            stroke={strokeColor}
            strokeWidth={Math.max(1.5, connector.strokeWidth * 0.8)}
            dash={effectiveDash}
            lineCap="round"
            lineJoin="round"
            hitStrokeWidth={18}
            perfectDrawEnabled={false}
            shadowForStrokeEnabled={false}
            {...commonLineEvents}
          />
        )}

        {/* Start & End Arrowheads (10 built-in shapes or custom SVG path) */}
        <ArrowheadShape
          kind={connector.startArrow}
          tip={resolved.start}
          angle={geometry.startAngle}
          color={strokeColor}
          strokeWidth={connector.strokeWidth}
          headScale={connector.headScale}
          customSvgPath={connector.customStartSvgPath}
          isDark={isDark}
        />
        <ArrowheadShape
          kind={connector.endArrow}
          tip={resolved.end}
          angle={geometry.endAngle}
          color={strokeColor}
          strokeWidth={connector.strokeWidth}
          headScale={connector.headScale}
          customSvgPath={connector.customEndSvgPath}
          isDark={isDark}
        />

        {/* Optional midpoint label */}
        {!isEditing && labelText.length > 0 && (
          <Group
            x={geometry.midpoint.x}
            y={geometry.midpoint.y}
            onDblClick={(e) => {
              if (connector.locked) return;
              e.cancelBubble = true;
              onStartEdit(connector.id);
            }}
          >
            {labelStyle === 'pill' && (
              <Rect
                x={-(labelW / 2)}
                y={-12}
                width={labelW}
                height={24}
                cornerRadius={12}
                fill={isDark ? '#1e293b' : '#ffffff'}
                stroke={strokeColor}
                strokeWidth={1.25}
              />
            )}
            {labelStyle === 'solid' && (
              <Rect
                x={-(labelW / 2)}
                y={-12}
                width={labelW}
                height={24}
                cornerRadius={12}
                fill={strokeColor}
              />
            )}
            {labelStyle === 'plain' && (
              <Rect
                x={-(labelW / 2)}
                y={-11}
                width={labelW}
                height={22}
                cornerRadius={6}
                fill={isDark ? 'rgba(15, 23, 42, 0.78)' : 'rgba(248, 250, 252, 0.85)'}
              />
            )}
            <Text
              x={-(labelW / 2)}
              y={-6}
              width={labelW}
              text={labelText}
              fontSize={11}
              fontFamily="Inter, sans-serif"
              fontStyle="600"
              fill={
                labelStyle === 'solid'
                  ? '#ffffff'
                  : isDark
                    ? '#f1f5f9'
                    : '#1e293b'
              }
              align="center"
              listening={false}
            />
          </Group>
        )}

        {/* Draggable endpoint & custom bend midpoint handles when selected */}
        {isSelected && !connector.locked && (
          <>
            {/* Midpoint Bend Handle — drag to curve/reroute around obstacles, double-click to reset */}
            {onControlPointDragEnd && (
              <Circle
                x={geometry.midpoint.x}
                y={geometry.midpoint.y + (labelText ? 22 : 0)}
                radius={5.5}
                fill={activeControl ? '#06b6d4' : '#eef2ff'}
                stroke="#4f46e5"
                strokeWidth={2}
                draggable
                onMouseDown={(e) => {
                  e.cancelBubble = true;
                }}
                onDragMove={(e) => {
                  e.cancelBubble = true;
                  setLiveControlPt({
                    x: Math.round(e.target.x()),
                    y: Math.round(e.target.y() - (labelText ? 22 : 0)),
                  });
                }}
                onDragEnd={(e) => {
                  e.cancelBubble = true;
                  const nextPt = {
                    x: Math.round(e.target.x()),
                    y: Math.round(e.target.y() - (labelText ? 22 : 0)),
                  };
                  setLiveControlPt(null);
                  onControlPointDragEnd(connector.id, nextPt);
                }}
                onDblClick={(e) => {
                  e.cancelBubble = true;
                  setLiveControlPt(null);
                  onControlPointDragEnd(connector.id, null);
                }}
              />
            )}

            <Circle
              x={resolved.start.x}
              y={resolved.start.y}
              radius={6}
              fill="#ffffff"
              stroke="#4f46e5"
              strokeWidth={2}
              draggable
              onMouseDown={(e) => {
                e.cancelBubble = true;
              }}
              onDragEnd={(e) => {
                e.cancelBubble = true;
                onEndpointDragEnd(connector.id, 'start', {
                  x: e.target.x(),
                  y: e.target.y(),
                });
              }}
            />
            <Circle
              x={resolved.end.x}
              y={resolved.end.y}
              radius={6}
              fill="#ffffff"
              stroke="#4f46e5"
              strokeWidth={2}
              draggable
              onMouseDown={(e) => {
                e.cancelBubble = true;
              }}
              onDragEnd={(e) => {
                e.cancelBubble = true;
                onEndpointDragEnd(connector.id, 'end', {
                  x: e.target.x(),
                  y: e.target.y(),
                });
              }}
            />
          </>
        )}
      </Group>
    );
  }
);

ConnectorNode.displayName = 'ConnectorNode';

export const DraftConnectorPreview: React.FC<{
  start: Point;
  end: Point;
  kind: ConnectorKind;
  stroke: string;
  strokeWidth: number;
  startArrow: ArrowheadKind;
  endArrow: ArrowheadKind;
  lineStyle?: ConnectorLineStyle;
  customDash?: number[];
  headScale?: number;
  customStartSvgPath?: string;
  customEndSvgPath?: string;
}> = ({
  start,
  end,
  kind,
  stroke,
  strokeWidth,
  startArrow,
  endArrow,
  lineStyle,
  customDash,
  headScale,
  customStartSvgPath,
  customEndSvgPath,
}) => {
  const startSide =
    Math.abs(end.x - start.x) >= Math.abs(end.y - start.y)
      ? end.x >= start.x
        ? 'right'
        : 'left'
      : end.y >= start.y
        ? 'bottom'
        : 'top';
  const endSide =
    startSide === 'right'
      ? 'left'
      : startSide === 'left'
        ? 'right'
        : startSide === 'bottom'
          ? 'top'
          : 'bottom';

  const geometry = computeConnectorGeometry(
    { start, end, startSide, endSide },
    kind
  );

  const dash =
    resolveConnectorDash(lineStyle, strokeWidth, customDash) ?? [6, 4];
  const isDouble = kind === 'double';
  const gap = strokeWidth * 1.4 + 2;

  return (
    <Group opacity={0.85} listening={false}>
      <Line
        points={isDouble ? offsetPolyline(geometry.points, gap / 2) : geometry.points}
        stroke={stroke}
        strokeWidth={isDouble ? Math.max(1.5, strokeWidth * 0.8) : strokeWidth}
        dash={dash}
        lineCap="round"
        lineJoin="round"
      />
      {isDouble && (
        <Line
          points={offsetPolyline(geometry.points, -gap / 2)}
          stroke={stroke}
          strokeWidth={Math.max(1.5, strokeWidth * 0.8)}
          dash={dash}
          lineCap="round"
          lineJoin="round"
        />
      )}
      <ArrowheadShape
        kind={startArrow}
        tip={start}
        angle={geometry.startAngle}
        color={stroke}
        strokeWidth={strokeWidth}
        headScale={headScale}
        customSvgPath={customStartSvgPath}
      />
      <ArrowheadShape
        kind={endArrow}
        tip={end}
        angle={geometry.endAngle}
        color={stroke}
        strokeWidth={strokeWidth}
        headScale={headScale}
        customSvgPath={customEndSvgPath}
      />
    </Group>
  );
};
