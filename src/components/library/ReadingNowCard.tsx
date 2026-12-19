import type { Book } from "../../types";
import TLink from "../common/TLink";
import CountUp from "../common/CountUp";
import { useLibraryStore } from "../../store/useLibraryStore";
import { startReading, useTimerStore } from "../../store/useTimerStore";
import { fmtDuration, fmtSpeed, remainingInfo } from "../../lib/readingTime";

const DAY = 24 * 60 * 60 * 1000;

/** 서재 '읽는 중' 카드 — 며칠째 · 쪽수 · 시작일 · 노트 · 남은 쪽수 · 남은 시간(내 읽는 속도 기준) */
export default function ReadingNowCard({ book }: { book: Book }) {
  const notes = useLibraryStore((s) => {
    const nodes = (s.mindMaps.find((m) => m.bookId === book.id)?.nodes.length ?? 1) - 1;
    const quotes = s.reviews.find((r) => r.bookId === book.id)?.quotes.length ?? 0;
    return Math.max(0, nodes) + quotes;
  });
  const running = useTimerStore((s) => s.active?.bookId === book.id);
  const r = remainingInfo(book);
  const isEbook = r.unit === "%";
  const start = new Date(book.startDate ?? book.createdAt);
  const days = Math.max(1, Math.floor((Date.now() - new Date(start.getFullYear(), start.getMonth(), start.getDate()).getTime()) / DAY) + 1);
  const pct = r.total > 0 ? Math.min(100, Math.round((r.current / r.total) * 100)) : 0;

  return (
    <div className="w-[300px] max-w-[84vw] flex-none snap-start">
      <div className="paper-card overflow-hidden rounded-2xl">
        {/* 며칠째 · 현재 쪽수 */}
        <div className="flex items-baseline justify-between bg-stone-900 px-4 pb-2 pt-3 text-amber-400">
          <span className="text-[20px] font-extrabold"><CountUp value={days} />일째</span>
          <span className="text-[20px] font-extrabold tabular-nums">
            {isEbook ? `${r.current}%` : `p. ${r.current}`}
            {!isEbook && r.total > 0 && <span className="text-[13px] font-semibold text-amber-200/70"> / {r.total}</span>}
          </span>
        </div>
        <div className="h-1.5 bg-stone-900">
          <div className="h-full bg-amber-400" style={{ width: `${pct}%` }} />
        </div>

        <TLink to={`/book/${book.id}`} className="flex gap-3 p-4 pb-3">
          <div className="h-[104px] w-[72px] flex-none overflow-hidden rounded-md bg-stone-300 shadow-md">
            {book.coverUrl ? (
              <img src={book.coverUrl} alt="" className="h-full w-full object-cover" onError={(e) => (e.currentTarget.style.visibility = "hidden")} />
            ) : (
              <span className="grid h-full place-items-center p-1 text-center text-[11px] font-semibold text-stone-600">{book.title}</span>
            )}
          </div>
          <div className="flex min-w-0 flex-1 flex-col gap-1">
            <span className="line-clamp-2 text-[16px] font-bold leading-snug text-stone-900">{book.title}</span>
            <span className="text-[12px] text-stone-500">
              {start.getFullYear()}. {start.getMonth() + 1}. {start.getDate()}. 부터 읽는 중
            </span>
            <span className="text-[12px] text-stone-500">노트 {notes}개 · {pct}%</span>
            {r.total > 0 && (
              <span className="text-[13px] font-semibold text-stone-800">
                남은 <CountUp value={r.left} />
                {r.unit}
              </span>
            )}
          </div>
        </TLink>

        {/* 남은 시간 · 속도 · 바로 읽기 */}
        <div className="flex items-center gap-2 border-t border-stone-200/70 px-4 py-2.5">
          <div className="min-w-0 flex-1">
            <div className="flex items-center gap-1 text-[14px] font-bold text-stone-900">
              <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" aria-hidden="true">
                <circle cx="12" cy="13" r="8" /><path d="M12 9v4l2.5 2M9 2h6" />
              </svg>
              {r.etaSec ? `${fmtDuration(r.etaSec)} 남음` : r.left === 0 && r.total > 0 ? "다 읽었어요" : "남은 시간 계산 중"}
            </div>
            <div className="truncate text-[11px] text-stone-500">
              {r.pagesPerMin ? `내 속도 ${fmtSpeed(r.pagesPerMin, r.unit)}` : "타이머로 5분 이상 읽으면 속도를 계산해요"}
            </div>
          </div>
          <button
            onClick={() => startReading(book.id)}
            aria-label={`${book.title} 읽기 시작`}
            className="flex flex-none items-center gap-1 rounded-full bg-emerald-600 px-3.5 py-2 text-[13px] font-bold text-white shadow active:opacity-80"
          >
            {running ? "⏱ 이어서" : "▶ 읽기"}
          </button>
        </div>
      </div>
    </div>
  );
}
