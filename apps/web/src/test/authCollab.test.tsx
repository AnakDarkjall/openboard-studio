import { hasMinBoardRole } from '@openboard/shared';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { AuthScreen } from '../components/auth/AuthScreen';
import { LeftToolbar } from '../components/workspace/LeftToolbar';
import { useAuthStore } from '../store/authStore';
import { useCollaborationStore } from '../store/collaborationStore';

describe('Phase 4 — Auth UI & Role-Based Collaboration Guards', () => {
  beforeEach(() => {
    useCollaborationStore.getState().reset();
    useAuthStore.setState({ user: null, status: 'unauthenticated', error: null });
  });

  it('enforces hierarchical board role ranks cleanly', () => {
    expect(hasMinBoardRole('OWNER', 'OWNER')).toBe(true);
    expect(hasMinBoardRole('ADMIN', 'OWNER')).toBe(false);
    expect(hasMinBoardRole('ADMIN', 'EDITOR')).toBe(true);
    expect(hasMinBoardRole('EDITOR', 'ADMIN')).toBe(false);
    expect(hasMinBoardRole('COMMENTER', 'EDITOR')).toBe(false);
    expect(hasMinBoardRole('VIEWER', 'COMMENTER')).toBe(false);
    expect(hasMinBoardRole('VIEWER', 'VIEWER')).toBe(true);
  });

  it('disables authoring tools in LeftToolbar for VIEWER role while keeping Select and Hand enabled', () => {
    useCollaborationStore.getState().setSessionAccess({
      boardId: 'brd-1',
      shareToken: 'tok-1',
      effectiveRole: 'VIEWER',
      isGuest: true,
    });

    render(<LeftToolbar />);
    expect(screen.getByLabelText('Select (V)')).not.toBeDisabled();
    expect(screen.getByLabelText('Hand / Pan (H)')).not.toBeDisabled();
    expect(screen.getByLabelText('Sticky Note (N)')).toBeDisabled();
    expect(screen.getByLabelText('Shape (S)')).toBeDisabled();
    expect(screen.getByLabelText('Freehand Pen (D)')).toBeDisabled();
  });

  it('switches between Sign in, Create account, and Reset password flows on AuthScreen', async () => {
    const user = userEvent.setup();
    render(<AuthScreen onAuthenticated={vi.fn()} />);

    expect(screen.getByText('Sign in to OpenBoard Studio')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Create account' }));
    expect(screen.getByLabelText('Display name')).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: 'Sign in' }));
    await user.click(screen.getByRole('button', { name: 'Forgot password?' }));
    expect(screen.getByText('Reset your password')).toBeInTheDocument();
  });
});
