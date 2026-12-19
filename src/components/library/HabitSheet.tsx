import { useEffect, useMemo, useState } from "react";
import type { Book } from "../../types";
import { useLibraryStore } from "../../store/useLibraryStore";
import { PREVIEW_EVENT } from "../timer/GoalWatcher";
import {
  DEFAULT_GOAL_MIN,
  addDays,
  currentStreak,
  dailyTotals,
  dayKey,
  fmtDuration,
  longestStreak,
} from "../../lib/readingTime";

const WEEK = ["월", "화", "수", "목", "금", "토", "일"];

/** 칸 색: 목표 대비 독서 시간 */
function level(sec: number, logged: boolean, goalSec: number): string {
  if (!logged) return "transparent";
  if (sec >= goalSec) return "rgb(var(--accent-600))";
  if (sec >= goalSec / 2) return "rgb(var(--accent-600) / 0.6)";
  if (sec > 0) return "rgb(var(--accent-600) / 0.32)";
  return "rgb(var(--accent-600) / 0.15)"; // 페이지만 기록
}

/** 독서 습관: 월간 잔디 · 연속 기록 · 목표 설정 */
export default function HabitSheet({ books, onClose }: { books: Book[]; onClose: () => void }) {
  const goal = useLibraryStore((s) => s.dailyGoalMin) ?? DEFAULT_GOAL_MIN;
  const setDailyGoal = useLibraryStore((s) => s.setDailyGoal);
  const today = new Date();
  const [cursor, setCursor] = useState(() => new Date(today.getFullYear(), today.getMonth(), 1));
  const [slide, setSlide] = useState("");

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", onKey);
    const prev = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      window.removeEventListener("keydown", onKey);
      document.body.style.overflow = prev;
    };
  }, [onClose]);

  const days = useMemo(() => dailyTotals(books), [books]);
  const streak = currentStreak(days);
  const best = longestStreak(days);
  const goalSec = goal * 60;

  const y = cursor.getFullYear();
  const m = cursor.getMonth();
  const first = new Date(y, m, 1);
  const last = new Date(y, m + 1, 0);
  const lead = (first.getDay() + 6) % 7;
  let monthSec = 0;
  let readDays = 0;
  let goalDays = 0;
  for (let d = 1; d <= last.getDate(); d++) {
    const info = days.get(dayKey(new Date(y, m, d)));
    if (!info?.logged) continue;
    readDays += 1;
    monthSec += info.sec;
    if (info.sec >= goalSec) goalDays += 1;
  }
  const todayKey = dayKey(today);

  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center bg-black/40 sm:items-center" onClick={onClose}>
      <div
        role="dialog"
        aria-label="독서 습관"
        className="paper-texture flex max-h-[92vh] w-full max-w-lg flex-col overflow-hidden rounded-t-3xl shadow-2xl sm:rounded-3xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center gap-2 border-b border-stone-200 px-4 py-3">
          <button onClick={() => {
              setSlide("slide-from-left");
              setCursor(new Date(y, m - 1, 1));
            }} aria-label="이전 달" className="grid h-9 w-9 place-items-center rounded-full text-stone-600 active:bg-stone-200">
            ‹
          </button>
          <div className="flex-1 text-center">
            <div className="text-[17px] font-bold text-ink">
              {y}년 {m + 1}월 독서 습관
            </div>
            <div className="text-[12px] text-stone-500">
              {fmtDuration(monthSec)} · {readDays}일 읽음 · 목표 달성 {goalDays}일
            </div>
          </div>
          <button onClick={() => {
              setSlide("slide-from-right");
              setCursor(new Date(y, m + 1, 1));
            }} aria-label="다음 달" className="grid h-9 w-9 place-items-center rounded-full text-stone-600 active:bg-stone-200">
            ›
          </button>
          <button onClick={onClose} aria-label="닫기" className="ml-1 grid h-9 w-9 place-items-center rounded-full text-lg text-stone-500 active:bg-stone-200">
            ✕
          </button>
        </div>

        <div className="overflow-y-auto px-4 pb-8 pt-3">
          <div className="grid grid-cols-3 gap-2">
            {[
              { v: `${streak}일`, l: "연속 독서" },
              { v: `${best}일`, l: "최장 연속" },
              { v: readDays ? fmtDuration(monthSec / readDays) : "–", l: "읽은 날 평균" },
            ].map((x) => (
              <div key={x.l} className="paper-card rounded-xl p-3 text-center">
                <div className="text-[18px] font-bold text-ink">{x.v}</div>
                <div className="text-[11px] text-stone-500">{x.l}</div>
              </div>
            ))}
          </div>

          <div key={`${y}-${m}`} className={`mt-4 grid grid-cols-7 gap-1.5 text-center ${slide}`}>
            {WEEK.map((w, i) => (
              <span key={w} className={`text-[11px] font-semibold ${i === 6 ? "text-red-400" : i === 5 ? "text-sky-500" : "text-stone-500"}`}>
                {w}
              </span>
            ))}
            {Array.from({ length: lead }, (_, i) => (
              <span key={`l${i}`} />
            ))}
            {Array.from({ length: last.getDate() }, (_, i) => {
              const d = new Date(y, m, i + 1);
              const k = dayKey(d);
              const info = days.get(k);
              const bg = level(info?.sec ?? 0, !!info?.logged, goalSec);
              const strong = !!info && info.sec >= goalSec / 2;
              return (
                <div
                  key={k}
                  className={`flex aspect-square flex-col items-center justify-center rounded-lg border ${k === todayKey ? "border-emerald-600" : "border-stone-200"}`}
                  style={{ background: bg }}
                >
                  <span className={`text-[12px] font-semibold ${strong ? "text-white" : "text-stone-700"}`}>{i + 1}</span>
                  {info?.sec ? (
                    <span className={`text-[9px] leading-none ${strong ? "text-white/90" : "text-stone-600"}`}>{Math.round(info.sec / 60)}분</span>
                  ) : null}
                </div>
              );
            })}
          </div>
          <div className="mt-2 flex items-center justify-end gap-1.5 text-[10px] text-stone-500">
            적게
            {[0.15, 0.32, 0.6, 1].map((a) => (
              <span key={a} className="h-3 w-3 rounded" style={{ background: `rgb(var(--accent-600) / ${a})` }} />
            ))}
            목표 달성
          </div>

          <div className="paper-card mt-5 flex items-center gap-3 rounded-xl p-4">
            <div className="flex-1">
              <div className="text-[14px] font-semibold text-ink">하루 독서 목표</div>
              <div className="text-[12px] text-stone-500">채우는 순간 ‘오늘의 독서 완료’ 도장이 찍혀요</div>
              <button
                onClick={() => window.dispatchEvent(new Event(PREVIEW_EVENT))}
                className="mt-1 text-[12px] font-semibold text-red-700 underline"
              >
                도장 미리보기
              </button>
            </div>
            <button onClick={() => setDailyGoal(goal - 5)} className="grid h-9 w-9 place-items-center rounded-full border border-stone-300 text-lg text-stone-600" aria-label="5분 줄이기">
              −
            </button>
            <span className="w-14 text-center text-[17px] font-bold text-ink">{goal}분</span>
            <button onClick={() => setDailyGoal(goal + 5)} className="grid h-9 w-9 place-items-center rounded-full border border-stone-300 text-lg text-stone-600" aria-label="5분 늘리기">
              +
            </button>
          </div>
          <p className="mt-3 text-[11px] leading-relaxed text-stone-400">
            책 화면의 ‘읽기 시작’ 타이머 기록과 페이지 기록이 날짜별로 모입니다. 오늘 아직 안 읽었어도 어제까지 이어졌으면 연속 기록은 유지돼요.
          </p>
          {addDays(first, 0) > today && <p className="mt-2 text-center text-[12px] text-stone-400">아직 오지 않은 달이에요.</p>}
        </div>
      </div>
    </div>
  );
}
