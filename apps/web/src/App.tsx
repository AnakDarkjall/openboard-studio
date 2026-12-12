import type { BoardMetadata } from '@openboard/shared';
import { Loader2 } from 'lucide-react';
import React, { useCallback, useEffect, useRef, useState } from 'react';
import { apiClient } from './api/client';
import { AuthScreen } from './components/auth/AuthScreen';
import { ToastContainer } from './components/common/Toast';
import { DashboardLayout } from './components/dashboard/DashboardLayout';
import { BoardWorkspace } from './components/workspace/BoardWorkspace';
import { useAuthStore } from './store/authStore';
import { useCollaborationStore } from './store/collaborationStore';
import { useDashboardStore } from './store/dashboardStore';

export const App: React.FC = () => {
  const authStatus = useAuthStore((s) => s.status);
  const checkSession = useAuthStore((s) => s.checkSession);

  const activeBoardId = useDashboardStore((s) => s.activeBoardId);
  const boards = useDashboardStore((s) => s.boards);
  const openBoard = useDashboardStore((s) => s.openBoard);
  const closeBoard = useDashboardStore((s) => s.closeBoard);
  const hydrateFromServer = useDashboardStore((s) => s.hydrateFromServer);

  const initialParams = useRef<{ boardId: string | null; shareToken: string | null }>(
    typeof window !== 'undefined'
      ? {
          boardId: new URLSearchParams(window.location.search).get('board'),
          shareToken: new URLSearchParams(window.location.search).get('share'),
        }
      : { boardId: null, shareToken: null }
  );

  const [sharedBoard, setSharedBoard] = useState<BoardMetadata | null>(null);
  const [activeShareToken, setActiveShareToken] = useState<string | null>(
    initialParams.current.shareToken
  );
  const [authNotice, setAuthNotice] = useState<string | null>(null);
  const [bootDone, setBootDone] = useState(false);

  const bootstrapAfterAuth = useCallback(
    async (status: Awaited<ReturnType<typeof checkSession>>) => {
      const { boardId: linkedId, shareToken } = initialParams.current;

      if (status === 'offline') {
        useCollaborationStore.getState().setSessionAccess({
          boardId: linkedId ?? '',
          shareToken: null,
          effectiveRole: 'OWNER',
          isGuest: false,
        });
        if (
          linkedId &&
          useDashboardStore.getState().boards.some((b) => b.id === linkedId)
        ) {
          openBoard(linkedId);
        }
        setBootDone(true);
        return;
      }

      if (status === 'authenticated') {
        setAuthNotice(null);
        await hydrateFromServer();

        if (linkedId) {
          const ownBoard = useDashboardStore
            .getState()
            .boards.find((b) => b.id === linkedId);
          if (ownBoard) {
            useCollaborationStore.getState().setSessionAccess({
              boardId: ownBoard.id,
              shareToken,
              effectiveRole: ownBoard.role,
              isGuest: false,
            });
            setActiveShareToken(shareToken);
            openBoard(ownBoard.id);
          } else {
            // Try loading as an invited or link-shared board
            try {
              const res = await apiClient.getBoard(linkedId, shareToken);
              useCollaborationStore.getState().setSessionAccess({
                boardId: res.board.id,
                shareToken,
                effectiveRole: res.access?.role ?? res.board.role,
                isGuest: false,
              });
              setActiveShareToken(shareToken);
              setSharedBoard(res.board);
            } catch {
              // No access to linked board — stay on Dashboard
            }
          }
        }
        setBootDone(true);
        return;
      }

      // Unauthenticated with backend online: allow guest access ONLY if valid share token
      if (linkedId && shareToken) {
        try {
          const res = await apiClient.getBoard(linkedId, shareToken);
          useDashboardStore.setState({ backendStatus: 'connected' });
          useCollaborationStore.getState().setSessionAccess({
            boardId: res.board.id,
            shareToken,
            effectiveRole: res.access?.role ?? 'VIEWER',
            isGuest: true,
          });
          setActiveShareToken(shareToken);
          setSharedBoard(res.board);
          setBootDone(true);
          return;
        } catch {
          setAuthNotice(
            'This shared board link is invalid, revoked, or requires signing in.'
          );
        }
      } else if (linkedId) {
        setAuthNotice('Sign in to access this private board.');
      }

      setBootDone(true);
    },
    [hydrateFromServer, openBoard]
  );

  useEffect(() => {
    void checkSession().then((status) => bootstrapAfterAuth(status));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Update effective role when opening a board from Dashboard
  const dashboardActiveBoard =
    activeBoardId !== null
      ? boards.find((board) => board.id === activeBoardId) ?? null
      : null;

  const activeBoard = sharedBoard ?? dashboardActiveBoard;

  useEffect(() => {
    if (!dashboardActiveBoard || sharedBoard) return;
    useCollaborationStore.getState().setSessionAccess({
      boardId: dashboardActiveBoard.id,
      shareToken: activeShareToken,
      effectiveRole: dashboardActiveBoard.role,
      isGuest: false,
    });
  }, [dashboardActiveBoard, sharedBoard, activeShareToken]);

  // Sync URL query params once initial deep-link hydration has finished
  useEffect(() => {
    if (!bootDone || typeof window === 'undefined') return;
    const url = new URL(window.location.href);
    if (activeBoard) {
      url.searchParams.set('board', activeBoard.id);
      if (activeShareToken) {
        url.searchParams.set('share', activeShareToken);
      } else {
        url.searchParams.delete('share');
      }
    } else {
      url.searchParams.delete('board');
      url.searchParams.delete('share');
    }
    window.history.replaceState({}, '', url.toString());
  }, [activeBoard, activeShareToken, bootDone]);

  const handleExitBoard = () => {
    setSharedBoard(null);
    setActiveShareToken(null);
    useCollaborationStore.getState().reset();
    closeBoard();
  };

  if (!bootDone || authStatus === 'checking') {
    return (
      <div className="flex h-screen w-full items-center justify-center bg-slate-50 text-slate-600 dark:bg-slate-950 dark:text-slate-300">
        <div className="flex items-center gap-2.5 text-sm font-medium">
          <Loader2 className="h-4 w-4 animate-spin text-indigo-600" />
          <span>Loading OpenBoard Studio...</span>
        </div>
      </div>
    );
  }

  if (authStatus === 'unauthenticated' && !sharedBoard) {
    return (
      <>
        <AuthScreen
          notice={authNotice}
          onAuthenticated={() => {
            void bootstrapAfterAuth('authenticated');
          }}
        />
        <ToastContainer />
      </>
    );
  }

  return (
    <>
      {activeBoard ? (
        <BoardWorkspace
          board={activeBoard}
          shareToken={activeShareToken}
          onExitBoard={handleExitBoard}
          onRequestSignIn={() => {
            setSharedBoard(null);
            setAuthNotice(null);
          }}
        />
      ) : (
        <DashboardLayout />
      )}
      <ToastContainer />
    </>
  );
};

export default App;
