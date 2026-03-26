import { create } from 'zustand';
import type { User } from 'firebase/auth';
import { signInAnon, onAuthChange } from '@/lib/auth';

interface AuthState {
  user: User | null;
  isLoading: boolean;
  isAuthenticated: boolean;

  /** Initialize auth listener — call once in root layout */
  init: () => () => void;
  /** Force anonymous sign-in */
  signIn: () => Promise<void>;
}

export const useAuthStore = create<AuthState>((set) => ({
  user: null,
  isLoading: true,
  isAuthenticated: false,

  init: () => {
    const unsubscribe = onAuthChange((user) => {
      set({ user, isLoading: false, isAuthenticated: !!user });
    });
    // Auto sign-in anonymously if no user after a tick
    setTimeout(async () => {
      const state = useAuthStore.getState();
      if (!state.isAuthenticated && !state.isLoading) {
        await signInAnon();
      }
    }, 500);
    return unsubscribe;
  },

  signIn: async () => {
    set({ isLoading: true });
    await signInAnon();
  },
}));
