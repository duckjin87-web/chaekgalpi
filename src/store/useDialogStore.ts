import { create } from "zustand";

/** 브라우저 기본 창(confirm · prompt) 대신 쓰는 앱 안의 물음 창 */
export interface DialogOptions {
  title: string;
  body?: string;
  ok?: string;
  cancel?: string;
  /** 지우기 · 덮어쓰기처럼 조심해야 하는 일이면 빨간 버튼 */
  danger?: boolean;
  /** 숫자를 받을 때 */
  input?: { value: string; unit?: string };
}

interface DialogState {
  item: (DialogOptions & { id: number; resolve: (v: string | null) => void }) | null;
  answer: (v: string | null) => void;
}

export const useDialogStore = create<DialogState>()((set, get) => ({
  item: null,
  answer: (v) => {
    const it = get().item;
    set({ item: null });
    it?.resolve(v);
  },
}));

function ask(o: DialogOptions): Promise<string | null> {
  useDialogStore.getState().answer(null); // 이전 물음이 남아 있으면 취소로 닫는다
  return new Promise((resolve) => useDialogStore.setState({ item: { ...o, id: Date.now(), resolve } }));
}

export const confirmDialog = async (o: DialogOptions): Promise<boolean> => (await ask(o)) !== null;
export const promptNumber = async (o: DialogOptions & { input: { value: string; unit?: string } }): Promise<number | null> => {
  const v = await ask(o);
  const n = Number(v);
  return v !== null && n > 0 ? n : null;
};
