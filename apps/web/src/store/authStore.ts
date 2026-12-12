import type { UserProfile } from '@openboard/shared';
import { create } from 'zustand';
import { ApiClientError, apiClient } from '../api/client';

export type AuthStatus =
  | 'checking'
  | 'authenticated'
  | 'unauthenticated'
  | 'offline';

interface AuthStore {
  user: UserProfile | null;
  status: AuthStatus;
  error: string | null;

  checkSession: () => Promise<AuthStatus>;
  login: (email: string, password: string) => Promise<boolean>;
  register: (
    email: string,
    password: string,
    displayName: string
  ) => Promise<boolean>;
  logout: () => Promise<void>;
  updateProfile: (patch: {
    displayName?: string;
    accentColor?: string;
  }) => Promise<boolean>;
  clearError: () => void;
}

export const useAuthStore = create<AuthStore>((set) => ({
  user: null,
  status: 'checking',
  error: null,

  checkSession: async () => {
    try {
      await apiClient.checkHealth();
      const { user } = await apiClient.authMe();
      const nextStatus: AuthStatus = user ? 'authenticated' : 'unauthenticated';
      set({ user, status: nextStatus, error: null });
      return nextStatus;
    } catch {
      set({ user: null, status: 'offline', error: null });
      return 'offline';
    }
  },

  login: async (email, password) => {
    set({ error: null });
    try {
      const { user } = await apiClient.authLogin({ email, password });
      set({ user, status: 'authenticated', error: null });
      return true;
    } catch (err) {
      const msg =
        err instanceof ApiClientError
          ? err.message
          : 'Could not sign in. Please check your connection.';
      set({ error: msg });
      return false;
    }
  },

  register: async (email, password, displayName) => {
    set({ error: null });
    try {
      const { user } = await apiClient.authRegister({
        email,
        password,
        displayName,
      });
      set({ user, status: 'authenticated', error: null });
      return true;
    } catch (err) {
      const msg =
        err instanceof ApiClientError
          ? err.message
          : 'Could not create account.';
      set({ error: msg });
      return false;
    }
  },

  logout: async () => {
    try {
      await apiClient.authLogout();
    } catch {
      // Clear client state even if request fails
    }
    set({ user: null, status: 'unauthenticated', error: null });
  },

  updateProfile: async (patch) => {
    set({ error: null });
    try {
      const { user } = await apiClient.authUpdateProfile(patch);
      set({ user });
      return true;
    } catch (err) {
      const msg =
        err instanceof ApiClientError
          ? err.message
          : 'Could not update profile.';
      set({ error: msg });
      return false;
    }
  },

  clearError: () => set({ error: null }),
}));
