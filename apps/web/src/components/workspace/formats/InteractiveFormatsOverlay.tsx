import type { InteractiveFormatObject, ViewportState } from '@openboard/shared';
import React, { useMemo } from 'react';
import { BrowserFormatWidget } from './BrowserFormatWidget';
import { DesktopAppFormatWidget } from './DesktopAppFormatWidget';
import { DocFormatWidget } from './DocFormatWidget';
import { EngageFormatWidget } from './EngageFormatWidget';
import { FlowNodeFormatWidget } from './FlowNodeFormatWidget';
import { KanbanFormatWidget } from './KanbanFormatWidget';
import { MatrixFormatWidget } from './MatrixFormatWidget';
import { PrototypeFormatWidget } from './PrototypeFormatWidget';
import { TableFormatWidget } from './TableFormatWidget';
import { TalktrackFormatWidget } from './TalktrackFormatWidget';
import { TimelineFormatWidget } from './TimelineFormatWidget';
import { VideoFormatWidget } from './VideoFormatWidget';

interface InteractiveFormatsOverlayProps {
  objects: InteractiveFormatObject[];
  viewport: ViewportState;
  selectedIds: string[];
  canEdit: boolean;
  interactive: boolean;
  dockInteractive?: boolean;
}

export const InteractiveFormatsOverlay: React.FC<
  InteractiveFormatsOverlayProps
> = ({
  objects,
  viewport,
  selectedIds,
  canEdit,
  interactive,
  dockInteractive = true,
}) => {
  const sorted = useMemo(
    () => [...objects].sort((a, b) => a.zIndex - b.zIndex),
    [objects]
  );

  // At extreme zoom-out (< 0.15), defer undocked formats to lightweight Konva backing cards,
  // while keeping pinned/docked browsers visible at crisp 100% scale.
  const renderList = useMemo(
    () =>
      viewport.scale < 0.15
        ? sorted.filter(
            (obj) =>
              (obj.type === 'browser' || obj.type === 'desktop_app') &&
              Boolean(obj.dockSide)
          )
        : sorted,
    [sorted, viewport.scale]
  );

  if (renderList.length === 0) {
    return null;
  }

  return (
    <div
      data-testid="interactive-formats-overlay"
      className="pointer-events-none absolute inset-0 overflow-hidden"
    >
      {renderList.map((obj) => {
        const isSelected = selectedIds.includes(obj.id);
        switch (obj.type) {
          case 'doc':
            return (
              <DocFormatWidget
                key={obj.id}
                object={obj}
                viewport={viewport}
                isSelected={isSelected}
                canEdit={canEdit}
                interactive={interactive}
              />
            );
          case 'table':
            return (
              <TableFormatWidget
                key={obj.id}
                object={obj}
                viewport={viewport}
                isSelected={isSelected}
                canEdit={canEdit}
                interactive={interactive}
              />
            );
          case 'kanban':
            return (
              <KanbanFormatWidget
                key={obj.id}
                object={obj}
                viewport={viewport}
                isSelected={isSelected}
                canEdit={canEdit}
                interactive={interactive}
              />
            );
          case 'timeline':
            return (
              <TimelineFormatWidget
                key={obj.id}
                object={obj}
                viewport={viewport}
                isSelected={isSelected}
                canEdit={canEdit}
                interactive={interactive}
              />
            );
          case 'matrix':
            return (
              <MatrixFormatWidget
                key={obj.id}
                object={obj}
                viewport={viewport}
                isSelected={isSelected}
                canEdit={canEdit}
                interactive={interactive}
              />
            );
          case 'prototype':
            return (
              <PrototypeFormatWidget
                key={obj.id}
                object={obj}
                viewport={viewport}
                isSelected={isSelected}
                canEdit={canEdit}
                interactive={interactive}
              />
            );
          case 'engage':
            return (
              <EngageFormatWidget
                key={obj.id}
                object={obj}
                viewport={viewport}
                isSelected={isSelected}
                canEdit={canEdit}
                interactive={interactive}
              />
            );
          case 'talktrack':
            return (
              <TalktrackFormatWidget
                key={obj.id}
                object={obj}
                viewport={viewport}
                isSelected={isSelected}
                canEdit={canEdit}
                interactive={interactive}
              />
            );
          case 'flow_node':
            return (
              <FlowNodeFormatWidget
                key={obj.id}
                object={obj}
                viewport={viewport}
                isSelected={isSelected}
                canEdit={canEdit}
                interactive={interactive}
              />
            );
          case 'browser':
            return (
              <BrowserFormatWidget
                key={obj.id}
                object={obj}
                viewport={viewport}
                isSelected={isSelected}
                canEdit={canEdit}
                interactive={obj.dockSide ? dockInteractive : interactive}
              />
            );
          case 'video':
            return (
              <VideoFormatWidget
                key={obj.id}
                object={obj}
                viewport={viewport}
                isSelected={isSelected}
                canEdit={canEdit}
                interactive={interactive}
              />
            );
          case 'desktop_app':
            return (
              <DesktopAppFormatWidget
                key={obj.id}
                object={obj}
                viewport={viewport}
                isSelected={isSelected}
                canEdit={canEdit}
                interactive={obj.dockSide ? dockInteractive : interactive}
              />
            );
        }
      })}
    </div>
  );
};
