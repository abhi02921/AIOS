import { create } from "zustand";

interface UiState {
  pendingApprovalsCount: number;
  activeRunStatus: string | null;
  commandPaletteOpen: boolean;
  commandPaletteKey: number;
  setPendingApprovalsCount: (n: number) => void;
  setActiveRunStatus: (s: string | null) => void;
  setCommandPaletteOpen: (open: boolean) => void;
  openCommandPalette: () => void;
}

export const useUiStore = create<UiState>((set) => ({
  pendingApprovalsCount: 0,
  activeRunStatus: null,
  commandPaletteOpen: false,
  commandPaletteKey: 0,
  setPendingApprovalsCount: (n) => set({ pendingApprovalsCount: n }),
  setActiveRunStatus: (s) => set({ activeRunStatus: s }),
  setCommandPaletteOpen: (open) => set({ commandPaletteOpen: open }),
  openCommandPalette: () =>
    set((s) => ({
      commandPaletteOpen: true,
      commandPaletteKey: s.commandPaletteKey + 1,
    })),
}));
