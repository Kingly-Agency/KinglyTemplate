import { create } from 'zustand';
import { getCreations, toggleFavorite, type Creation } from '@/lib/api';

interface GalleryState {
  creations: Creation[];
  isLoading: boolean;
  error: string | null;
  filter: 'all' | 'image' | 'video';

  fetch: () => Promise<void>;
  setFilter: (filter: 'all' | 'image' | 'video') => void;
  toggleFav: (creationId: string) => Promise<void>;

  /** Filtered creations based on current filter */
  filtered: () => Creation[];
}

export const useGalleryStore = create<GalleryState>((set, get) => ({
  creations: [],
  isLoading: false,
  error: null,
  filter: 'all',

  fetch: async () => {
    set({ isLoading: true, error: null });
    try {
      const creations = await getCreations();
      set({ creations, isLoading: false });
    } catch (e: any) {
      set({ error: e.message, isLoading: false });
    }
  },

  setFilter: (filter) => set({ filter }),

  toggleFav: async (creationId) => {
    const creation = get().creations.find((c) => c.id === creationId);
    if (!creation) return;
    const newFav = !creation.isFavorite;

    // Optimistic update
    set({
      creations: get().creations.map((c) =>
        c.id === creationId ? { ...c, isFavorite: newFav } : c
      ),
    });

    try {
      await toggleFavorite(creationId, newFav);
    } catch {
      // Revert on failure
      set({
        creations: get().creations.map((c) =>
          c.id === creationId ? { ...c, isFavorite: !newFav } : c
        ),
      });
    }
  },

  filtered: () => {
    const { creations, filter } = get();
    if (filter === 'all') return creations;
    return creations.filter((c) => c.type === filter);
  },
}));
