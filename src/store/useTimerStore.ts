import { create } from "zustand";
import { persist } from "zustand/middleware";

export interface ActiveTimer {
  bookId: string;
  /** 처음 시작한 시각(ms) */
  startedAt: number;
  /** 일시정지 전까지 누적(ms) */
  accumMs: number;
  /** 진행 중이면 이번 구간 시작 시각, 일시정지면 null */
  runningSince: number | null;
  /** 카운트다운 목표(분) — null 이면 스톱워치 */
  targetMin: number | null;
}

interface TimerState {
  active: ActiveTimer | null;
  /** 전체 화면 타이머가 열려 있는지 (닫으면 작은 알약으로) */
  open: boolean;
  start: (bookId: string, targetMin?: number | null) => void;
  pause: () => void;
  resume: () => void;
  setTarget: (min: number | null) => void;
  setOpen: (open: boolean) => void;
  /** 큰 타이머 대신 전체 화면 마인드맵 (아래 미니 바 유지) */
  mapOpen: boolean;
  setMapOpen: (v: boolean) => void;
  /** 미니 바의 '종료' → 큰 화면에서 쪽수 입력 열기 요청 */
  finishReq: number;
  requestFinish: () => void;
  /** 끝내고 경과 시간을 돌려준다 */
  stop: () => { bookId: string; startedAt: number; sec: number } | null;
  discard: () => void;
}

export function elapsedMs(t: ActiveTimer, now = Date.now()): number {
  return t.accumMs + (t.runningSince ? now - t.runningSince : 0);
}

// 앱을 닫았다 열어도 시간 계산이 이어지도록 시작 시각을 저장해 둔다
export const useTimerStore = create<TimerState>()(
  persist(
    (set, get) => ({
      active: null,
      open: false,
      mapOpen: false,
      finishReq: 0,
      setMapOpen: (v) => set({ mapOpen: v, open: true }),
      requestFinish: () => set({ open: true, mapOpen: false, finishReq: Date.now() }),
      start: (bookId, targetMin = null) => {
        const now = Date.now();
        set({ active: { bookId, startedAt: now, accumMs: 0, runningSince: now, targetMin }, open: true, mapOpen: false });
      },
      pause: () => {
        const a = get().active;
        if (!a || !a.runningSince) return;
        set({ active: { ...a, accumMs: elapsedMs(a), runningSince: null } });
      },
      resume: () => {
        const a = get().active;
        if (!a || a.runningSince) return;
        set({ active: { ...a, runningSince: Date.now() } });
      },
      setTarget: (min) => {
        const a = get().active;
        if (a) set({ active: { ...a, targetMin: min } });
      },
      setOpen: (open) => set({ open }),
      stop: () => {
        const a = get().active;
        if (!a) return null;
        const sec = Math.round(elapsedMs(a) / 1000);
        set({ active: null, open: false, mapOpen: false });
        return { bookId: a.bookId, startedAt: a.startedAt, sec };
      },
      discard: () => set({ active: null, open: false, mapOpen: false }),
    }),
    { name: "chaekgalpi-timer" }
  )
);

/** 책 카드 ▶ 등에서 읽기 시작 — 같은 책이면 열기, 다른 책이 진행 중이면 확인 후 바꾸기 */
export function startReading(bookId: string): void {
  const { active, start, setOpen } = useTimerStore.getState();
  if (active?.bookId === bookId) return setOpen(true);
  if (active && !window.confirm("다른 책의 타이머가 진행 중이에요. 그 기록을 버리고 이 책으로 시작할까요?")) return;
  start(bookId, null);
}
