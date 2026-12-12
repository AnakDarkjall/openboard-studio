import {
  hasMinBoardRole,
  worldToScreen,
  type ViewportState,
} from '@openboard/shared';
import { Minus, Plus, ThumbsUp } from 'lucide-react';
import React from 'react';
import { useBoardDocumentStore } from '../../../store/boardDocumentStore';
import { useCanvasStore } from '../../../store/canvasStore';
import { useCollaborationStore } from '../../../store/collaborationStore';
import { useWorkshopStore } from '../../../store/workshopStore';

interface VotingBadgesOverlayProps {
  viewport: ViewportState;
}

export const VotingBadgesOverlay: React.FC<VotingBadgesOverlayProps> = ({
  viewport,
}) => {
  const stageSize = useCanvasStore((s) => s.stageSize);
  const objects = useBoardDocumentStore((s) => s.objects);
  const activeVotingSession = useWorkshopStore((s) => s.activeVotingSession);
  const castVote = useWorkshopStore((s) => s.castVote);
  const effectiveRole = useCollaborationStore((s) => s.effectiveRole);

  if (!activeVotingSession || activeVotingSession.status !== 'active') {
    return null;
  }

  const canVote = hasMinBoardRole(effectiveRole, 'COMMENTER');
  const votesLeft = Math.max(
    0,
    activeVotingSession.votesPerUser - activeVotingSession.myTotalVotes
  );

  const voteable = Object.values(objects).filter(
    (obj) =>
      obj.type === 'sticky' ||
      obj.type === 'shape' ||
      obj.type === 'text' ||
      obj.type === 'image' ||
      obj.type === 'frame'
  );

  return (
    <div className="pointer-events-none absolute inset-0 z-20 overflow-hidden">
      {/* Live Session Banner Pill */}
      <div className="pointer-events-auto absolute top-3 left-1/2 flex -translate-x-1/2 items-center gap-2 rounded-full border border-indigo-300/90 bg-indigo-600 px-3.5 py-1.5 text-xs font-semibold text-white shadow-lg">
        <ThumbsUp className="h-3.5 w-3.5" />
        <span>{activeVotingSession.title}</span>
        <span className="font-mono-num rounded-full bg-white/20 px-2 py-0.5 text-[11px]">
          {votesLeft} / {activeVotingSession.votesPerUser} left
        </span>
      </div>

      {/* Per-Object Floating Vote Chips */}
      {voteable.map((obj) => {
        const anchor = worldToScreen(
          { x: obj.x + obj.width, y: obj.y },
          viewport
        );
        if (
          anchor.x < -40 ||
          anchor.y < -40 ||
          anchor.x > stageSize.width + 40 ||
          anchor.y > stageSize.height + 40
        ) {
          return null;
        }

        const total = activeVotingSession.tallies[obj.id] ?? 0;
        const mine = activeVotingSession.myVotes[obj.id] ?? 0;

        return (
          <div
            key={obj.id}
            onMouseDown={(e) => e.stopPropagation()}
            style={{ left: anchor.x - 6, top: anchor.y - 10 }}
            className="pointer-events-auto absolute flex -translate-x-1/2 items-center gap-0.5 rounded-full border border-indigo-200 bg-white/95 p-0.5 shadow-md backdrop-blur-xs dark:border-indigo-500/40 dark:bg-slate-900/95"
          >
            {canVote && mine > 0 && (
              <button
                type="button"
                aria-label={`Remove vote from ${obj.id}`}
                onClick={() => void castVote(obj.id, 'remove')}
                className="flex h-5 w-5 items-center justify-center rounded-full text-slate-500 hover:bg-rose-50 hover:text-rose-600 dark:hover:bg-rose-500/20"
              >
                <Minus className="h-3 w-3" />
              </button>
            )}
            <span
              className={`font-mono-num px-1.5 text-[11px] font-bold ${
                mine > 0
                  ? 'text-indigo-600 dark:text-indigo-300'
                  : 'text-slate-600 dark:text-slate-300'
              }`}
            >
              {total}
            </span>
            {canVote && (
              <button
                type="button"
                disabled={votesLeft <= 0}
                aria-label={`Vote for ${obj.id}`}
                onClick={() => void castVote(obj.id, 'add')}
                className="flex h-5 w-5 items-center justify-center rounded-full bg-indigo-600 text-white hover:bg-indigo-700 disabled:bg-slate-300 dark:disabled:bg-slate-700"
              >
                <Plus className="h-3 w-3" />
              </button>
            )}
          </div>
        );
      })}
    </div>
  );
};
