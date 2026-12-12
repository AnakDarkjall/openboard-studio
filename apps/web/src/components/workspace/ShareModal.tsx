import {
  hasMinBoardRole,
  type BoardMemberInfo,
  type BoardMetadata,
  type BoardRole,
  type BoardShareLinkInfo,
} from '@openboard/shared';
import {
  Check,
  Copy,
  Globe,
  Link2,
  Loader2,
  Shield,
  Trash2,
  UserPlus,
  X,
} from 'lucide-react';
import React, { useCallback, useEffect, useState } from 'react';
import { ApiClientError, apiClient } from '../../api/client';
import { useCollaborationStore } from '../../store/collaborationStore';
import { useDashboardStore } from '../../store/dashboardStore';
import { useToastStore } from '../../store/toastStore';

interface ShareModalProps {
  isOpen: boolean;
  board: BoardMetadata;
  onClose: () => void;
}

export const ShareModal: React.FC<ShareModalProps> = ({
  isOpen,
  board,
  onClose,
}) => {
  const effectiveRole = useCollaborationStore((s) => s.effectiveRole);
  const backendStatus = useDashboardStore((s) => s.backendStatus);
  const pushToast = useToastStore((s) => s.pushToast);

  const canManageSharing =
    backendStatus === 'connected' && hasMinBoardRole(effectiveRole, 'ADMIN');

  const [members, setMembers] = useState<BoardMemberInfo[]>([]);
  const [shareLinks, setShareLinks] = useState<BoardShareLinkInfo[]>([]);
  const [loading, setLoading] = useState(false);

  const [inviteEmail, setInviteEmail] = useState('');
  const [inviteRole, setInviteRole] = useState<BoardRole>('EDITOR');
  const [inviteError, setInviteError] = useState<string | null>(null);
  const [inviting, setInviting] = useState(false);

  const [linkRole, setLinkRole] = useState<'EDITOR' | 'COMMENTER' | 'VIEWER'>('EDITOR');
  const [allowGuests, setAllowGuests] = useState(true);
  const [creatingLink, setCreatingLink] = useState(false);
  const [copiedId, setCopiedId] = useState<string | null>(null);

  const fetchSharing = useCallback(async () => {
    if (!canManageSharing) return;
    setLoading(true);
    try {
      const res = await apiClient.getBoardSharing(board.id);
      setMembers(res.members);
      setShareLinks(res.shareLinks);
    } catch {
      // Keep UI graceful if request fails
    } finally {
      setLoading(false);
    }
  }, [board.id, canManageSharing]);

  useEffect(() => {
    if (isOpen && canManageSharing) {
      void fetchSharing();
    }
  }, [isOpen, canManageSharing, fetchSharing]);

  if (!isOpen) return null;

  const buildShareUrl = (token?: string) => {
    if (typeof window === 'undefined') return '';
    const base = `${window.location.origin}/?board=${encodeURIComponent(board.id)}`;
    return token ? `${base}&share=${encodeURIComponent(token)}` : base;
  };

  const copyText = async (text: string, key: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedId(key);
      pushToast({ title: 'Share link copied to clipboard', variant: 'success' });
      window.setTimeout(() => setCopiedId(null), 1800);
    } catch {
      pushToast({ title: 'Share link ready', description: text, variant: 'info' });
    }
  };

  const handleInvite = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!inviteEmail.trim()) return;
    setInviting(true);
    setInviteError(null);
    try {
      const { member } = await apiClient.inviteBoardMember(
        board.id,
        inviteEmail.trim(),
        inviteRole
      );
      setMembers((prev) => {
        const exists = prev.some((m) => m.userId === member.userId);
        return exists
          ? prev.map((m) => (m.userId === member.userId ? member : m))
          : [...prev, member];
      });
      setInviteEmail('');
      pushToast({
        title: `Invited ${member.displayName} as ${member.role}`,
        variant: 'success',
      });
    } catch (err) {
      setInviteError(
        err instanceof ApiClientError ? err.message : 'Failed to invite member.'
      );
    } finally {
      setInviting(false);
    }
  };

  const handleUpdateRole = async (userId: string, nextRole: BoardRole) => {
    try {
      const { member } = await apiClient.updateBoardMemberRole(
        board.id,
        userId,
        nextRole
      );
      setMembers((prev) =>
        prev.map((m) => (m.userId === userId ? member : m))
      );
      pushToast({ title: `Updated role to ${nextRole}`, variant: 'info' });
    } catch (err) {
      pushToast({
        title: 'Could not change role',
        description: err instanceof ApiClientError ? err.message : undefined,
        variant: 'error',
      });
    }
  };

  const handleRemoveMember = async (userId: string) => {
    try {
      await apiClient.removeBoardMember(board.id, userId);
      setMembers((prev) => prev.filter((m) => m.userId !== userId));
      pushToast({ title: 'Member removed from board', variant: 'info' });
    } catch {
      pushToast({ title: 'Could not remove member', variant: 'error' });
    }
  };

  const handleCreateLink = async () => {
    setCreatingLink(true);
    try {
      const { shareLink } = await apiClient.createBoardShareLink(board.id, {
        role: linkRole,
        allowGuests,
      });
      setShareLinks((prev) => [shareLink, ...prev]);
      const url = buildShareUrl(shareLink.token);
      await copyText(url, shareLink.id);
    } catch {
      pushToast({ title: 'Could not create share link', variant: 'error' });
    } finally {
      setCreatingLink(false);
    }
  };

  const handleRevokeLink = async (linkId: string) => {
    try {
      await apiClient.revokeBoardShareLink(board.id, linkId);
      setShareLinks((prev) => prev.filter((l) => l.id !== linkId));
      pushToast({ title: 'Share link revoked', variant: 'info' });
    } catch {
      pushToast({ title: 'Could not revoke link', variant: 'error' });
    }
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="share-modal-title"
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/50 p-4 backdrop-blur-xs"
      onClick={onClose}
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="flex max-h-[88vh] w-full max-w-lg flex-col overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-2xl dark:border-slate-800 dark:bg-slate-900"
      >
        {/* Header */}
        <div className="flex items-center justify-between border-b border-slate-100 px-5 py-4 dark:border-slate-800">
          <div className="min-w-0">
            <h2
              id="share-modal-title"
              className="truncate text-sm font-semibold text-slate-900 dark:text-slate-100"
            >
              Share &amp; Permissions — {board.title}
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Your access level:{' '}
              <span className="font-semibold text-indigo-600 dark:text-indigo-400">
                {effectiveRole}
              </span>
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close share dialog"
            className="rounded-lg p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-700 dark:hover:bg-slate-800"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="flex-1 space-y-5 overflow-y-auto p-5">
          {!canManageSharing ? (
            <div className="space-y-3">
              <div className="flex items-start gap-2.5 rounded-xl border border-slate-200 bg-slate-50 p-3.5 text-xs text-slate-600 dark:border-slate-800 dark:bg-slate-800/60 dark:text-slate-300">
                <Shield className="mt-0.5 h-4 w-4 shrink-0 text-indigo-500" />
                <div>
                  <p className="font-semibold text-slate-800 dark:text-slate-100">
                    Managed by Board Owner / Admins
                  </p>
                  <p className="mt-0.5 text-[11px] leading-4">
                    {backendStatus !== 'connected'
                      ? 'Connect to the OpenBoard Studio server to manage collaborators and share links.'
                      : 'Only Owners and Admins can invite members or issue share links. Permissions are verified strictly on the server.'}
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => copyText(window.location.href, 'current-url')}
                className="inline-flex w-full items-center justify-center gap-1.5 rounded-xl bg-indigo-600 px-3 py-2 text-xs font-semibold text-white hover:bg-indigo-700"
              >
                {copiedId === 'current-url' ? (
                  <Check className="h-3.5 w-3.5" />
                ) : (
                  <Copy className="h-3.5 w-3.5" />
                )}
                Copy current board link
              </button>
            </div>
          ) : (
            <>
              {/* Invite Member Form */}
              <section className="space-y-2.5">
                <h3 className="flex items-center gap-1.5 text-xs font-semibold text-slate-800 dark:text-slate-100">
                  <UserPlus className="h-3.5 w-3.5 text-indigo-500" />
                  Invite registered collaborator
                </h3>
                <form onSubmit={handleInvite} className="flex gap-2">
                  <input
                    type="email"
                    required
                    value={inviteEmail}
                    onChange={(e) => setInviteEmail(e.target.value)}
                    placeholder="teammate@example.com"
                    aria-label="Collaborator email"
                    className="min-w-0 flex-1 rounded-xl border border-slate-200 bg-slate-50 px-3 py-1.5 text-xs text-slate-900 outline-none focus:border-indigo-500 focus:bg-white dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
                  />
                  <select
                    aria-label="Invited member role"
                    value={inviteRole}
                    onChange={(e) => setInviteRole(e.target.value as BoardRole)}
                    className="rounded-xl border border-slate-200 bg-slate-50 px-2.5 py-1.5 text-xs font-medium text-slate-700 outline-none focus:border-indigo-500 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
                  >
                    <option value="ADMIN">Admin</option>
                    <option value="EDITOR">Editor</option>
                    <option value="COMMENTER">Commenter</option>
                    <option value="VIEWER">Viewer</option>
                  </select>
                  <button
                    type="submit"
                    disabled={inviting}
                    className="inline-flex items-center gap-1 rounded-xl bg-indigo-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-indigo-700 disabled:opacity-60"
                  >
                    {inviting ? (
                      <Loader2 className="h-3.5 w-3.5 animate-spin" />
                    ) : (
                      'Invite'
                    )}
                  </button>
                </form>
                {inviteError && (
                  <p role="alert" className="text-[11px] text-rose-600 dark:text-rose-400">
                    {inviteError}
                  </p>
                )}
              </section>

              {/* Members List */}
              <section className="space-y-2">
                <h3 className="text-[11px] font-semibold tracking-wider text-slate-400 uppercase">
                  People with access ({members.length})
                </h3>
                {loading ? (
                  <div className="flex items-center gap-2 py-3 text-xs text-slate-400">
                    <Loader2 className="h-3.5 w-3.5 animate-spin" />
                    Loading permissions...
                  </div>
                ) : (
                  <div className="space-y-1.5">
                    {members.map((m) => (
                      <div
                        key={m.userId}
                        className="flex items-center justify-between gap-2 rounded-xl border border-slate-200/80 bg-slate-50/70 px-3 py-2 dark:border-slate-800 dark:bg-slate-800/50"
                      >
                        <div className="flex min-w-0 items-center gap-2.5">
                          <span
                            className="inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-full text-[10px] font-bold text-white"
                            style={{ backgroundColor: m.accentColor }}
                          >
                            {m.initials}
                          </span>
                          <div className="min-w-0">
                            <p className="truncate text-xs font-semibold text-slate-800 dark:text-slate-100">
                              {m.displayName}
                            </p>
                            <p className="truncate text-[11px] text-slate-500">
                              {m.email}
                            </p>
                          </div>
                        </div>

                        {m.role === 'OWNER' ? (
                          <span className="rounded-md bg-indigo-50 px-2 py-0.5 text-[11px] font-semibold text-indigo-700 dark:bg-indigo-500/20 dark:text-indigo-300">
                            Owner
                          </span>
                        ) : (
                          <div className="flex items-center gap-1.5">
                            <select
                              aria-label={`Role for ${m.displayName}`}
                              value={m.role}
                              onChange={(e) =>
                                handleUpdateRole(m.userId, e.target.value as BoardRole)
                              }
                              className="rounded-lg border border-slate-200 bg-white px-2 py-1 text-[11px] font-medium dark:border-slate-700 dark:bg-slate-900"
                            >
                              <option value="ADMIN">Admin</option>
                              <option value="EDITOR">Editor</option>
                              <option value="COMMENTER">Commenter</option>
                              <option value="VIEWER">Viewer</option>
                            </select>
                            <button
                              type="button"
                              onClick={() => handleRemoveMember(m.userId)}
                              aria-label={`Remove ${m.displayName}`}
                              className="rounded-lg p-1 text-slate-400 hover:bg-rose-50 hover:text-rose-600 dark:hover:bg-rose-500/15"
                            >
                              <Trash2 className="h-3.5 w-3.5" />
                            </button>
                          </div>
                        )}
                      </div>
                    ))}
                  </div>
                )}
              </section>

              {/* Shareable Links */}
              <section className="space-y-3 border-t border-slate-100 pt-4 dark:border-slate-800">
                <h3 className="flex items-center gap-1.5 text-xs font-semibold text-slate-800 dark:text-slate-100">
                  <Link2 className="h-3.5 w-3.5 text-indigo-500" />
                  Shareable board links
                </h3>

                <div className="flex flex-wrap items-center gap-2 rounded-xl border border-slate-200/80 bg-slate-50/70 p-2.5 dark:border-slate-800 dark:bg-slate-800/50">
                  <select
                    aria-label="New share link role"
                    value={linkRole}
                    onChange={(e) =>
                      setLinkRole(
                        e.target.value as 'EDITOR' | 'COMMENTER' | 'VIEWER'
                      )
                    }
                    className="rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-medium dark:border-slate-700 dark:bg-slate-900"
                  >
                    <option value="EDITOR">Can edit (Editor)</option>
                    <option value="COMMENTER">Can comment (Commenter)</option>
                    <option value="VIEWER">Can view (Viewer)</option>
                  </select>

                  <label className="flex cursor-pointer items-center gap-1.5 text-xs text-slate-600 dark:text-slate-300">
                    <input
                      type="checkbox"
                      checked={allowGuests}
                      onChange={(e) => setAllowGuests(e.target.checked)}
                      className="h-3.5 w-3.5 accent-indigo-600"
                    />
                    <span>Allow guests</span>
                  </label>

                  <button
                    type="button"
                    disabled={creatingLink}
                    onClick={handleCreateLink}
                    className="ml-auto inline-flex items-center gap-1.5 rounded-xl bg-indigo-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-indigo-700 disabled:opacity-60"
                  >
                    {creatingLink ? (
                      <Loader2 className="h-3.5 w-3.5 animate-spin" />
                    ) : (
                      <Globe className="h-3.5 w-3.5" />
                    )}
                    Create &amp; copy link
                  </button>
                </div>

                {shareLinks.length > 0 && (
                  <div className="space-y-1.5">
                    {shareLinks.map((link) => {
                      const url = buildShareUrl(link.token);
                      return (
                        <div
                          key={link.id}
                          className="flex items-center justify-between gap-2 rounded-xl border border-slate-200 bg-white px-3 py-2 dark:border-slate-700/80 dark:bg-slate-900"
                        >
                          <div className="min-w-0 flex-1">
                            <div className="flex items-center gap-1.5">
                              <span className="rounded bg-indigo-50 px-1.5 py-0.5 text-[10px] font-semibold text-indigo-700 dark:bg-indigo-500/20 dark:text-indigo-300">
                                {link.role}
                              </span>
                              <span className="text-[11px] text-slate-500">
                                {link.allowGuests
                                  ? 'Guests allowed'
                                  : 'Signed-in users only'}
                              </span>
                            </div>
                            <p className="font-mono-num mt-0.5 truncate text-[10px] text-slate-400">
                              {url}
                            </p>
                          </div>
                          <div className="flex items-center gap-1">
                            <button
                              type="button"
                              onClick={() => copyText(url, link.id)}
                              aria-label="Copy share link"
                              className="inline-flex h-7 items-center gap-1 rounded-lg border border-slate-200 px-2 text-[11px] font-medium text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:text-slate-200 dark:hover:bg-slate-800"
                            >
                              {copiedId === link.id ? (
                                <Check className="h-3 w-3 text-emerald-500" />
                              ) : (
                                <Copy className="h-3 w-3" />
                              )}
                              Copy
                            </button>
                            <button
                              type="button"
                              onClick={() => handleRevokeLink(link.id)}
                              title="Revoke share link"
                              aria-label="Revoke share link"
                              className="inline-flex h-7 w-7 items-center justify-center rounded-lg text-slate-400 hover:bg-rose-50 hover:text-rose-600 dark:hover:bg-rose-500/15"
                            >
                              <Trash2 className="h-3.5 w-3.5" />
                            </button>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}
              </section>
            </>
          )}
        </div>
      </div>
    </div>
  );
};
