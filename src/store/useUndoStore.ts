import { create } from "zustand";

/** 13 삭제 되돌리기 — 지운 직후 잠깐 '되돌리기'를 보여 준다 */
interface UndoState {
  item: { id: number; text: string; undo: () => void } | null;
  show: (text: string, undo: () => void) => void;
  clear: () => void;
}
let timer: number | undefined;
export const useUndoStore = create<UndoState>()((set) => ({
  item: null,
  show: (text, undo) => {
    window.clearTimeout(timer);
    set({ item: { id: Date.now(), text, undo } });
    timer = window.setTimeout(() => set({ item: null }), 5000);
  },
  clear: () => {
    window.clearTimeout(timer);
    set({ item: null });
  },
}));
