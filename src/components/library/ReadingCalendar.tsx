import { useEffect, useMemo, useState } from "react";
import { Link } from "react-router-dom";
import type { Book } from "../../types";
import StatsPanel from "./StatsPanel";
import { useIndicator } from "../../lib/useIndicator";

interface Props {
  books: Book[];
  onClose: () => void;
}

const DAY = 24 * 60 * 60 * 1000;
const WEEK = ["월", "화", "수", "목", "금", "토", "일"];
const MAX_LANES = 4;
/** 막대는 완독일 기준 최대 30일까지만 (오래 묵힌 기간은 표시하지 않음) */
const MAX_SPAN_DAYS = 30;
// 책마다 구분되는 차분한 색 (테마와 무관하게 읽히도록 중간 채도)
const COLORS = ["#e8a87c", "#85c1a8", "#8fb3de", "#d4a5d9", "#e6c86e", "#f19c9c", "#9fd0d6", "#b7c48a"];

const dayStart = (d: Date) => new Date(d.getFullYear(), d.getMonth(), d.getDate());
const parse = (s?: string) => {
  if (!s) return null;
  const d = new Date(s);
  return Number.isNaN(d.getTime()) ? null : dayStart(d);
};
const colorOf = (id: string) => {
  let h = 0;
  for (const c of id) h = (h * 31 + c.charCodeAt(0)) >>> 0;
  return COLORS[h % COLORS.length];
};
const clampStart = (s: Date, end: Date) => {
  const min = new Date(end.getFullYear(), end.getMonth(), end.getDate() - (MAX_SPAN_DAYS - 1));
  return s < min ? min : s;
};
const md = (d: Date) => `${d.getMonth() + 1}.${d.getDate()}`;

interface Span {
  book: Book;
  start: Date;
  end: Date;
  done: boolean;
}

/** 읽기 시작한 날 ~ 완독한 날을 막대로 보여주는 월간 달력 */
export default function ReadingCalendar({ books, onClose }: Props) {
  const today = dayStart(new Date());
  const [cursor, setCursor] = useState(() => new Date(today.getFullYear(), today.getMonth(), 1));
  const [showReading, setShowReading] = useState(false);
  const [view, setView] = useState<"calendar" | "stats">("calendar");
  const [slide, setSlide] = useState("");
  const viewInd = useIndicator<HTMLDivElement>(view);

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

  const spans = useMemo<Span[]>(() => {
    const out: Span[] = [];
    for (const b of books) {
      if (b.status === "완독") {
        const end = parse(b.finishDate) ?? parse(b.createdAt);
        if (!end) continue;
        const s = parse(b.startDate);
        out.push({ book: b, start: s && s <= end ? clampStart(s, end) : end, end, done: true });
      } else if (b.status === "읽는중" && showReading) {
        const s = parse(b.startDate) ?? parse(b.createdAt);
        if (s) out.push({ book: b, start: s <= today ? clampStart(s, today) : today, end: today, done: false });
      }
    }
    return out;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [books, showReading]);

  const y = cursor.getFullYear();
  const m = cursor.getMonth();
  const monthStart = new Date(y, m, 1);
  const monthEnd = new Date(y, m + 1, 0);
  const gridStart = new Date(y, m, 1 - ((monthStart.getDay() + 6) % 7));
  const weeks = Math.ceil((Math.round((monthEnd.getTime() - gridStart.getTime()) / DAY) + 1) / 7);

  const weekRows = Array.from({ length: weeks }, (_, w) => {
    const ws = new Date(gridStart.getFullYear(), gridStart.getMonth(), gridStart.getDate() + w * 7);
    const we = new Date(ws.getFullYear(), ws.getMonth(), ws.getDate() + 6);
    const segs = spans
      .filter((s) => s.start <= we && s.end >= ws)
      .map((s) => {
        const a = s.start < ws ? ws : s.start;
        const b = s.end > we ? we : s.end;
        return {
          ...s,
          col: Math.round((a.getTime() - ws.getTime()) / DAY),
          len: Math.round((b.getTime() - a.getTime()) / DAY) + 1,
          cutL: s.start < ws,
          cutR: s.end > we,
        };
      })
      // 완독한 책을 먼저 줄에 배치 (읽는 중인 긴 막대가 가리지 않게)
      .sort((p, q) => Number(q.done) - Number(p.done) || p.col - q.col || q.len - p.len);
    const lanes: number[] = []; // 각 줄의 마지막 점유 칸
    const placed: (typeof segs[number] & { lane: number })[] = [];
    const hidden = Array(7).fill(0) as number[];
    for (const s of segs) {
      let lane = lanes.findIndex((last) => last < s.col);
      if (lane === -1) lane = lanes.length;
      lanes[lane] = s.col + s.len - 1;
      if (lane < MAX_LANES) placed.push({ ...s, lane });
      else for (let i = s.col; i < s.col + s.len; i++) hidden[i] += 1;
    }
    // 완독한 날 칸에 띄울 표지
    const covers: Book[][] = Array.from({ length: 7 }, () => []);
    for (const sp of spans) {
      if (!sp.done || sp.end < ws || sp.end > we) continue;
      covers[Math.round((sp.end.getTime() - ws.getTime()) / DAY)].push(sp.book);
    }
    const hasCovers = covers.some((c) => c.length);
    return { ws, placed, hidden, covers, hasCovers, laneCount: Math.min(MAX_LANES, lanes.length) };
  });

  const inMonth = spans
    .filter((s) => s.start <= monthEnd && s.end >= monthStart)
    .sort((a, b) => Number(b.done) - Number(a.done) || b.end.getTime() - a.end.getTime());
  const doneCount = inMonth.filter((s) => s.done && s.end >= monthStart && s.end <= monthEnd).length;

  // 09 넘김 방향: 다음 달은 오른쪽에서, 이전 달은 왼쪽에서
  const move = (n: number) => {
    setSlide(n > 0 ? "slide-from-right" : "slide-from-left");
    setCursor(new Date(y, m + n, 1));
  };

  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center bg-black/40 sm:items-center" onClick={onClose}>
      <div
        role="dialog"
        aria-label="독서 달력"
        className="paper-texture flex max-h-[92vh] w-full max-w-lg flex-col overflow-hidden rounded-t-3xl shadow-2xl sm:rounded-3xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center gap-2 border-b border-stone-200 px-4 py-3">
          <button onClick={() => move(-1)} aria-label="이전 달" className="grid h-9 w-9 place-items-center rounded-full text-stone-600 active:bg-stone-200">
            ‹
          </button>
          <div className="flex-1 text-center">
            <div className="text-[17px] font-bold text-ink">
              {y}년 {m + 1}월
            </div>
            <div className="text-[12px] text-stone-500">
              완독 {doneCount}권{showReading ? ` · 읽은 책 ${inMonth.length}권` : ""}
            </div>
          </div>
          <button onClick={() => move(1)} aria-label="다음 달" className="grid h-9 w-9 place-items-center rounded-full text-stone-600 active:bg-stone-200">
            ›
          </button>
          <button onClick={onClose} aria-label="닫기" className="ml-1 grid h-9 w-9 place-items-center rounded-full text-lg text-stone-500 active:bg-stone-200">
            ✕
          </button>
        </div>

        <div ref={viewInd.ref} className="relative flex gap-1 border-b border-stone-200 px-4 py-2" role="tablist">
          {/* 02 고른 탭 배경이 미끄러져 간다 */}
          {viewInd.style && (
            <span
              className="absolute top-2 bottom-2 rounded-full bg-stone-900 transition-[left,width] duration-300 ease-[cubic-bezier(.3,1.3,.4,1)]"
              style={{ left: viewInd.style.left, width: viewInd.style.width }}
            />
          )}
          {(
            [
              ["calendar", "달력"],
              ["stats", "통계"],
            ] as const
          ).map(([v, label]) => (
            <button
              key={v}
              role="tab"
              aria-selected={view === v}
              onClick={() => setView(v)}
              data-tab={v}
              className={`relative flex-1 rounded-full py-1.5 text-[13px] font-semibold transition-colors duration-300 ${view === v ? "text-white" : "text-stone-500"}`}
            >
              {label}
            </button>
          ))}
        </div>

        {view === "stats" ? (
          <div className="overflow-y-auto px-3 pb-6 pt-3">
            <StatsPanel books={books} month={cursor} />
          </div>
        ) : (
        <div className="overflow-y-auto px-3 pb-6 pt-2">
          <label className="mb-2 flex items-center justify-end gap-1.5 px-1 text-[12px] text-stone-500">
            <input type="checkbox" checked={showReading} onChange={(e) => setShowReading(e.target.checked)} />
            읽는 중인 책도 표시
          </label>
          <div className="grid grid-cols-7 pb-1 text-center text-[11px] font-semibold text-stone-500">
            {WEEK.map((d, i) => (
              <span key={d} className={i === 6 ? "text-red-400" : i === 5 ? "text-sky-500" : ""}>
                {d}
              </span>
            ))}
          </div>

          <div key={`${y}-${m}`} className={slide} style={{ overflow: "hidden" }}>
          {weekRows.map(({ ws, placed, hidden, covers, hasCovers, laneCount }) => {
            const off = hasCovers ? 3 : 2; // 막대가 시작하는 줄
            return (
            <div
              key={ws.toISOString()}
              className="grid grid-cols-7 border-t border-stone-200"
              style={{
                gridTemplateRows: `22px ${hasCovers ? "52px " : ""}repeat(${laneCount}, 18px) 14px`,
                rowGap: 2,
                minHeight: 64,
              }}
            >
              {Array.from({ length: 7 }, (_, i) => {
                const d = new Date(ws.getFullYear(), ws.getMonth(), ws.getDate() + i);
                const out = d.getMonth() !== m;
                const isToday = d.getTime() === today.getTime();
                return (
                  <span
                    key={i}
                    style={{ gridColumn: i + 1, gridRow: 1 }}
                    className={`pt-1 text-center text-[12px] ${out ? "text-stone-300" : "text-stone-700"}`}
                  >
                    <span className={isToday ? "inline-grid h-5 w-5 place-items-center rounded-full bg-emerald-600 font-bold text-white" : ""}>
                      {d.getDate()}
                    </span>
                  </span>
                );
              })}
              {covers.map((list, i) =>
                list.length ? (
                  <Link
                    key={`c${i}`}
                    to={`/book/${list[0].id}`}
                    title={list.map((b) => b.title).join(", ")}
                    style={{ gridColumn: i + 1, gridRow: 2 }}
                    className="relative mx-auto block h-[50px] w-[35px]"
                  >
                    {list.length > 1 && (
                      <span className="absolute -right-1 -top-1 h-[50px] w-[35px] rounded-[3px] bg-stone-400/70 shadow" aria-hidden="true" />
                    )}
                    <span
                      className="relative grid h-full w-full place-items-center overflow-hidden rounded-[3px] text-[10px] font-bold text-stone-800"
                      style={{
                        background: colorOf(list[0].id),
                        boxShadow: `0 0 0 2px ${colorOf(list[0].id)}, 0 2px 5px rgba(0,0,0,.25)`,
                      }}
                    >
                      {list[0].coverUrl ? (
                        <img
                          src={list[0].coverUrl}
                          alt=""
                          className="h-full w-full object-cover"
                          loading="lazy"
                          onError={(e) => (e.currentTarget.style.visibility = "hidden")}
                        />
                      ) : (
                        list[0].title.slice(0, 2)
                      )}
                    </span>
                    {list.length > 1 && (
                      <span className="absolute -bottom-1 -right-1.5 rounded-full bg-stone-900 px-1 text-[9px] font-bold leading-[14px] text-white">
                        {list.length}
                      </span>
                    )}
                  </Link>
                ) : null
              )}
              {placed.map((s) => (
                <Link
                  key={s.book.id}
                  to={`/book/${s.book.id}`}
                  title={`${s.book.title} (${md(s.start)} ~ ${s.done ? md(s.end) : "읽는 중"})`}
                  style={{
                    gridColumn: `${s.col + 1} / span ${s.len}`,
                    gridRow: s.lane + off,
                    background: colorOf(s.book.id),
                    opacity: s.done ? 1 : 0.55,
                    borderTopLeftRadius: s.cutL ? 0 : 6,
                    borderBottomLeftRadius: s.cutL ? 0 : 6,
                    borderTopRightRadius: s.cutR ? 0 : 6,
                    borderBottomRightRadius: s.cutR ? 0 : 6,
                    marginLeft: s.cutL ? 0 : 2,
                    marginRight: s.cutR ? 0 : 2,
                  }}
                  className="flex min-w-0 items-center gap-1 overflow-hidden px-1 text-[10px] font-semibold leading-none text-stone-900"
                >
                  <span className="truncate">{s.book.title}</span>
                  {s.done && !s.cutR && <span className="ml-auto flex-none">✓</span>}
                </Link>
              ))}
              {hidden.map((n, i) =>
                n ? (
                  <span key={`h${i}`} style={{ gridColumn: i + 1, gridRow: laneCount + off }} className="text-center text-[9px] text-stone-500">
                    +{n}
                  </span>
                ) : null
              )}
            </div>
            );
          })}
          </div>

          <h3 className="mb-2 mt-5 px-1 text-[13px] font-semibold text-stone-600">이 달에 읽은 책</h3>
          {inMonth.length === 0 ? (
            <p className="px-1 text-[13px] text-stone-400">기록된 독서가 없어요. 책의 상태를 ‘읽는중’/‘완독’으로 바꾸면 날짜가 기록됩니다.</p>
          ) : (
            <ul className="flex flex-col gap-2">
              {inMonth.map((s) => {
                const days = Math.round((s.end.getTime() - s.start.getTime()) / DAY) + 1;
                return (
                  <li key={s.book.id}>
                    <Link to={`/book/${s.book.id}`} className="paper-card flex items-center gap-3 rounded-xl p-2.5">
                      <span className="h-11 w-1.5 flex-none rounded-full" style={{ background: colorOf(s.book.id) }} />
                      <div className="h-12 w-8 flex-none overflow-hidden rounded bg-stone-300 shadow">
                        {s.book.coverUrl && <img src={s.book.coverUrl} alt="" className="h-full w-full object-cover" loading="lazy" />}
                      </div>
                      <div className="min-w-0 flex-1">
                        <div className="truncate text-[14px] font-semibold text-stone-900">{s.book.title}</div>
                        <div className="truncate text-[12px] text-stone-500">
                          {md(s.start)} ~ {s.done ? md(s.end) : "읽는 중"} · {days}일
                          {s.book.rating ? ` · ★${s.book.rating}` : ""}
                        </div>
                      </div>
                      {s.done && <span className="flex-none rounded-full bg-emerald-600/10 px-2 py-0.5 text-[11px] font-semibold text-emerald-700">완독</span>}
                    </Link>
                  </li>
                );
              })}
            </ul>
          )}
        </div>
        )}
      </div>
    </div>
  );
}
