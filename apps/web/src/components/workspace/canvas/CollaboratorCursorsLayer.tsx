import {
  getObjectBounds,
  type BoardObject,
  type CollaboratorPresence,
  type ViewportState,
} from '@openboard/shared';
import React from 'react';
import { Group, Layer, Line, Rect, Text } from 'react-konva';

interface CollaboratorCursorsLayerProps {
  peers: CollaboratorPresence[];
  objects: Record<string, BoardObject>;
  viewport: ViewportState;
}

export const CollaboratorCursorsLayer: React.FC<CollaboratorCursorsLayerProps> =
  React.memo(({ peers, objects, viewport }) => {
    if (peers.length === 0) return null;

    const invScale = 1 / Math.max(0.25, viewport.scale);

    return (
      <Layer
        x={viewport.x}
        y={viewport.y}
        scaleX={viewport.scale}
        scaleY={viewport.scale}
        listening={false}
      >
        {/* Subtle colored selection rings for objects selected by remote peers */}
        {peers.map((peer) =>
          peer.selectedIds.map((objId) => {
            const obj = objects[objId];
            if (!obj || obj.type === 'connector') return null;
            const b = getObjectBounds(obj, objects);
            return (
              <Rect
                key={`peer-sel-${peer.clientId}-${objId}`}
                x={b.minX - 4 * invScale}
                y={b.minY - 4 * invScale}
                width={b.maxX - b.minX + 8 * invScale}
                height={b.maxY - b.minY + 8 * invScale}
                stroke={peer.color}
                strokeWidth={2 * invScale}
                dash={[6 * invScale, 4 * invScale]}
                cornerRadius={6 * invScale}
                listening={false}
              />
            );
          })
        )}

        {/* Live Collaborator Pointer Arrows & Name Badges */}
        {peers.map((peer) => {
          if (!peer.cursor) return null;
          const label = peer.isGuest ? `${peer.name} (Guest)` : peer.name;
          const pillW = Math.max(54, label.length * 6.8 + 16);

          return (
            <Group
              key={`cursor-${peer.clientId}`}
              x={peer.cursor.x}
              y={peer.cursor.y}
              scaleX={invScale}
              scaleY={invScale}
              listening={false}
            >
              {/* Crisp pointer chevron */}
              <Line
                points={[0, 0, 0, 17, 4.5, 13.5, 8.5, 20, 11.5, 18.5, 7.5, 12, 13.5, 11.5]}
                closed
                fill={peer.color}
                stroke="#ffffff"
                strokeWidth={1.5}
                lineJoin="round"
                shadowColor="#0f172a"
                shadowBlur={6}
                shadowOpacity={0.22}
                shadowOffsetY={2}
              />
              {/* Floating name tag */}
              <Group x={14} y={15}>
                <Rect
                  width={pillW}
                  height={22}
                  cornerRadius={11}
                  fill={peer.color}
                  shadowColor="#0f172a"
                  shadowBlur={6}
                  shadowOpacity={0.18}
                  shadowOffsetY={2}
                />
                <Text
                  x={8}
                  y={5}
                  text={label}
                  fontSize={11}
                  fontFamily="Inter, sans-serif"
                  fontStyle="600"
                  fill="#ffffff"
                />
              </Group>
            </Group>
          );
        })}
      </Layer>
    );
  });

CollaboratorCursorsLayer.displayName = 'CollaboratorCursorsLayer';
