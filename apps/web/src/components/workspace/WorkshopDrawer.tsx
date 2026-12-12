import {
  findFrameContainedObjectIds,
  getObjectBounds,
  hasMinBoardRole,
  screenToWorld,
  type TemplateId,
} from '@openboard/shared';
import {
  CheckCircle2,
  Clock,
  Eye,
  EyeOff,
  Frame,
  History,
  Layers,
  LayoutTemplate,
  MessageSquare,
  Plus,
  Presentation,
  RotateCcw,
  Save,
  Sparkles,
  StopCircle,
  ThumbsUp,
  Trophy,
  X,
} from 'lucide-react';
import React, { useMemo, useState } from 'react';
import { useBoardDocumentStore } from '../../store/boardDocumentStore';
import { useCanvasStore } from '../../store/canvasStore';
import { useCollaborationStore } from '../../store/collaborationStore';
import { BOARD_TEMPLATES } from '../../store/dashboardStore';
import { useToastStore } from '../../store/toastStore';
import {
  getSearchableTextForObject,
  useWorkshopStore,
  type WorkshopDrawerTab,
} from '../../store/workshopStore';
import {
  createFrameObject,
  instantiateTemplateObjects,
} from '../../utils/templateObjects';
import { AiAssistantPanel } from './AiAssistantPanel';
import { LayersPanel } from './LayersPanel';
import { getOrderedFrames } from './PresentationOverlay';

function formatRelativeTime(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return '';
  return date.toLocaleString([], {
    month: 'short',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

const TABS: {
  id: Exclude<WorkshopDrawerTab, 'none'>;
  label: string;
  icon: React.ComponentType<{ className?: string }>;
}[] = [
  { id: 'layers', label: 'Layers', icon: Layers },
  { id: 'frames', label: 'Frames', icon: Frame },
  { id: 'comments', label: 'Comments', icon: MessageSquare },
  { id: 'voting', label: 'Voting', icon: ThumbsUp },
  { id: 'history', label: 'History', icon: History },
  { id: 'templates', label: 'Templates', icon: LayoutTemplate },
  { id: 'ai', label: 'AI Studio', icon: Sparkles },
];

export const WorkshopDrawer: React.FC = () => {
  const activeDrawer = useWorkshopStore((s) => s.activeDrawer);
  const openDrawer = useWorkshopStore((s) => s.openDrawer);
  const closeDrawer = useWorkshopStore((s) => s.closeDrawer);

  // Comments
  const comments = useWorkshopStore((s) => s.comments);
  const commentFilter = useWorkshopStore((s) => s.commentFilter);
  const showCommentPins = useWorkshopStore((s) => s.showCommentPins);
  const setCommentFilter = useWorkshopStore((s) => s.setCommentFilter);
  const toggleShowCommentPins = useWorkshopStore((s) => s.toggleShowCommentPins);
  const setActiveCommentId = useWorkshopStore((s) => s.setActiveCommentId);
  const toggleResolveComment = useWorkshopStore((s) => s.toggleResolveComment);

  // Voting
  const activeVotingSession = useWorkshopStore((s) => s.activeVotingSession);
  const votingSessions = useWorkshopStore((s) => s.votingSessions);
  const startVotingSession = useWorkshopStore((s) => s.startVotingSession);
  const closeVotingSession = useWorkshopStore((s) => s.closeVotingSession);

  // History
  const versions = useWorkshopStore((s) => s.versions);
  const isLoadingVersions = useWorkshopStore((s) => s.isLoadingVersions);
  const createVersionCheckpoint = useWorkshopStore(
    (s) => s.createVersionCheckpoint
  );
  const restoreVersion = useWorkshopStore((s) => s.restoreVersion);

  // Presentation
  const enterPresentation = useWorkshopStore((s) => s.enterPresentation);

  // Board + Canvas stores
  const objects = useBoardDocumentStore((s) => s.objects);
  const addObject = useBoardDocumentStore((s) => s.addObject);
  const addObjects = useBoardDocumentStore((s) => s.addObjects);
  const setSelection = useBoardDocumentStore((s) => s.setSelection);
  const viewport = useCanvasStore((s) => s.viewport);
  const stageSize = useCanvasStore((s) => s.stageSize);
  const fitToContent = useCanvasStore((s) => s.fitToContent);
  const centerOnWorldPoint = useCanvasStore((s) => s.centerOnWorldPoint);
  const setActiveTool = useCanvasStore((s) => s.setActiveTool);

  const effectiveRole = useCollaborationStore((s) => s.effectiveRole);
  const pushToast = useToastStore((s) => s.pushToast);

  const canEdit = hasMinBoardRole(effectiveRole, 'EDITOR');
  const canComment = hasMinBoardRole(effectiveRole, 'COMMENTER');
  const isAdmin = hasMinBoardRole(effectiveRole, 'ADMIN');

  // Form local states
  const [voteTitle, setVoteTitle] = useState('Prioritize Top Ideas');
  const [votesPerUser, setVotesPerUser] = useState(3);
  const [voteAnonymous, setVoteAnonymous] = useState(false);
  const [checkpointLabel, setCheckpointLabel] = useState('');
  const [isBusy, setIsBusy] = useState(false);

  const frames = useMemo(() => getOrderedFrames(objects), [objects]);

  const rootComments = useMemo(
    () => comments.filter((c) => c.parentId === null),
    [comments]
  );

  const filteredComments = useMemo(
    () =>
      rootComments.filter((c) => {
        if (commentFilter === 'open') return c.resolvedAt === null;
        if (commentFilter === 'resolved') return c.resolvedAt !== null;
        return true;
      }),
    [rootComments, commentFilter]
  );

  const replyCounts = useMemo(() => {
    const counts = new Map<string, number>();
    for (const c of comments) {
      if (c.parentId) {
        counts.set(c.parentId, (counts.get(c.parentId) ?? 0) + 1);
      }
    }
    return counts;
  }, [comments]);

  if (activeDrawer === 'none') return null;

  const handleAddQuickFrame = () => {
    const center = screenToWorld(
      { x: stageSize.width / 2, y: stageSize.height / 2 },
      viewport
    );
    const frame = createFrameObject({
      title: `Frame ${frames.length + 1}`,
      x: Math.round(center.x - 400),
      y: Math.round(center.y - 250),
      width: 800,
      height: 500,
    });
    addObject(frame);
    fitToContent({
      minX: frame.x,
      minY: frame.y - 32,
      maxX: frame.x + frame.width,
      maxY: frame.y + frame.height,
    });
  };

  const handleInsertTemplate = (templateId: TemplateId, name: string) => {
    if (!canEdit) return;
    const center = screenToWorld(
      { x: stageSize.width / 2, y: stageSize.height / 2 },
      viewport
    );
    const maxZ = Object.values(objects).reduce(
      (max, o) => Math.max(max, o.zIndex),
      0
    );
    const generated = instantiateTemplateObjects(
      templateId,
      center.x,
      center.y,
      maxZ + 1
    );
    if (generated.length === 0) return;
    addObjects(generated);
    pushToast({
      title: `Inserted "${name}" template`,
      description: `Added ${generated.length} objects to the canvas.`,
      variant: 'success',
    });
  };

  const focusObjectById = (objId: string) => {
    const target = objects[objId];
    if (!target) return;
    setSelection([target.id]);
    const b = getObjectBounds(target, objects);
    centerOnWorldPoint({
      x: (b.minX + b.maxX) / 2,
      y: (b.minY + b.maxY) / 2,
    });
  };

  const handleCreateVoting = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!canEdit || isBusy) return;
    setIsBusy(true);
    await startVotingSession({
      title: voteTitle.trim() || 'Team Dot Voting',
      votesPerUser,
      isAnonymous: voteAnonymous,
    });
    setIsBusy(false);
  };

  const handleSaveCheckpoint = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!canEdit || isBusy) return;
    setIsBusy(true);
    const created = await createVersionCheckpoint(checkpointLabel.trim());
    setIsBusy(false);
    if (created) {
      setCheckpointLabel('');
    }
  };

  const handleRestore = async (versionId: string) => {
    if (!isAdmin || isBusy) return;
    setIsBusy(true);
    await restoreVersion(versionId);
    setIsBusy(false);
  };

  return (
    <aside
      aria-label="Workshop panel"
      className="pointer-events-auto absolute top-3 bottom-[68px] left-[64px] z-25 flex w-[312px] flex-col overflow-hidden rounded-2xl border border-slate-200/90 bg-white/96 shadow-2xl shadow-slate-900/15 backdrop-blur-md dark:border-slate-700/80 dark:bg-slate-900/96 dark:shadow-black/50"
    >
      {/* Top Tab Strip */}
      <div className="flex items-center justify-between border-b border-slate-100 px-2 py-2 dark:border-slate-800">
        <div className="flex items-center gap-0.5">
          {TABS.map(({ id, label, icon: Icon }) => (
            <button
              key={id}
              type="button"
              onClick={() => openDrawer(id)}
              title={label}
              aria-label={label}
              aria-pressed={activeDrawer === id}
              className={`inline-flex h-8 items-center gap-1 rounded-xl px-2 text-[11px] font-semibold transition-colors ${
                activeDrawer === id
                  ? 'bg-indigo-600 text-white shadow-xs'
                  : 'text-slate-500 hover:bg-slate-100 hover:text-slate-800 dark:text-slate-400 dark:hover:bg-slate-800 dark:hover:text-slate-100'
              }`}
            >
              <Icon className="h-3.5 w-3.5" />
              {activeDrawer === id && <span>{label}</span>}
            </button>
          ))}
        </div>
        <button
          type="button"
          onClick={closeDrawer}
          aria-label="Close workshop panel"
          className="rounded-lg p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-700 dark:hover:bg-slate-800"
        >
          <X className="h-3.5 w-3.5" />
        </button>
      </div>

      {/* Tab Body */}
      <div className="flex-1 overflow-y-auto p-3.5">
        {/* LAYERS TAB (Figma-style layer hierarchy) */}
        {activeDrawer === 'layers' && <LayersPanel />}

        {/* FRAMES TAB */}
        {activeDrawer === 'frames' && (
          <div className="space-y-3">
            <div className="flex items-center justify-between">
              <span className="text-xs font-semibold text-slate-900 dark:text-slate-100">
                Board Frames ({frames.length})
              </span>
              <div className="flex items-center gap-1">
                {frames.length > 0 && (
                  <button
                    type="button"
                    onClick={() => enterPresentation(0)}
                    className="inline-flex items-center gap-1 rounded-lg bg-indigo-600 px-2.5 py-1 text-[11px] font-semibold text-white hover:bg-indigo-700"
                  >
                    <Presentation className="h-3 w-3" />
                    Present
                  </button>
                )}
                {canEdit && (
                  <button
                    type="button"
                    onClick={handleAddQuickFrame}
                    className="inline-flex items-center gap-1 rounded-lg border border-slate-200 px-2 py-1 text-[11px] font-semibold text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-200 dark:hover:bg-slate-800"
                  >
                    <Plus className="h-3 w-3" />
                    New
                  </button>
                )}
              </div>
            </div>

            {frames.length === 0 ? (
              <div className="rounded-xl border border-dashed border-slate-200 p-5 text-center dark:border-slate-700">
                <Frame className="mx-auto mb-2 h-6 w-6 text-slate-400" />
                <p className="text-xs font-semibold text-slate-700 dark:text-slate-200">
                  No frames yet
                </p>
                <p className="mt-1 text-[11px] text-slate-500 dark:text-slate-400">
                  Press <kbd className="font-mono-num">F</kbd> or click New to
                  create navigable sections and presentation slides.
                </p>
              </div>
            ) : (
              <div className="space-y-2">
                {frames.map((frame, index) => {
                  const containedCount = findFrameContainedObjectIds(
                    frame,
                    objects
                  ).length;
                  return (
                    <div
                      key={frame.id}
                      className="group flex items-center justify-between gap-2 rounded-xl border border-slate-200/80 bg-slate-50/80 p-2.5 transition-colors hover:border-indigo-300 hover:bg-indigo-50/40 dark:border-slate-800 dark:bg-slate-800/60 dark:hover:border-indigo-500/40"
                    >
                      <button
                        type="button"
                        onClick={() => {
                          setSelection([frame.id]);
                          fitToContent({
                            minX: frame.x,
                            minY: frame.y - 32,
                            maxX: frame.x + frame.width,
                            maxY: frame.y + frame.height,
                          });
                        }}
                        className="flex min-w-0 flex-1 items-center gap-2.5 text-left"
                      >
                        <span
                          className="font-mono-num flex h-7 w-7 shrink-0 items-center justify-center rounded-lg border text-[11px] font-bold text-slate-700 dark:text-slate-200"
                          style={{
                            backgroundColor: frame.fill,
                            borderColor: frame.stroke,
                          }}
                        >
                          {index + 1}
                        </span>
                        <div className="min-w-0">
                          <p className="truncate text-xs font-semibold text-slate-900 dark:text-slate-100">
                            {frame.title}
                          </p>
                          <p className="font-mono-num text-[10px] text-slate-400">
                            {Math.round(frame.width)}×{Math.round(frame.height)} ·{' '}
                            {containedCount}{' '}
                            {containedCount === 1 ? 'item' : 'items'}
                          </p>
                        </div>
                      </button>
                      <button
                        type="button"
                        onClick={() => enterPresentation(index)}
                        title="Present from this frame"
                        aria-label={`Present from ${frame.title}`}
                        className="rounded-lg p-1.5 text-slate-400 opacity-75 hover:bg-white hover:text-indigo-600 group-hover:opacity-100 dark:hover:bg-slate-700"
                      >
                        <Presentation className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        )}

        {/* COMMENTS TAB */}
        {activeDrawer === 'comments' && (
          <div className="space-y-3">
            <div className="flex items-center justify-between gap-2">
              <div className="flex rounded-lg bg-slate-100 p-0.5 dark:bg-slate-800">
                {(['open', 'resolved', 'all'] as const).map((filter) => (
                  <button
                    key={filter}
                    type="button"
                    onClick={() => setCommentFilter(filter)}
                    className={`rounded-md px-2 py-1 text-[11px] font-semibold capitalize ${
                      commentFilter === filter
                        ? 'bg-white text-indigo-600 shadow-xs dark:bg-slate-700 dark:text-indigo-300'
                        : 'text-slate-500 hover:text-slate-700 dark:text-slate-400'
                    }`}
                  >
                    {filter}
                  </button>
                ))}
              </div>
              <button
                type="button"
                onClick={toggleShowCommentPins}
                title={showCommentPins ? 'Hide pins on canvas' : 'Show pins on canvas'}
                className="inline-flex items-center gap-1 rounded-lg border border-slate-200 px-2 py-1 text-[11px] font-medium text-slate-600 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-300"
              >
                {showCommentPins ? (
                  <>
                    <Eye className="h-3 w-3" />
                    Pins
                  </>
                ) : (
                  <>
                    <EyeOff className="h-3 w-3" />
                    Hidden
                  </>
                )}
              </button>
            </div>

            {canComment && (
              <button
                type="button"
                onClick={() => setActiveTool('comment')}
                className="flex w-full items-center justify-center gap-1.5 rounded-xl border border-indigo-200 bg-indigo-50 px-3 py-1.5 text-xs font-semibold text-indigo-700 hover:bg-indigo-100 dark:border-indigo-500/30 dark:bg-indigo-500/15 dark:text-indigo-300"
              >
                <MessageSquare className="h-3.5 w-3.5" />
                Place new comment pin (C)
              </button>
            )}

            {filteredComments.length === 0 ? (
              <div className="rounded-xl border border-dashed border-slate-200 p-5 text-center dark:border-slate-700">
                <MessageSquare className="mx-auto mb-2 h-6 w-6 text-slate-400" />
                <p className="text-xs font-semibold text-slate-700 dark:text-slate-200">
                  No {commentFilter === 'all' ? '' : commentFilter} comments
                </p>
                <p className="mt-1 text-[11px] text-slate-500 dark:text-slate-400">
                  Pick the Comment tool (<kbd className="font-mono-num">C</kbd>)
                  and click anywhere on the canvas to pin feedback.
                </p>
              </div>
            ) : (
              <div className="space-y-2">
                {filteredComments.map((c) => {
                  const replies = replyCounts.get(c.id) ?? 0;
                  const isResolved = c.resolvedAt !== null;
                  return (
                    <div
                      key={c.id}
                      className="rounded-xl border border-slate-200/80 bg-slate-50/80 p-2.5 hover:border-indigo-300 dark:border-slate-800 dark:bg-slate-800/60"
                    >
                      <button
                        type="button"
                        onClick={() => {
                          centerOnWorldPoint({ x: c.worldX, y: c.worldY });
                          setActiveCommentId(c.id);
                        }}
                        className="w-full text-left"
                      >
                        <div className="flex items-center justify-between gap-2">
                          <div className="flex items-center gap-1.5">
                            <span
                              className="flex h-5 w-5 items-center justify-center rounded-full text-[9px] font-bold text-white"
                              style={{ backgroundColor: c.authorColor }}
                            >
                              {c.authorInitials}
                            </span>
                            <span className="text-xs font-semibold text-slate-900 dark:text-slate-100">
                              {c.authorName}
                            </span>
                          </div>
                          <span className="text-[10px] text-slate-400">
                            {replies > 0 ? `${replies} repl${replies === 1 ? 'y' : 'ies'}` : ''}
                          </span>
                        </div>
                        <p className="mt-1.5 line-clamp-2 text-xs text-slate-700 dark:text-slate-300">
                          {c.body}
                        </p>
                      </button>

                      <div className="mt-2 flex items-center justify-between">
                        <div className="flex flex-wrap gap-1">
                          {c.reactions.map((r) => (
                            <span
                              key={r.emoji}
                              className="rounded-full bg-white px-1.5 py-0.5 text-[10px] text-slate-600 shadow-2xs dark:bg-slate-700 dark:text-slate-200"
                            >
                              {r.emoji} {r.count}
                            </span>
                          ))}
                        </div>
                        {canComment && (
                          <button
                            type="button"
                            onClick={() =>
                              void toggleResolveComment(c.id, !isResolved)
                            }
                            className="inline-flex items-center gap-1 text-[11px] font-medium text-slate-500 hover:text-indigo-600 dark:text-slate-400"
                          >
                            {isResolved ? (
                              <>
                                <RotateCcw className="h-3 w-3" /> Reopen
                              </>
                            ) : (
                              <>
                                <CheckCircle2 className="h-3 w-3 text-emerald-600" />{' '}
                                Resolve
                              </>
                            )}
                          </button>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        )}

        {/* VOTING TAB */}
        {activeDrawer === 'voting' && (
          <div className="space-y-4">
            {activeVotingSession ? (
              <div className="space-y-3 rounded-xl border border-indigo-200 bg-indigo-50/70 p-3 dark:border-indigo-500/35 dark:bg-indigo-500/10">
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <span className="inline-flex items-center gap-1 rounded-full bg-indigo-600 px-2 py-0.5 text-[10px] font-bold text-white uppercase">
                      Live Session
                    </span>
                    <h3 className="mt-1 text-sm font-bold text-slate-900 dark:text-slate-100">
                      {activeVotingSession.title}
                    </h3>
                  </div>
                </div>
                <div className="grid grid-cols-2 gap-2 text-center">
                  <div className="rounded-lg bg-white p-2 dark:bg-slate-900">
                    <div className="font-mono-num text-lg font-bold text-indigo-600 dark:text-indigo-400">
                      {Math.max(
                        0,
                        activeVotingSession.votesPerUser -
                          activeVotingSession.myTotalVotes
                      )}
                    </div>
                    <div className="text-[10px] text-slate-500">
                      Your votes left
                    </div>
                  </div>
                  <div className="rounded-lg bg-white p-2 dark:bg-slate-900">
                    <div className="font-mono-num text-lg font-bold text-slate-900 dark:text-slate-100">
                      {activeVotingSession.totalVotes}
                    </div>
                    <div className="text-[10px] text-slate-500">
                      Total votes cast
                    </div>
                  </div>
                </div>
                <p className="text-[11px] text-slate-600 dark:text-slate-300">
                  Click the <strong>+</strong> badge on any sticky note, shape,
                  or frame on the canvas to vote.
                </p>
                {canEdit && (
                  <button
                    type="button"
                    onClick={() => void closeVotingSession()}
                    className="inline-flex w-full items-center justify-center gap-1.5 rounded-xl bg-rose-600 px-3 py-2 text-xs font-semibold text-white hover:bg-rose-700"
                  >
                    <StopCircle className="h-3.5 w-3.5" />
                    End Voting &amp; Show Results
                  </button>
                )}
              </div>
            ) : canEdit ? (
              <form
                onSubmit={handleCreateVoting}
                className="space-y-3 rounded-xl border border-slate-200 bg-slate-50/70 p-3 dark:border-slate-800 dark:bg-slate-800/50"
              >
                <div className="flex items-center gap-1.5">
                  <ThumbsUp className="h-4 w-4 text-indigo-500" />
                  <span className="text-xs font-semibold text-slate-900 dark:text-slate-100">
                    Start Dot-Voting Session
                  </span>
                </div>
                <label className="block">
                  <span className="mb-1 block text-[10px] text-slate-500">
                    Session title
                  </span>
                  <input
                    type="text"
                    aria-label="Voting session title"
                    value={voteTitle}
                    onChange={(e) => setVoteTitle(e.target.value)}
                    className="w-full rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs text-slate-900 outline-none focus:border-indigo-500 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
                  />
                </label>
                <div className="flex items-center justify-between gap-2">
                  <label className="flex items-center gap-2 text-xs text-slate-700 dark:text-slate-300">
                    <span>Votes / person:</span>
                    <input
                      type="number"
                      min={1}
                      max={20}
                      aria-label="Votes per person"
                      value={votesPerUser}
                      onChange={(e) =>
                        setVotesPerUser(
                          Math.max(1, Math.min(20, Number(e.target.value) || 1))
                        )
                      }
                      className="font-mono-num w-14 rounded-lg border border-slate-200 bg-white px-2 py-1 text-xs dark:border-slate-700 dark:bg-slate-900"
                    />
                  </label>
                  <label className="flex items-center gap-1.5 text-[11px] text-slate-600 dark:text-slate-300">
                    <input
                      type="checkbox"
                      checked={voteAnonymous}
                      onChange={(e) => setVoteAnonymous(e.target.checked)}
                      className="accent-indigo-600"
                    />
                    Anonymous
                  </label>
                </div>
                <button
                  type="submit"
                  disabled={isBusy}
                  className="w-full rounded-xl bg-indigo-600 px-3 py-2 text-xs font-semibold text-white hover:bg-indigo-700 disabled:opacity-50"
                >
                  Start Voting Session
                </button>
              </form>
            ) : (
              <p className="text-xs text-slate-500">
                No active voting session. An Editor can start one.
              </p>
            )}

            {/* Past Voting Results / Leaderboard */}
            {votingSessions.filter((s) => s.status === 'closed').length > 0 && (
              <div className="space-y-2.5">
                <div className="flex items-center gap-1.5 text-xs font-semibold text-slate-800 dark:text-slate-200">
                  <Trophy className="h-3.5 w-3.5 text-amber-500" />
                  <span>Voting Results</span>
                </div>
                {votingSessions
                  .filter((s) => s.status === 'closed')
                  .slice(0, 5)
                  .map((session) => {
                    const ranked = Object.entries(session.tallies).sort(
                      (a, b) => b[1] - a[1]
                    );
                    return (
                      <div
                        key={session.id}
                        className="space-y-2 rounded-xl border border-slate-200/80 bg-white p-2.5 dark:border-slate-800 dark:bg-slate-800/40"
                      >
                        <div className="flex items-center justify-between">
                          <span className="text-xs font-semibold text-slate-900 dark:text-slate-100">
                            {session.title}
                          </span>
                          <span className="font-mono-num text-[10px] text-slate-400">
                            {session.totalVotes} votes
                          </span>
                        </div>
                        {ranked.length === 0 ? (
                          <p className="text-[11px] text-slate-400">
                            No votes were cast.
                          </p>
                        ) : (
                          <div className="space-y-1">
                            {ranked.slice(0, 5).map(([objId, count], idx) => {
                              const obj = objects[objId];
                              const snippet = obj
                                ? getSearchableTextForObject(obj).trim() ||
                                  `${obj.type} (${obj.id.slice(0, 8)})`
                                : 'Removed object';
                              return (
                                <button
                                  key={objId}
                                  type="button"
                                  disabled={!obj}
                                  onClick={() => focusObjectById(objId)}
                                  className="flex w-full items-center justify-between gap-2 rounded-lg bg-slate-50 px-2 py-1.5 text-left text-[11px] hover:bg-indigo-50 disabled:opacity-60 dark:bg-slate-900/70 dark:hover:bg-indigo-500/15"
                                >
                                  <span className="flex min-w-0 items-center gap-1.5">
                                    <span className="font-mono-num font-bold text-amber-600 dark:text-amber-400">
                                      #{idx + 1}
                                    </span>
                                    <span className="truncate text-slate-700 dark:text-slate-200">
                                      {snippet}
                                    </span>
                                  </span>
                                  <span className="font-mono-num shrink-0 rounded-full bg-indigo-100 px-1.5 py-0.5 text-[10px] font-bold text-indigo-700 dark:bg-indigo-500/20 dark:text-indigo-300">
                                    {count}
                                  </span>
                                </button>
                              );
                            })}
                          </div>
                        )}
                      </div>
                    );
                  })}
              </div>
            )}
          </div>
        )}

        {/* VERSION HISTORY TAB */}
        {activeDrawer === 'history' && (
          <div className="space-y-3">
            {canEdit && (
              <form
                onSubmit={handleSaveCheckpoint}
                className="space-y-2 rounded-xl border border-slate-200 bg-slate-50/80 p-3 dark:border-slate-800 dark:bg-slate-800/50"
              >
                <span className="block text-xs font-semibold text-slate-900 dark:text-slate-100">
                  Save Version Checkpoint
                </span>
                <input
                  type="text"
                  aria-label="Version checkpoint label"
                  value={checkpointLabel}
                  onChange={(e) => setCheckpointLabel(e.target.value)}
                  placeholder="e.g. Before sprint workshop..."
                  className="w-full rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs text-slate-900 outline-none focus:border-indigo-500 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
                />
                <button
                  type="submit"
                  disabled={isBusy}
                  className="inline-flex w-full items-center justify-center gap-1.5 rounded-xl bg-indigo-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-indigo-700 disabled:opacity-50"
                >
                  <Save className="h-3.5 w-3.5" />
                  Create Snapshot
                </button>
              </form>
            )}

            <div className="flex items-center justify-between">
              <span className="text-xs font-semibold text-slate-800 dark:text-slate-200">
                Saved Versions ({versions.length})
              </span>
              {isLoadingVersions && (
                <span className="text-[10px] text-slate-400">Loading...</span>
              )}
            </div>

            {versions.length === 0 ? (
              <div className="rounded-xl border border-dashed border-slate-200 p-5 text-center dark:border-slate-700">
                <Clock className="mx-auto mb-2 h-6 w-6 text-slate-400" />
                <p className="text-xs font-semibold text-slate-700 dark:text-slate-200">
                  No snapshots saved yet
                </p>
                <p className="mt-1 text-[11px] text-slate-500 dark:text-slate-400">
                  Create a checkpoint above so you can safely restore the board
                  anytime.
                </p>
              </div>
            ) : (
              <div className="space-y-2">
                {versions.map((ver) => (
                  <div
                    key={ver.id}
                    className="rounded-xl border border-slate-200/80 bg-white p-2.5 dark:border-slate-800 dark:bg-slate-800/50"
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <div className="flex items-center gap-1.5">
                          <span className="font-mono-num rounded bg-indigo-50 px-1.5 py-0.5 text-[10px] font-bold text-indigo-700 dark:bg-indigo-500/20 dark:text-indigo-300">
                            v{ver.version}
                          </span>
                          <span className="truncate text-xs font-semibold text-slate-900 dark:text-slate-100">
                            {ver.label}
                          </span>
                        </div>
                        <p className="mt-1 text-[10px] text-slate-400">
                          {ver.createdByName} · {ver.objectCount}{' '}
                          {ver.objectCount === 1 ? 'object' : 'objects'} ·{' '}
                          {formatRelativeTime(ver.createdAt)}
                        </p>
                      </div>
                      {isAdmin && (
                        <button
                          type="button"
                          disabled={isBusy}
                          onClick={() => void handleRestore(ver.id)}
                          className="inline-flex shrink-0 items-center gap-1 rounded-lg border border-slate-200 px-2 py-1 text-[11px] font-semibold text-slate-700 hover:border-indigo-300 hover:bg-indigo-50 hover:text-indigo-700 disabled:opacity-50 dark:border-slate-700 dark:text-slate-200 dark:hover:bg-indigo-500/20"
                        >
                          <RotateCcw className="h-3 w-3" />
                          Restore
                        </button>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        )}

        {/* IN-BOARD TEMPLATES TAB */}
        {activeDrawer === 'templates' && (
          <div className="space-y-3">
            <div>
              <h3 className="text-xs font-semibold text-slate-900 dark:text-slate-100">
                Insert Template Into Board
              </h3>
              <p className="mt-0.5 text-[11px] text-slate-500 dark:text-slate-400">
                Drops fresh editable objects at your current viewport center.
              </p>
            </div>
            <div className="space-y-2">
              {BOARD_TEMPLATES.filter((t) => t.id !== 'blank').map((tpl) => (
                <div
                  key={tpl.id}
                  className="rounded-xl border border-slate-200/80 bg-slate-50/70 p-2.5 transition-colors hover:border-indigo-300 dark:border-slate-800 dark:bg-slate-800/50"
                >
                  <div className="flex items-center justify-between gap-2">
                    <div className="min-w-0">
                      <span
                        className="inline-block rounded-full px-1.5 py-0.5 text-[9px] font-bold text-white uppercase"
                        style={{ backgroundColor: tpl.accentColor }}
                      >
                        {tpl.category}
                      </span>
                      <p className="mt-1 text-xs font-semibold text-slate-900 dark:text-slate-100">
                        {tpl.name}
                      </p>
                    </div>
                    <button
                      type="button"
                      disabled={!canEdit}
                      onClick={() => handleInsertTemplate(tpl.id, tpl.name)}
                      className="shrink-0 rounded-lg bg-indigo-600 px-2.5 py-1.5 text-[11px] font-semibold text-white hover:bg-indigo-700 disabled:opacity-40"
                    >
                      Insert
                    </button>
                  </div>
                  <p className="mt-1 text-[11px] text-slate-500 dark:text-slate-400">
                    {tpl.description}
                  </p>
                </div>
              ))}
            </div>
          </div>
        )}

        {/* OPTIONAL AI STUDIO TAB */}
        {activeDrawer === 'ai' && <AiAssistantPanel />}
      </div>
    </aside>
  );
};
