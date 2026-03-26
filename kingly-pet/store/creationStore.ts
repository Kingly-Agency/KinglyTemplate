import { create } from 'zustand';
import type { Style } from '@/lib/api';

type CreationFlowState =
  | 'idle'
  | 'photo_selected'
  | 'style_selected'
  | 'uploading'
  | 'generating'
  | 'reveal'
  | 'result'
  | 'failed';

interface CreationState {
  // Flow state
  flowState: CreationFlowState;

  // Selected photo
  photoUri: string | null;
  photoStoragePath: string | null;

  // Selected style
  selectedStyle: Style | null;

  // Generation result
  resultUrl: string | null;
  thumbnailUrl: string | null;
  creationId: string | null;
  generationTimeMs: number | null;

  // Error
  error: string | null;

  // Actions
  setPhoto: (uri: string) => void;
  setStyle: (style: Style) => void;
  setUploading: (storagePath: string) => void;
  setGenerating: () => void;
  setReveal: () => void;
  setResult: (result: {
    creationId: string;
    resultUrl: string;
    thumbnailUrl: string;
    generationTimeMs: number;
  }) => void;
  setFailed: (error: string) => void;
  reset: () => void;
}

const initialState = {
  flowState: 'idle' as CreationFlowState,
  photoUri: null,
  photoStoragePath: null,
  selectedStyle: null,
  resultUrl: null,
  thumbnailUrl: null,
  creationId: null,
  generationTimeMs: null,
  error: null,
};

export const useCreationStore = create<CreationState>((set) => ({
  ...initialState,

  setPhoto: (uri) =>
    set({ photoUri: uri, flowState: 'photo_selected', error: null }),

  setStyle: (style) =>
    set({ selectedStyle: style, flowState: 'style_selected' }),

  setUploading: (storagePath) =>
    set({ photoStoragePath: storagePath, flowState: 'uploading' }),

  setGenerating: () =>
    set({ flowState: 'generating' }),

  setReveal: () =>
    set({ flowState: 'reveal' }),

  setResult: (result) =>
    set({
      creationId: result.creationId,
      resultUrl: result.resultUrl,
      thumbnailUrl: result.thumbnailUrl,
      generationTimeMs: result.generationTimeMs,
      flowState: 'result',
    }),

  setFailed: (error) =>
    set({ error, flowState: 'failed' }),

  reset: () => set(initialState),
}));
