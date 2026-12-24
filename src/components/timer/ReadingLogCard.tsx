import { useState, type ReactNode } from "react";
import type { Book } from "../../types";
import { startReading, useTimerStore } from "../../store/useTimerStore";
import { Smooth } from "../common/Collapse";
import SessionTimeline from "./SessionTimeline";
import { bookTimeStats, fmtDuration, fmtSpeed, remainingInfo } from "../../lib/readingTime";

/** 책 상세 '독서 기록': 진행률(children) · 시간 · 속도 · 남은 분량 · 읽기 시작 · 히스토리를 한 카드에 */
export default function ReadingLogCard({ book, days, children }: { book: Book; days?: number | null; children?: ReactNode }) {
  const active = useTimerStore((s) => s.active);
  // 기록 히스토리는 기본으로 접어 둔다
  const [histOpen, setHistOpen] = useState(false);

  const stats = bookTimeStats(book);
  const rem = remainingInfo(book);
  const isEbook = book.bookType === "전자책";
  const list = [...(book.sessions ?? [])].reverse();
  const mine = active?.bookId === book.id;

  function onStart() {
    startReading(book.id);
  }

  return (
    <div className="paper-card rounded-xl border border-stone-200/60 p-4">
      <div className="flex items-center justify-between">
        <span className="text-xs font-medium text-stone-500">독서 기록</span>
        <span className="text-xs text-stone-500">
          {days != null && <b className="font-semibold text-amber-600">{days}일째</b>}
          {stats.count > 0 && ` · ${stats.count}회`}
        </span>
      </div>

      {/* 진행률 · 지금 쪽수 */}
      {children}

      {/* 한눈에: 독서 시간 · 속도 · 남은 쪽수 · 남은 시간 */}
      <div className="mt-3 grid grid-cols-2 gap-2">
        {[
          { label: "총 독서 시간", value: stats.totalSec > 0 ? fmtDuration(stats.totalSec) : "–" },
          { label: "읽는 속도", value: stats.perHour ? fmtSpeed(stats.perHour / 60, isEbook ? "%" : "쪽") : "–" },
          {
            label: isEbook ? "남은 진도" : "남은 쪽수",
            value: rem.total > 0 ? (rem.left > 0 ? `${rem.left}${rem.unit}` : "다 읽음") : "–",
          },
          { label: "완독까지", value: stats.etaSec ? `약 ${fmtDuration(stats.etaSec)}` : rem.total > 0 && rem.left === 0 ? "완료" : "–" },
        ].map((x) => (
          <div key={x.label} className="rounded-xl bg-stone-900/[0.04] px-3 py-2">
            <div className="text-[11px] text-stone-500">{x.label}</div>
            <div className="text-[15px] font-bold leading-snug text-ink">{x.value}</div>
          </div>
        ))}
      </div>
      {!stats.perHour && (
        <p className="mt-1.5 text-[11px] text-stone-400">타이머로 5분 이상 읽으면 속도와 완독까지 남은 시간을 계산해요.</p>
      )}

      <button
        onClick={onStart}
        className="mt-2.5 flex w-full items-center justify-center gap-2 rounded-xl bg-emerald-600 py-3 text-[15px] font-bold text-white shadow-sm active:opacity-80"
      >
        <svg width="16" height="16" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
          <path d="M8 5v14l11-7z" />
        </svg>
        {mine ? "진행 중인 타이머 열기" : "읽기 시작"}
      </button>

      <button
        onClick={() => setHistOpen((v) => !v)}
        aria-expanded={histOpen}
        className="mt-3 flex w-full items-center justify-between border-t border-stone-200 pt-2.5 text-[12px] font-semibold text-stone-500"
      >
        읽은 기록 {list.length > 0 ? `${list.length}건` : ""}
        <span className={`transition-transform duration-300 ${histOpen ? "rotate-180" : ""}`}>▾</span>
      </button>
      <Smooth open={histOpen}>
        <SessionTimeline book={book} />
      </Smooth>
    </div>
  );
}
