import { useState, type ReactNode } from "react";
import type { Book } from "../../types";
import { startReading, useTimerStore } from "../../store/useTimerStore";
import { useLibraryStore } from "../../store/useLibraryStore";
import { useUndoStore } from "../../store/useUndoStore";
import { Smooth } from "../common/Collapse";
import { bookTimeStats, fmtDuration, fmtSpeed, remainingInfo } from "../../lib/readingTime";

const WD = ["일", "월", "화", "수", "목", "금", "토"];

/** 책 상세 '독서 기록': 진행률(children) · 시간 · 속도 · 남은 분량 · 읽기 시작 · 히스토리를 한 카드에 */
export default function ReadingLogCard({ book, days, children }: { book: Book; days?: number | null; children?: ReactNode }) {
  const active = useTimerStore((s) => s.active);
  const removeSession = useLibraryStore((s) => s.removeSession);
  const [all, setAll] = useState(false);
  // 기록 히스토리는 기본으로 접어 둔다
  const [histOpen, setHistOpen] = useState(false);

  const stats = bookTimeStats(book);
  const rem = remainingInfo(book);
  const isEbook = book.bookType === "전자책";
  const list = [...(book.sessions ?? [])].reverse();
  const shown = all ? list : list.slice(0, 5);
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

      {list.length > 0 && (
        <button
          onClick={() => setHistOpen((v) => !v)}
          aria-expanded={histOpen}
          className="mt-3 flex w-full items-center justify-between border-t border-stone-200 pt-2.5 text-[12px] font-semibold text-stone-500"
        >
          기록 히스토리 {list.length}개
          <span className={`transition-transform duration-300 ${histOpen ? "rotate-180" : ""}`}>▾</span>
        </button>
      )}
      {list.length > 0 && (
        <Smooth open={histOpen}>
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
                  onClick={() => {
                    // 13 삭제 되돌리기
                    const before = book.sessions ?? [];
                    removeSession(book.id, s.start);
                    useUndoStore.getState().show("독서 기록 삭제됨", () =>
                      useLibraryStore.getState().updateBook(book.id, { sessions: before })
                    );
                  }}
                  aria-label="기록 삭제"
                  className="flex-none px-1 text-stone-300 active:text-red-500"
                >
                  ✕
                </button>
              </li>
            );
          })}
        </ul>
        </Smooth>
      )}
      {histOpen && list.length > 5 && (
        <button onClick={() => setAll((v) => !v)} className="mt-1 w-full py-1 text-[12px] font-semibold text-emerald-700">
          {all ? "접기" : `기록 ${list.length}개 모두 보기`}
        </button>
      )}
    </div>
  );
}
