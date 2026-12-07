import { useState } from "react";
import type { Book } from "../../types";
import { useTimerStore } from "../../store/useTimerStore";
import { useLibraryStore } from "../../store/useLibraryStore";
import { bookTimeStats, fmtDuration } from "../../lib/readingTime";

const WD = ["일", "월", "화", "수", "목", "금", "토"];

/** 책 상세: 읽기 시작 버튼 + 누적 독서 시간 + 기록 히스토리 */
export default function ReadingLogCard({ book }: { book: Book }) {
  const active = useTimerStore((s) => s.active);
  const start = useTimerStore((s) => s.start);
  const setOpen = useTimerStore((s) => s.setOpen);
  const removeSession = useLibraryStore((s) => s.removeSession);
  const [all, setAll] = useState(false);
  // 기록 히스토리는 기본으로 접어 둔다
  const [histOpen, setHistOpen] = useState(false);

  const stats = bookTimeStats(book);
  const isEbook = book.bookType === "전자책";
  const list = [...(book.sessions ?? [])].reverse();
  const shown = all ? list : list.slice(0, 5);
  const mine = active?.bookId === book.id;

  function onStart() {
    if (mine) return setOpen(true);
    if (active && !window.confirm("다른 책의 타이머가 진행 중이에요. 그 기록을 버리고 이 책으로 시작할까요?")) return;
    start(book.id, null);
  }

  return (
    <div className="paper-card rounded-xl border border-stone-200/60 p-4">
      <div className="flex items-center justify-between">
        <span className="text-xs font-medium text-stone-500">독서 기록</span>
        {stats.count > 0 && <span className="text-xs text-stone-500">{stats.count}회</span>}
      </div>

      <button
        onClick={onStart}
        className="mt-2.5 flex w-full items-center justify-center gap-2 rounded-xl bg-emerald-600 py-3 text-[15px] font-bold text-white shadow-sm active:opacity-80"
      >
        <svg width="16" height="16" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
          <path d="M8 5v14l11-7z" />
        </svg>
        {mine ? "진행 중인 타이머 열기" : "읽기 시작"}
      </button>

      {stats.totalSec > 0 && (
        <div className="mt-3 grid grid-cols-3 gap-2 text-center">
          <div>
            <div className="text-[17px] font-bold text-ink">{fmtDuration(stats.totalSec)}</div>
            <div className="text-[11px] text-stone-500">총 독서 시간</div>
          </div>
          <div>
            <div className="text-[17px] font-bold text-ink">
              {stats.perHour ? `${Math.round(stats.perHour)}${isEbook ? "%" : "쪽"}` : "–"}
            </div>
            <div className="text-[11px] text-stone-500">시간당</div>
          </div>
          <div>
            <div className="text-[17px] font-bold text-ink">{stats.etaSec ? fmtDuration(stats.etaSec) : "–"}</div>
            <div className="text-[11px] text-stone-500">완독까지 예상</div>
          </div>
        </div>
      )}

      {list.length > 0 && (
        <button
          onClick={() => setHistOpen((v) => !v)}
          aria-expanded={histOpen}
          className="mt-3 flex w-full items-center justify-between border-t border-stone-200 pt-2.5 text-[12px] font-semibold text-stone-500"
        >
          기록 히스토리 {list.length}개
          <span className={`transition-transform ${histOpen ? "rotate-180" : ""}`}>▾</span>
        </button>
      )}
      {histOpen && list.length > 0 && (
        <ul className="mt-1 divide-y divide-stone-200">
          {shown.map((s) => {
            const d = new Date(s.start);
            return (
              <li key={s.start} className="flex items-start gap-2 py-2 text-[13px]">
                <span className="w-[74px] flex-none text-stone-500">
                  {d.getMonth() + 1}.{d.getDate()} ({WD[d.getDay()]})
                  <br />
                  <span className="text-[11px]">
                    {String(d.getHours()).padStart(2, "0")}:{String(d.getMinutes()).padStart(2, "0")}
                  </span>
                </span>
                <span className="min-w-0 flex-1">
                  <span className="font-semibold text-stone-800">{s.sec ? fmtDuration(s.sec) : "페이지 기록"}</span>
                  {s.page != null && <span className="ml-1.5 text-stone-500">{isEbook ? `${s.page}%` : `p.${s.page}`}</span>}
                  {s.memo && <span className="mt-0.5 block whitespace-pre-wrap text-[12px] text-stone-600">{s.memo}</span>}
                </span>
                <button
                  onClick={() => window.confirm("이 기록을 지울까요?") && removeSession(book.id, s.start)}
                  aria-label="기록 삭제"
                  className="flex-none px-1 text-stone-300 active:text-red-500"
                >
                  ✕
                </button>
              </li>
            );
          })}
        </ul>
      )}
      {histOpen && list.length > 5 && (
        <button onClick={() => setAll((v) => !v)} className="mt-1 w-full py-1 text-[12px] font-semibold text-emerald-700">
          {all ? "접기" : `기록 ${list.length}개 모두 보기`}
        </button>
      )}
    </div>
  );
}
