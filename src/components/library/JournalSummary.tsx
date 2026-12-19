import { useMemo, useState } from "react";
import ReadingCalendar from "./ReadingCalendar";
import { startReading, useTimerStore } from "../../store/useTimerStore";
import HabitSheet from "./HabitSheet";
import CountUp from "../common/CountUp";
import { useLibraryStore } from "../../store/useLibraryStore";
import { DEFAULT_GOAL_MIN, addDays, currentStreak, dailyTotals, dayKey } from "../../lib/readingTime";
import type { Book, MindMap } from "../../types";
import TLink from "../common/TLink";
import { percentToPage } from "../../lib/progress";

interface JournalSummaryProps {
  books: Book[];
  mindMaps: MindMap[];
  /** 가장 최근에 기록한 '읽는 중' 책 */
  current?: Book;
}

const DAY_MS = 24 * 60 * 60 * 1000;

function finishedAt(b: Book): Date | null {
  if (b.status !== "완독") return null;
  return new Date(b.finishDate ?? b.createdAt);
}

function progressOf(b: Book): { percent: number; left: string | null } {
  const isEbook = b.bookType === "전자책";
  const total = isEbook ? 100 : b.pageCount ?? 0;
  const cur = b.currentPage ?? 0;
  if (total <= 0) return { percent: 0, left: null };
  const percent = Math.min(100, Math.round((cur / total) * 100));
  if (percent >= 100) return { percent, left: null };
  if (isEbook) {
    return {
      percent,
      left: b.pageCount ? `약 ${b.pageCount - percentToPage(cur, b.pageCount)}쪽 남음` : `${100 - percent}% 남음`,
    };
  }
  return { percent, left: `${Math.max(0, total - cur)}쪽 남음` };
}

/** 저널형 요약: 지금 읽는 책 · 이번 달 완독 · 마인드맵 기록 · 월별 완독 그래프 */
export default function JournalSummary({ books, mindMaps, current }: JournalSummaryProps) {
  const now = new Date();
  const [calendarOpen, setCalendarOpen] = useState(false);
  const [habitOpen, setHabitOpen] = useState(false);
  const readingNow = useTimerStore((st) => !!current && st.active?.bookId === current.id);
  const goal = useLibraryStore((st) => st.dailyGoalMin) ?? DEFAULT_GOAL_MIN;

  const habit = useMemo(() => {
    const days = dailyTotals(books);
    const t = new Date();
    const monday = addDays(t, -((t.getDay() + 6) % 7));
    const week = Array.from({ length: 7 }, (_, i) => {
      const d = addDays(monday, i);
      return { label: "월화수목금토일"[i], sec: days.get(dayKey(d))?.sec ?? 0, today: i === (t.getDay() + 6) % 7 };
    });
    return {
      todaySec: days.get(dayKey(t))?.sec ?? 0,
      streak: currentStreak(days),
      week,
      weekSec: week.reduce((a, w) => a + w.sec, 0),
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [books]);

  const stats = useMemo(() => {
    const months = Array.from({ length: 6 }, (_, i) => {
      const d = new Date(now.getFullYear(), now.getMonth() - 5 + i, 1);
      return { y: d.getFullYear(), m: d.getMonth(), count: 0 };
    });
    let thisYear = 0;
    for (const b of books) {
      const d = finishedAt(b);
      if (!d || Number.isNaN(d.getTime())) continue;
      if (d.getFullYear() === now.getFullYear()) thisYear += 1;
      const slot = months.find((s) => s.y === d.getFullYear() && s.m === d.getMonth());
      if (slot) slot.count += 1;
    }
    const thisMonth = months[5].count;
    const lastMonth = months[4].count;
    const nodeCount = mindMaps.reduce((s, m) => s + m.nodes.length, 0);
    const mappedBooks = mindMaps.filter((m) => m.nodes.length > 1).length;
    return { months, thisYear, thisMonth, lastMonth, nodeCount, mappedBooks };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [books, mindMaps]);

  const max = Math.max(1, ...stats.months.map((m) => m.count));
  const diff = stats.thisMonth - stats.lastMonth;
  const diffLabel =
    diff > 0 ? `지난달보다 ${diff}권 많음` : diff < 0 ? `지난달보다 ${-diff}권 적음` : "지난달과 같음";

  const prog = current ? progressOf(current) : null;
  const days = current
    ? Math.max(1, Math.floor((Date.now() - new Date(current.startDate ?? current.createdAt).getTime()) / DAY_MS) + 1)
    : 0;

  return (
    <div className="journal-summary flex flex-col gap-3">
      {current && prog && (
        <div className="relative">
        <TLink to={`/book/${current.id}`} className="paper-card block rounded-2xl p-4">
          <div className="flex items-center gap-2 text-[15px] font-semibold text-emerald-600">
            <svg aria-hidden="true" width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinejoin="round">
              <path d="M4 5.5c2.6-.9 5.3-.6 8 1.2 2.7-1.8 5.4-2.1 8-1.2v13c-2.6-.9-5.3-.6-8 1.2-2.7-1.8-5.4-2.1-8-1.2z" />
            </svg>
            <span className="flex-1">지금 읽는 중</span>
            <svg aria-hidden="true" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="#c7c7cc" strokeWidth="2.6" strokeLinecap="round">
              <path d="M9 5l7 7-7 7" />
            </svg>
          </div>
          <div className="mt-3 flex items-center gap-3.5">
            <div data-cover className="h-[76px] w-[52px] flex-none overflow-hidden rounded bg-stone-300 shadow-md">
              {current.coverUrl && <img src={current.coverUrl} alt="" className="h-full w-full object-cover" />}
            </div>
            <div className="flex min-w-0 flex-1 flex-col gap-0.5">
              <span className="truncate text-[17px] font-semibold text-stone-900">{current.title}</span>
              <span className="truncate text-[13px] text-stone-500">
                {current.author} · {days}일째
              </span>
              <div className="mt-0.5 flex items-baseline gap-1">
                <span className="text-[28px] font-bold leading-tight tracking-tight text-stone-900">{prog.percent}</span>
                <span className="text-[15px] font-semibold text-stone-500">%</span>
                {prog.left && <span className="ml-1.5 text-[13px] text-stone-500">{prog.left}</span>}
              </div>
            </div>
          </div>
        </TLink>
        {/* 카드에서 바로 읽기 시작 */}
        <button
          onClick={() => startReading(current.id)}
          aria-label={`${current.title} 읽기 시작`}
          className="absolute bottom-4 right-4 flex items-center gap-1 rounded-full bg-emerald-600 px-3.5 py-2 text-[13px] font-bold text-white shadow-md active:opacity-80"
        >
          {readingNow ? "⏱ 이어서" : "▶ 읽기"}
        </button>
        </div>
      )}

      <button
        type="button"
        onClick={() => setHabitOpen(true)}
        aria-label="오늘의 독서 — 눌러서 독서 습관 보기"
        className="paper-card flex items-center gap-4 rounded-2xl p-4 text-left active:opacity-80"
      >
        {(() => {
          const todayMin = Math.floor(habit.todaySec / 60);
          const ratio = Math.min(1, todayMin / goal);
          const R = 26;
          const C = 2 * Math.PI * R;
          const weekMax = Math.max(goal * 60, ...habit.week.map((w) => w.sec));
          return (
            <>
              <div className="relative grid h-[64px] w-[64px] flex-none place-items-center">
                <svg width="64" height="64" viewBox="0 0 64 64" className="-rotate-90">
                  <circle cx="32" cy="32" r={R} fill="none" stroke="rgb(var(--accent-600) / 0.15)" strokeWidth="7" />
                  <circle cx="32" cy="32" r={R} fill="none" stroke="rgb(var(--accent-600))" strokeWidth="7" strokeLinecap="round" strokeDasharray={C} strokeDashoffset={C * (1 - ratio)} />
                </svg>
                <span className="absolute text-[13px] font-bold text-stone-900">{Math.round(ratio * 100)}%</span>
              </div>
              <div className="flex min-w-0 flex-1 flex-col gap-0.5">
                <span className="text-[13px] font-semibold text-emerald-600">오늘의 독서</span>
                <span className="flex items-baseline gap-0.5">
                  <span className="text-[24px] font-bold leading-tight text-stone-900"><CountUp value={todayMin} /></span>
                  <span className="text-[13px] font-semibold text-stone-500">/ {goal}분</span>
                </span>
                <span className="truncate text-xs text-stone-500">
                  {habit.streak > 0 ? `🔥 ${habit.streak}일 연속` : "타이머로 첫 기록을"}
                </span>
                <span className="truncate text-xs text-stone-500">이번 주 {Math.round(habit.weekSec / 60)}분</span>
              </div>
              <div className="flex h-[56px] flex-none items-end gap-1" aria-hidden="true">
                {habit.week.map((w) => (
                  <div key={w.label} className="flex h-full w-2.5 flex-col items-center justify-end gap-0.5">
                    <div
                      className={`w-full rounded-sm ${w.sec >= goal * 60 ? "bg-emerald-600" : w.sec ? "bg-emerald-600/50" : "bg-stone-300"}`}
                      style={{ height: `${Math.max(3, (w.sec / weekMax) * 40)}px` }}
                    />
                    <span className={`text-[9px] ${w.today ? "font-bold text-stone-900" : "text-stone-400"}`}>{w.label}</span>
                  </div>
                ))}
              </div>
            </>
          );
        })()}
      </button>

      <div className="grid grid-cols-2 gap-3">
        <div className="paper-card flex flex-col gap-1 rounded-2xl p-4">
          <span className="text-[13px] font-semibold text-amber-600">이번 달 완독</span>
          <span className="flex items-baseline gap-0.5">
            <span className="text-[28px] font-bold leading-tight text-stone-900"><CountUp value={stats.thisMonth} /></span>
            <span className="text-[15px] font-semibold text-stone-500">권</span>
          </span>
          <span className="text-xs text-stone-500">{diffLabel}</span>
        </div>
        <div className="paper-card flex flex-col gap-1 rounded-2xl p-4">
          <span className="text-[13px] font-semibold" style={{ color: "#a855c7" }}>
            마인드맵 노드
          </span>
          <span className="flex items-baseline gap-0.5">
            <span className="text-[28px] font-bold leading-tight text-stone-900"><CountUp value={stats.nodeCount} /></span>
            <span className="text-[15px] font-semibold text-stone-500">개</span>
          </span>
          <span className="text-xs text-stone-500">책 {stats.mappedBooks}권에 기록</span>
        </div>
      </div>

      <button
        type="button"
        onClick={() => setCalendarOpen(true)}
        aria-label="월별 완독 — 눌러서 독서 달력 보기"
        className="paper-card flex flex-col gap-3 rounded-2xl p-4 text-left active:opacity-80"
      >
        <div className="flex w-full items-baseline justify-between">
          <span className="text-[15px] font-semibold text-stone-900">월별 완독</span>
          <span className="flex items-center gap-1 text-[13px] text-stone-500">
            {now.getFullYear()}년 · {stats.thisYear}권
            <svg aria-hidden="true" width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="#c7c7cc" strokeWidth="2.6" strokeLinecap="round">
              <path d="M9 5l7 7-7 7" />
            </svg>
          </span>
        </div>
        <div className="grid h-[96px] grid-cols-6 items-end gap-2.5" role="img" aria-label={`최근 6개월 완독: ${stats.months.map((m) => `${m.m + 1}월 ${m.count}권`).join(", ")}`}>
          {stats.months.map((m, i) => {
            const last = i === stats.months.length - 1;
            return (
              <div key={`${m.y}-${m.m}`} className="flex h-full flex-col items-center justify-end gap-1">
                <span className={`text-[11px] font-semibold ${m.count ? "text-stone-600" : "text-transparent"}`}>{m.count}</span>
                <div
                  className={`w-full rounded ${last ? "bg-emerald-600" : "bg-stone-300"}`}
                  style={{ height: `${Math.max(4, (m.count / max) * 56)}px` }}
                />
                <span className={`text-[11px] ${last ? "font-semibold text-stone-900" : "text-stone-500"}`}>{m.m + 1}월</span>
              </div>
            );
          })}
        </div>
      </button>
      {calendarOpen && <ReadingCalendar books={books} onClose={() => setCalendarOpen(false)} />}
      {habitOpen && <HabitSheet books={books} onClose={() => setHabitOpen(false)} />}
    </div>
  );
}
