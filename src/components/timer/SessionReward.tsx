import { useEffect, useState } from "react";
import { create } from "zustand";

/** 읽기를 마치고 저장한 순간의 기록 — 짧게 읽어도 이만큼 나아갔다는 걸 보여 준다 */
export type Reward = {
  title: string;
  sec: number;
  isEbook: boolean;
  fromPage: number;
  toPage: number;
  total: number;
  todaySec: number;
  goalSec: number;
};

export const useRewardStore = create<{ reward: Reward | null; show: (r: Reward) => void; clear: () => void }>((set) => ({
  reward: null,
  show: (reward) => set({ reward }),
  clear: () => set({ reward: null }),
}));

function fmtMin(sec: number) {
  if (sec < 60) return `${Math.max(1, Math.round(sec))}초`;
  const m = Math.round(sec / 60);
  return m >= 60 ? `${Math.floor(m / 60)}시간 ${m % 60 ? `${m % 60}분` : ""}`.trim() : `${m}분`;
}

export default function SessionReward() {
  const { reward: r, clear } = useRewardStore();
  const [go, setGo] = useState(false); // 다음 프레임에 막대·고리를 채워 움직임이 보이게
  const [leaving, setLeaving] = useState(false);

  useEffect(() => {
    if (!r) return;
    setGo(false);
    setLeaving(false);
    const a = requestAnimationFrame(() => requestAnimationFrame(() => setGo(true)));
    const t1 = window.setTimeout(() => setLeaving(true), 4200);
    const t2 = window.setTimeout(clear, 4600);
    return () => {
      cancelAnimationFrame(a);
      window.clearTimeout(t1);
      window.clearTimeout(t2);
    };
  }, [r, clear]);

  if (!r) return null;
  const pct = (p: number) => (r.total > 0 ? Math.min(100, Math.max(0, (p / r.total) * 100)) : 0);
  const fromPct = pct(r.fromPage);
  const toPct = pct(r.toPage);
  const moved = r.toPage - r.fromPage;
  const done = r.total > 0 && r.toPage >= r.total;
  const goalRatio = r.goalSec > 0 ? Math.min(1, r.todaySec / r.goalSec) : 0;
  const R = 26;
  const C = 2 * Math.PI * R;

  return (
    <div
      className={`fixed inset-0 z-[80] flex items-end justify-center bg-black/25 px-4 transition-opacity duration-300 ${leaving ? "opacity-0" : "opacity-100"}`}
      style={{ paddingBottom: "calc(env(safe-area-inset-bottom) + 96px)" }}
      onClick={clear}
      role="status"
    >
      <div className={`reward-pop w-full max-w-sm dialog overflow-hidden p-5 ${leaving ? "translate-y-4" : ""} transition-transform duration-300`}>
        <div className="flex items-center gap-4">
          {/* 오늘 목표 고리 */}
          <div className="relative h-16 w-16 flex-none">
            <svg viewBox="0 0 64 64" className="h-16 w-16 -rotate-90">
              <circle cx="32" cy="32" r={R} fill="none" stroke="rgb(var(--accent-600) / 0.15)" strokeWidth="6" />
              <circle
                cx="32" cy="32" r={R} fill="none" stroke={goalRatio >= 1 ? "rgb(var(--second-500))" : "rgb(var(--accent-600))"} strokeWidth="6" strokeLinecap="round"
                strokeDasharray={C}
                strokeDashoffset={C * (1 - (go ? goalRatio : Math.max(0, (r.todaySec - r.sec) / (r.goalSec || 1))))}
                style={{ transition: "stroke-dashoffset 1.1s cubic-bezier(.2,.8,.2,1) .15s" }}
              />
            </svg>
            <div className="absolute inset-0 grid place-items-center text-[11px] font-bold text-stone-700">
              {Math.round(goalRatio * 100)}%
            </div>
          </div>
          <div className="min-w-0 flex-1">
            <div className="truncate text-[12px] text-stone-500">{r.title}</div>
            <div className="text-[22px] font-extrabold leading-tight text-stone-900">
              {fmtMin(r.sec)} 읽었어요{moved > 0 ? " 👏" : ""}
            </div>
            <div className="text-[12px] text-stone-500">
              오늘 {fmtMin(r.todaySec)} · 목표 {Math.round(r.goalSec / 60)}분{goalRatio >= 1 ? " 달성!" : ""}
            </div>
          </div>
        </div>

        {r.total > 0 && (
          <div className="mt-4">
            <div className="mb-1.5 flex items-baseline justify-between">
              <span className="text-[13px] font-bold text-stone-800">
                {moved > 0 ? (r.isEbook ? `+${moved}%` : `+${moved}쪽`) : "진행도"}
                <span className="ml-1.5 font-normal text-stone-500">
                  {r.isEbook ? `${r.fromPage}% → ${r.toPage}%` : `p.${r.fromPage} → p.${r.toPage}`}
                </span>
              </span>
              <span className="text-[13px] font-extrabold tabular-nums text-stone-900">{Math.round(go ? toPct : fromPct)}%</span>
            </div>
            <div className="relative h-2.5 overflow-hidden rounded-full bg-stone-100">
              <div className="absolute inset-y-0 left-0 rounded-full bg-stone-300" style={{ width: `${fromPct}%` }} />
              <div
                className="absolute inset-y-0 left-0 rounded-full bg-emerald-600"
                style={{ width: `${go ? toPct : fromPct}%`, transition: "width 1s cubic-bezier(.2,.8,.2,1) .25s" }}
              />
            </div>
            <div className="mt-1.5 text-[12px] text-stone-500">
              {done ? "🎉 완독했어요!" : r.isEbook ? `남은 ${Math.max(0, r.total - r.toPage)}%` : `남은 ${Math.max(0, r.total - r.toPage)}쪽`}
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
