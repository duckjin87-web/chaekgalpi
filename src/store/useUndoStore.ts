import { create } from "zustand";

/** 13 삭제 되돌리기 — 지운 직후 잠깐 '되돌리기'를 보여 준다 */
interface UndoState {
  item: { id: number; text: string; undo?: () => void } | null;
  /** undo 가 없으면 알림만 */
  show: (text: string, undo?: () => void) => void;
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

/** 잠깐 떴다 사라지는 알림 (alert 대신) */
export const notify = (text: string) => useUndoStore.getState().show(text);
