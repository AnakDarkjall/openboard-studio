import type { BoardRole } from './board';

export interface UserProfile {
  id: string;
  email: string;
  displayName: string;
  initials: string;
  accentColor: string;
  avatarUrl: string | null;
  createdAt: string;
}

export interface BoardMemberInfo {
  boardId: string;
  userId: string;
  email: string;
  displayName: string;
  initials: string;
  accentColor: string;
  role: BoardRole;
  createdAt: string;
}

export interface BoardShareLinkInfo {
  id: string;
  boardId: string;
  token: string;
  role: BoardRole;
  allowGuests: boolean;
  expiresAt: string | null;
  createdAt: string;
}

export type RealtimeConnectionStatus =
  | 'disconnected'
  | 'connecting'
  | 'connected'
  | 'reconnecting'
  | 'unauthorized';

export interface CollaboratorPresence {
  clientId: number;
  userId: string;
  name: string;
  initials: string;
  color: string;
  role: BoardRole;
  isGuest: boolean;
  cursor: { x: number; y: number } | null;
  selectedIds: string[];
  activeTool: string;
}

export const BOARD_ROLE_RANK: Record<BoardRole, number> = {
  VIEWER: 1,
  COMMENTER: 2,
  EDITOR: 3,
  ADMIN: 4,
  OWNER: 5,
};

export function hasMinBoardRole(
  actual: BoardRole | null | undefined,
  required: BoardRole
): boolean {
  if (!actual) return false;
  return BOARD_ROLE_RANK[actual] >= BOARD_ROLE_RANK[required];
}
