import { useEffect, useState } from "react";
import { elapsedMs, useTimerStore } from "../../store/useTimerStore";
import { useLibraryStore } from "../../store/useLibraryStore";
import { DEFAULT_GOAL_MIN, dailyTotals, dayKey, goalStreak } from "../../lib/readingTime";
import GoalStamp from "./GoalStamp";

const KEY = "chaekgalpi-goal-stamp";
/** 미리보기용: window.dispatchEvent(new Event(PREVIEW_EVENT)) */
export const PREVIEW_EVENT = "chaekgalpi:goal-stamp-preview";

type Shown = { todaySec: number; streak: number; last7: boolean[]; restarted: boolean };

/**
 * 오늘 읽은 시간(저장된 기록 + 지금 타이머)이 하루 목표를 넘는 순간, 하루 한 번 도장을 띄운다.
 */
export default function GoalWatcher() {
  const active = useTimerStore((s) => s.active);
  const books = useLibraryStore((s) => s.books);
  const goalMin = useLibraryStore((s) => s.dailyGoalMin) ?? DEFAULT_GOAL_MIN;
  const [shown, setShown] = useState<Shown | null>(null);

  function compute(extraSec: number): Shown {
    const days = dailyTotals(books);
    const saved = days.get(dayKey(new Date()))?.sec ?? 0;
    const g = goalStreak(days, goalMin * 60, extraSec);
    return { todaySec: saved + extraSec, ...g };
  }

  // 타이머가 도는 동안 1초마다 확인
  useEffect(() => {
    if (!active?.runningSince) return;
    const check = () => {
      const today = dayKey(new Date());
      try {
        if (localStorage.getItem(KEY) === today) return;
      } catch {
        /* 저장소를 못 쓰면 이번 실행에서만 기억 */
      }
      const startedToday = dayKey(active.startedAt) === today;
      const extra = startedToday ? Math.floor(elapsedMs(active) / 1000) : 0;
      const info = compute(extra);
      if (info.todaySec >= goalMin * 60) {
        try {
          localStorage.setItem(KEY, today);
        } catch {
          /* 무시 */
        }
        setShown(info);
      }
    };
    check();
    const id = window.setInterval(check, 1000);
    return () => window.clearInterval(id);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [active?.runningSince, active?.startedAt, books, goalMin]);

  // 독서 습관 화면의 '미리보기'
  useEffect(() => {
    const onPreview = () => {
      const info = compute(0);
      setShown({ ...info, todaySec: Math.max(info.todaySec, goalMin * 60), streak: Math.max(1, info.streak), last7: info.last7.map((v, i) => (i === 6 ? true : v)) });
    };
    window.addEventListener(PREVIEW_EVENT, onPreview);
    return () => window.removeEventListener(PREVIEW_EVENT, onPreview);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [books, goalMin]);

  if (!shown) return null;
  return <GoalStamp goalMin={goalMin} {...shown} onClose={() => setShown(null)} />;
}
