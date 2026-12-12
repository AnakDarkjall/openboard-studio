export interface CommentReactionInfo {
  emoji: string;
  count: number;
  reactedByMe: boolean;
  userIds: string[];
}

export interface BoardComment {
  id: string;
  boardId: string;
  parentId: string | null;
  authorId: string | null;
  authorName: string;
  authorInitials: string;
  authorColor: string;
  targetObjectId: string | null;
  worldX: number;
  worldY: number;
  body: string;
  resolvedAt: string | null;
  reactions: CommentReactionInfo[];
  createdAt: string;
  updatedAt: string;
}

export interface VotingSessionInfo {
  id: string;
  boardId: string;
  title: string;
  votesPerUser: number;
  isAnonymous: boolean;
  status: 'active' | 'closed';
  createdBy: string | null;
  createdAt: string;
  closedAt: string | null;
  /** Map of targetObjectId -> total votes */
  tallies: Record<string, number>;
  /** Map of targetObjectId -> current caller's vote count */
  myVotes: Record<string, number>;
  myTotalVotes: number;
  totalVotes: number;
}

export interface BoardVersionSummary {
  id: string;
  boardId: string;
  version: number;
  label: string;
  objectCount: number;
  createdByName: string;
  createdAt: string;
}

export interface WorkshopTimerState {
  status: 'idle' | 'running' | 'paused' | 'finished';
  durationMs: number;
  remainingMs: number;
  endsAt: number | null;
  startedBy: string | null;
}

export const DEFAULT_WORKSHOP_TIMER: WorkshopTimerState = {
  status: 'idle',
  durationMs: 5 * 60 * 1000,
  remainingMs: 5 * 60 * 1000,
  endsAt: null,
  startedBy: null,
};

export const REACTION_EMOJIS = ['👍', '❤️', '🎉', '🚀', '👀', '💡'] as const;
