import {
  hasMinBoardRole,
  REACTION_EMOJIS,
  worldToScreen,
  type BoardComment,
  type ViewportState,
} from '@openboard/shared';
import {
  CheckCircle2,
  MessageSquare,
  RotateCcw,
  Send,
  SmilePlus,
  Trash2,
  X,
} from 'lucide-react';
import React, { useMemo, useState } from 'react';
import { useAuthStore } from '../../../store/authStore';
import { useCanvasStore } from '../../../store/canvasStore';
import { useCollaborationStore } from '../../../store/collaborationStore';
import { useWorkshopStore } from '../../../store/workshopStore';

interface CommentPinsOverlayProps {
  viewport: ViewportState;
}

function formatShortTime(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return '';
  return date.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
}

export const CommentPinsOverlay: React.FC<CommentPinsOverlayProps> = ({
  viewport,
}) => {
  const stageSize = useCanvasStore((s) => s.stageSize);
  const setActiveTool = useCanvasStore((s) => s.setActiveTool);

  const comments = useWorkshopStore((s) => s.comments);
  const activeCommentId = useWorkshopStore((s) => s.activeCommentId);
  const draftCommentAnchor = useWorkshopStore((s) => s.draftCommentAnchor);
  const showCommentPins = useWorkshopStore((s) => s.showCommentPins);
  const commentFilter = useWorkshopStore((s) => s.commentFilter);

  const setActiveCommentId = useWorkshopStore((s) => s.setActiveCommentId);
  const cancelDraftComment = useWorkshopStore((s) => s.cancelDraftComment);
  const createComment = useWorkshopStore((s) => s.createComment);
  const toggleResolveComment = useWorkshopStore((s) => s.toggleResolveComment);
  const deleteComment = useWorkshopStore((s) => s.deleteComment);
  const toggleReaction = useWorkshopStore((s) => s.toggleReaction);

  const effectiveRole = useCollaborationStore((s) => s.effectiveRole);
  const currentUser = useAuthStore((s) => s.user);
  const canComment = hasMinBoardRole(effectiveRole, 'COMMENTER');
  const isAdmin = hasMinBoardRole(effectiveRole, 'ADMIN');

  const [draftBody, setDraftBody] = useState('');
  const [replyBody, setReplyBody] = useState('');
  const [emojiPickerForId, setEmojiPickerForId] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);

  const rootThreads = useMemo(
    () => comments.filter((c) => c.parentId === null),
    [comments]
  );

  const repliesByParent = useMemo(() => {
    const map = new Map<string, BoardComment[]>();
    for (const c of comments) {
      if (!c.parentId) continue;
      const list = map.get(c.parentId) ?? [];
      list.push(c);
      map.set(c.parentId, list);
    }
    return map;
  }, [comments]);

  const visibleRoots = useMemo(() => {
    if (!showCommentPins) return [];
    return rootThreads.filter((c) => {
      if (commentFilter === 'open') return c.resolvedAt === null;
      if (commentFilter === 'resolved') return c.resolvedAt !== null;
      return true;
    });
  }, [rootThreads, showCommentPins, commentFilter]);

  const activeThread = activeCommentId
    ? rootThreads.find((c) => c.id === activeCommentId) ?? null
    : null;

  const clampPopoverPos = (sx: number, sy: number, width = 296, height = 320) => {
    const left = Math.max(72, Math.min(stageSize.width - width - 16, sx + 18));
    const top = Math.max(16, Math.min(stageSize.height - height - 16, sy - 20));
    return { left, top };
  };

  const handleSubmitNewThread = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!draftCommentAnchor || !draftBody.trim() || isSubmitting) return;
    setIsSubmitting(true);
    const created = await createComment({
      worldX: draftCommentAnchor.worldX,
      worldY: draftCommentAnchor.worldY,
      targetObjectId: draftCommentAnchor.targetObjectId,
      body: draftBody.trim(),
    });
    setIsSubmitting(false);
    if (created) {
      setDraftBody('');
      setActiveTool('select');
    }
  };

  const handleSubmitReply = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeThread || !replyBody.trim() || isSubmitting) return;
    setIsSubmitting(true);
    const created = await createComment({
      parentId: activeThread.id,
      targetObjectId: activeThread.targetObjectId,
      worldX: activeThread.worldX,
      worldY: activeThread.worldY,
      body: replyBody.trim(),
    });
    setIsSubmitting(false);
    if (created) {
      setReplyBody('');
    }
  };

  return (
    <div className="pointer-events-none absolute inset-0 z-25 overflow-hidden">
      {/* Pinned Thread Markers */}
      {visibleRoots.map((thread) => {
        const pt = worldToScreen({ x: thread.worldX, y: thread.worldY }, viewport);
        if (
          pt.x < -40 ||
          pt.y < -40 ||
          pt.x > stageSize.width + 40 ||
          pt.y > stageSize.height + 40
        ) {
          return null;
        }
        const replies = repliesByParent.get(thread.id) ?? [];
        const isActive = activeCommentId === thread.id;
        const isResolved = thread.resolvedAt !== null;

        return (
          <button
            key={thread.id}
            type="button"
            aria-label={`Comment by ${thread.authorName}: ${thread.body}`}
            onMouseDown={(e) => e.stopPropagation()}
            onClick={(e) => {
              e.stopPropagation();
              setActiveCommentId(isActive ? null : thread.id);
              setEmojiPickerForId(null);
            }}
            style={{
              left: pt.x,
              top: pt.y,
              backgroundColor: isResolved ? '#64748b' : thread.authorColor,
            }}
            className={`pointer-events-auto absolute flex h-8 w-8 -translate-x-1/2 -translate-y-full items-center justify-center rounded-full rounded-bl-sm border-2 border-white text-[11px] font-bold text-white shadow-lg transition-transform hover:scale-110 ${
              isActive ? 'z-30 scale-115 ring-4 ring-indigo-500/35' : 'z-20'
            } ${isResolved ? 'opacity-70' : ''}`}
          >
            {isResolved ? (
              <CheckCircle2 className="h-4 w-4" />
            ) : (
              <span>{thread.authorInitials}</span>
            )}
            {replies.length > 0 && (
              <span className="font-mono-num absolute -top-1.5 -right-1.5 flex h-4 min-w-4 items-center justify-center rounded-full bg-slate-900 px-1 text-[9px] font-bold text-white shadow-xs">
                {replies.length + 1}
              </span>
            )}
          </button>
        );
      })}

      {/* New Comment Composer Popover */}
      {draftCommentAnchor && canComment && (() => {
        const pt = worldToScreen(
          { x: draftCommentAnchor.worldX, y: draftCommentAnchor.worldY },
          viewport
        );
        const pos = clampPopoverPos(pt.x, pt.y, 288, 170);
        return (
          <>
            <span
              style={{ left: pt.x, top: pt.y }}
              className="pointer-events-none absolute flex h-7 w-7 -translate-x-1/2 -translate-y-full items-center justify-center rounded-full rounded-bl-sm border-2 border-white bg-indigo-600 text-white shadow-lg"
            >
              <MessageSquare className="h-3.5 w-3.5" />
            </span>
            <form
              onSubmit={handleSubmitNewThread}
              onMouseDown={(e) => e.stopPropagation()}
              style={{ left: pos.left, top: pos.top }}
              className="pointer-events-auto absolute z-40 w-[288px] rounded-2xl border border-slate-200 bg-white p-3 shadow-2xl dark:border-slate-700 dark:bg-slate-900"
            >
              <div className="mb-2 flex items-center justify-between">
                <span className="text-xs font-semibold text-slate-900 dark:text-slate-100">
                  New Comment
                </span>
                <button
                  type="button"
                  onClick={() => {
                    cancelDraftComment();
                    setDraftBody('');
                  }}
                  aria-label="Cancel new comment"
                  className="rounded-lg p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-600 dark:hover:bg-slate-800"
                >
                  <X className="h-3.5 w-3.5" />
                </button>
              </div>
              <textarea
                autoFocus
                rows={3}
                aria-label="New comment message"
                value={draftBody}
                onChange={(e) => setDraftBody(e.target.value)}
                onKeyDown={(e) => {
                  e.stopPropagation();
                  if (e.key === 'Escape') {
                    cancelDraftComment();
                    setDraftBody('');
                  } else if (e.key === 'Enter' && !e.shiftKey) {
                    e.preventDefault();
                    void handleSubmitNewThread(e);
                  }
                }}
                placeholder="Share feedback or ask a question..."
                className="w-full resize-none rounded-xl border border-slate-200 bg-slate-50 px-2.5 py-2 text-xs text-slate-800 outline-none focus:border-indigo-500 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
              />
              <div className="mt-2 flex items-center justify-between">
                <span className="text-[10px] text-slate-400">
                  Press Enter to post
                </span>
                <button
                  type="submit"
                  disabled={!draftBody.trim() || isSubmitting}
                  className="inline-flex items-center gap-1 rounded-lg bg-indigo-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-indigo-700 disabled:opacity-50"
                >
                  <Send className="h-3 w-3" />
                  Post
                </button>
              </div>
            </form>
          </>
        );
      })()}

      {/* Active Comment Thread Popover */}
      {activeThread && (() => {
        const pt = worldToScreen(
          { x: activeThread.worldX, y: activeThread.worldY },
          viewport
        );
        const pos = clampPopoverPos(pt.x, pt.y, 316, 360);
        const replies = repliesByParent.get(activeThread.id) ?? [];
        const allMessages = [activeThread, ...replies];
        const isResolved = activeThread.resolvedAt !== null;

        return (
          <div
            onMouseDown={(e) => e.stopPropagation()}
            style={{ left: pos.left, top: pos.top }}
            className="pointer-events-auto absolute z-40 flex max-h-[380px] w-[316px] flex-col overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-2xl dark:border-slate-700 dark:bg-slate-900"
          >
            {/* Thread Header */}
            <div className="flex items-center justify-between border-b border-slate-100 px-3 py-2 dark:border-slate-800">
              <span className="text-xs font-semibold text-slate-900 dark:text-slate-100">
                Comment Thread
                {isResolved && (
                  <span className="ml-1.5 rounded-full bg-emerald-100 px-1.5 py-0.5 text-[10px] font-semibold text-emerald-700 dark:bg-emerald-500/20 dark:text-emerald-300">
                    Resolved
                  </span>
                )}
              </span>
              <div className="flex items-center gap-1">
                {canComment && (
                  <button
                    type="button"
                    onClick={() =>
                      void toggleResolveComment(activeThread.id, !isResolved)
                    }
                    title={isResolved ? 'Reopen thread' : 'Resolve thread'}
                    aria-label={isResolved ? 'Reopen thread' : 'Resolve thread'}
                    className="inline-flex items-center gap-1 rounded-lg px-2 py-1 text-[11px] font-medium text-slate-600 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-slate-800"
                  >
                    {isResolved ? (
                      <>
                        <RotateCcw className="h-3 w-3" />
                        Reopen
                      </>
                    ) : (
                      <>
                        <CheckCircle2 className="h-3.5 w-3.5 text-emerald-600" />
                        Resolve
                      </>
                    )}
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => setActiveCommentId(null)}
                  aria-label="Close comment thread"
                  className="rounded-lg p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-700 dark:hover:bg-slate-800"
                >
                  <X className="h-3.5 w-3.5" />
                </button>
              </div>
            </div>

            {/* Thread Messages */}
            <div className="flex-1 space-y-3 overflow-y-auto p-3">
              {allMessages.map((msg) => {
                const canDelete =
                  isAdmin ||
                  (currentUser !== null && msg.authorId === currentUser.id);
                return (
                  <div key={msg.id} className="space-y-1.5">
                    <div className="flex items-start justify-between gap-2">
                      <div className="flex items-center gap-2">
                        <span
                          className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full text-[10px] font-bold text-white"
                          style={{ backgroundColor: msg.authorColor }}
                        >
                          {msg.authorInitials}
                        </span>
                        <div>
                          <span className="text-xs font-semibold text-slate-900 dark:text-slate-100">
                            {msg.authorName}
                          </span>
                          <span className="ml-1.5 text-[10px] text-slate-400">
                            {formatShortTime(msg.createdAt)}
                          </span>
                        </div>
                      </div>
                      <div className="flex items-center gap-0.5">
                        {canComment && (
                          <button
                            type="button"
                            aria-label="Add reaction"
                            onClick={() =>
                              setEmojiPickerForId(
                                emojiPickerForId === msg.id ? null : msg.id
                              )
                            }
                            className="rounded-md p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-700 dark:hover:bg-slate-800"
                          >
                            <SmilePlus className="h-3.5 w-3.5" />
                          </button>
                        )}
                        {canDelete && (
                          <button
                            type="button"
                            aria-label="Delete comment"
                            onClick={() => void deleteComment(msg.id)}
                            className="rounded-md p-1 text-slate-400 hover:bg-rose-50 hover:text-rose-600 dark:hover:bg-rose-500/15"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </button>
                        )}
                      </div>
                    </div>

                    <p className="pl-8 text-xs leading-relaxed whitespace-pre-wrap text-slate-700 dark:text-slate-300">
                      {msg.body}
                    </p>

                    {/* Reactions Row */}
                    {(msg.reactions.length > 0 || emojiPickerForId === msg.id) && (
                      <div className="flex flex-wrap items-center gap-1 pl-8">
                        {msg.reactions.map((r) => (
                          <button
                            key={r.emoji}
                            type="button"
                            disabled={!canComment}
                            onClick={() => void toggleReaction(msg.id, r.emoji)}
                            className={`inline-flex items-center gap-1 rounded-full border px-1.5 py-0.5 text-[11px] transition-colors ${
                              r.reactedByMe
                                ? 'border-indigo-400 bg-indigo-50 text-indigo-700 dark:border-indigo-500/60 dark:bg-indigo-500/20 dark:text-indigo-200'
                                : 'border-slate-200 bg-slate-50 text-slate-600 hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300'
                            }`}
                          >
                            <span>{r.emoji}</span>
                            <span className="font-mono-num text-[10px] font-semibold">
                              {r.count}
                            </span>
                          </button>
                        ))}
                      </div>
                    )}

                    {/* Emoji Picker Strip */}
                    {emojiPickerForId === msg.id && canComment && (
                      <div className="ml-8 flex items-center gap-1 rounded-xl border border-slate-200 bg-slate-50 p-1 dark:border-slate-700 dark:bg-slate-800">
                        {REACTION_EMOJIS.map((emoji) => (
                          <button
                            key={emoji}
                            type="button"
                            aria-label={`React with ${emoji}`}
                            onClick={() => {
                              void toggleReaction(msg.id, emoji);
                              setEmojiPickerForId(null);
                            }}
                            className="flex h-7 w-7 items-center justify-center rounded-lg text-sm hover:bg-white dark:hover:bg-slate-700"
                          >
                            {emoji}
                          </button>
                        ))}
                      </div>
                    )}
                  </div>
                );
              })}
            </div>

            {/* Reply Composer */}
            {canComment && (
              <form
                onSubmit={handleSubmitReply}
                className="flex items-center gap-1.5 border-t border-slate-100 p-2.5 dark:border-slate-800"
              >
                <input
                  type="text"
                  aria-label="Reply to comment"
                  value={replyBody}
                  onChange={(e) => setReplyBody(e.target.value)}
                  onKeyDown={(e) => e.stopPropagation()}
                  placeholder="Write a reply..."
                  className="flex-1 rounded-xl border border-slate-200 bg-slate-50 px-2.5 py-1.5 text-xs text-slate-800 outline-none focus:border-indigo-500 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
                />
                <button
                  type="submit"
                  disabled={!replyBody.trim() || isSubmitting}
                  aria-label="Send reply"
                  className="inline-flex h-8 w-8 items-center justify-center rounded-xl bg-indigo-600 text-white hover:bg-indigo-700 disabled:opacity-45"
                >
                  <Send className="h-3.5 w-3.5" />
                </button>
              </form>
            )}
          </div>
        );
      })()}
    </div>
  );
};
