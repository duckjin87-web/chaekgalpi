import { useRewardStore } from "./SessionReward";
import { useEffect, useRef, useState } from "react";
import { useLocation, useNavigate } from "react-router-dom";
import { elapsedMs, useTimerStore } from "../../store/useTimerStore";
import { useLibraryStore } from "../../store/useLibraryStore";
import { DEFAULT_GOAL_MIN, dailyTotals, dayKey, fmtClock, fmtDuration, fmtSpeed } from "../../lib/readingTime";
import MindMapEditor from "../mindmap/MindMapEditor";
import PageWheel from "./PageWheel";
import PlayPauseIcon from "../common/PlayPauseIcon";
import { percentToPage } from "../../lib/progress";

const TAB_ROUTES = ["/", "/wish", "/recover"];

function beep() {
  try {
    const Ctx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    const ctx = new Ctx();
    [0, 0.35, 0.7].forEach((t) => {
      const o = ctx.createOscillator();
      const g = ctx.createGain();
      o.frequency.value = 880;
      g.gain.setValueAtTime(0.25, ctx.currentTime + t);
      g.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + t + 0.3);
      o.connect(g).connect(ctx.destination);
      o.start(ctx.currentTime + t);
      o.stop(ctx.currentTime + t + 0.3);
    });
    setTimeout(() => void ctx.close(), 1500);
  } catch {
    /* 소리 못 내는 환경 */
  }
  navigator.vibrate?.([200, 100, 200]);
}

/** 전체 화면 독서 타이머 + 접었을 때 떠 있는 작은 알약 */
export default function ReadingTimer() {
  const { active, open, pause, resume, setTarget, setOpen, stop, discard, mapOpen, setMapOpen, finishReq } = useTimerStore();
  const book = useLibraryStore((s) => (active ? s.books.find((b) => b.id === active.bookId) : undefined));
  const goal = useLibraryStore((s) => s.dailyGoalMin) ?? DEFAULT_GOAL_MIN;
  const logSession = useLibraryStore((s) => s.logSession);
  const { pathname } = useLocation();
  const navigate = useNavigate();
  const [, tick] = useState(0);
  const [finishing, setFinishing] = useState(false);
  const [askCancel, setAskCancel] = useState(false);
  const [page, setPage] = useState(0);
  const [memo, setMemo] = useState("");
  // 타이머 아래로 스크롤하면 그 책의 마인드맵 — 처음 내려갈 때 한 번만 그린다
  const scrollRef = useRef<HTMLDivElement>(null);
  const mapRef = useRef<HTMLDivElement>(null);
  const [showMap, setShowMap] = useState(false);
  const [scrolled, setScrolled] = useState(false);
  const firedRef = useRef(false);
  const swipeRef = useRef<number | null>(null);

  // 미니 바의 '종료' → 큰 화면에서 쪽수 입력
  useEffect(() => {
    if (!finishReq || !active) return;
    useTimerStore.getState().pause();
    setPage(book?.currentPage ?? 0);
    setMemo("");
    setFinishing(true);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [finishReq]);

  const running = !!active?.runningSince;
  useEffect(() => {
    if (!running) return;
    const id = window.setInterval(() => tick((n) => n + 1), 500);
    return () => window.clearInterval(id);
  }, [running]);

  // 책이 지워졌으면 타이머도 정리
  useEffect(() => {
    if (active && !book) discard();
  }, [active, book, discard]);

  const ms = active ? elapsedMs(active) : 0;
  const targetMs = active?.targetMin ? active.targetMin * 60000 : null;
  const reached = targetMs !== null && ms >= targetMs;

  useEffect(() => {
    if (!active) firedRef.current = false;
    else if (reached && running && !firedRef.current) {
      firedRef.current = true;
      beep();
    } else if (!reached) firedRef.current = false;
  }, [active, reached, running]);

  if (!active || !book) return null;

  const isEbook = book.bookType === "전자책";
  const total = isEbook ? 100 : book.pageCount ?? 0;

  const clockText = targetMs !== null && !reached ? fmtClock(targetMs - ms) : (reached ? "+" : "") + fmtClock(reached && targetMs ? ms - targetMs : ms);

  /** 음악 앱 '지금 재생 중' 같은 바 — 누르면 큰 타이머 */
  const bar = (where: "float" | "top") => (
    <div
      role="button"
      tabIndex={0}
      onClick={() => useTimerStore.setState({ open: true, mapOpen: false })}
      onKeyDown={(e) => e.key === "Enter" && useTimerStore.setState({ open: true, mapOpen: false })}
      aria-label="큰 타이머 열기"
      className={`flex items-center gap-2.5 bg-stone-900/95 text-white shadow-xl backdrop-blur ${
        where === "float" ? "rounded-2xl py-2 pl-2 pr-2.5" : "rounded-xl py-1.5 pl-1.5 pr-2"
      }`}
    >
      <div className="h-10 w-7 flex-none overflow-hidden rounded bg-stone-600">
        {book.coverUrl && <img src={book.coverUrl} alt="" className="h-full w-full object-cover" onError={(e) => (e.currentTarget.style.display = "none")} />}
      </div>
      <div className="min-w-0 flex-1">
        <div className="truncate text-[13px] font-semibold">{book.title}</div>
        <div className="flex items-center gap-1.5 font-mono text-[13px] tabular-nums text-white/75">
          <span className={`h-1.5 w-1.5 rounded-full ${running ? "animate-pulse bg-emerald-400" : "bg-amber-400"}`} />
          {clockText}
          {targetMs !== null && <span className="font-sans text-[11px] text-white/50">· {active.targetMin}분 목표</span>}
          {book.currentPage ? (
            <span className="font-sans text-[11px] text-white/50">· {isEbook ? `${book.currentPage}%` : `p.${book.currentPage}`}부터</span>
          ) : null}
        </div>
      </div>
      <button
        onClick={(e) => {
          e.stopPropagation();
          if (running) pause();
          else resume();
        }}
        aria-label={running ? "일시정지" : "계속"}
        className="grid h-9 w-9 place-items-center rounded-full bg-white/10"
      >
        <PlayPauseIcon playing={running} size={14} />
      </button>
      <button
        onClick={(e) => {
          e.stopPropagation();
          useTimerStore.getState().requestFinish();
        }}
        className="h-9 rounded-full bg-emerald-600 px-3 text-[13px] font-bold text-white"
      >
        종료
      </button>
    </div>
  );

  // 12 중간에 되돌리기: 큰 화면은 늘 그려 두고 위아래로만 미끄러뜨린다 → 전환 중에 다시 눌러도 그 자리에서 돌아섬
  const barBottom = TAB_ROUTES.includes(pathname) ? 76 : 12;
  const floatBar = (
    <div
      className="fixed inset-x-3 z-[55] transition-[transform,opacity] duration-300 ease-[cubic-bezier(.2,.8,.2,1)]"
      style={{
        bottom: `calc(env(safe-area-inset-bottom) + ${barBottom}px)`,
        transform: open ? "translateY(140%)" : "none",
        opacity: open ? 0 : 1,
        pointerEvents: open ? "none" : "auto",
      }}
      aria-hidden={open}
    >
      {bar("float")}
    </div>
  );
  const sheetStyle: React.CSSProperties = {
    paddingTop: "env(safe-area-inset-top)",
    paddingBottom: "env(safe-area-inset-bottom)",
    transform: open ? "none" : "translateY(100%)",
    transition: "transform .42s cubic-bezier(.2,.8,.2,1)",
    pointerEvents: open ? "auto" : "none",
  };

  // 전체 화면 마인드맵 — 위에 타이머 바(누르면 큰 타이머), 아래는 마인드맵 도구 자리
  if (mapOpen && !finishing) {
    return (
      <>
      {floatBar}
      <div className="paper-texture fixed inset-0 z-[60] flex flex-col" style={sheetStyle} aria-hidden={!open}>
        <div className="flex flex-none items-center gap-2 px-2 py-2">
          <button onClick={() => setOpen(false)} aria-label="작게 보기" className="grid h-9 w-9 flex-none place-items-center rounded-full text-stone-600 active:bg-stone-200">
            <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round"><path d="M6 9l6 6 6-6" /></svg>
          </button>
          <div className="min-w-0 flex-1">{bar("top")}</div>
        </div>
        <div className="min-h-0 flex-1 px-2 pb-2">
          <MindMapEditor bookId={book.id} />
        </div>
      </div>
      </>
    );
  }

  const chips = Array.from(new Set<number | null>([null, 10, 20, 30, goal]));
  const shown = targetMs !== null ? (reached ? ms - targetMs : targetMs - ms) : ms;
  const ratio = targetMs ? Math.min(1, ms / targetMs) : (ms % 3600000) / 3600000;
  const R = 112;
  const C = 2 * Math.PI * R;

  function openFinish() {
    pause();
    setPage(book?.currentPage ?? 0);
    setMemo("");
    setFinishing(true);
  }

  function save() {
    const r = stop();
    setFinishing(false);
    if (!r) return;
    const fromPage = book?.currentPage ?? 0;
    const savedPage = page > 0 && page !== (book?.currentPage ?? -1) ? Math.max(0, total ? Math.min(total, page) : page) : undefined;
    const todayBefore = dailyTotals(useLibraryStore.getState().books).get(dayKey(new Date()))?.sec ?? 0;
    const startedToday = dayKey(r.startedAt) === dayKey(new Date());
    useRewardStore.getState().show({
      title: book?.title ?? "",
      sec: r.sec,
      isEbook,
      fromPage,
      toPage: savedPage ?? fromPage,
      total,
      todaySec: todayBefore + (startedToday ? r.sec : 0),
      goalSec: (useLibraryStore.getState().dailyGoalMin ?? DEFAULT_GOAL_MIN) * 60,
    });
    logSession(r.bookId, {
      start: new Date(r.startedAt).toISOString(),
      sec: r.sec,
      // 지난 기록과 같으면(안 움직였으면) 쪽수는 남기지 않음
      page: savedPage,
      memo: memo.trim() || undefined,
    });
    if (!pathname.startsWith(`/book/${r.bookId}`)) navigate(`/book/${r.bookId}`);
  }

  // 취소 → '중단하시겠습니까?' → 예: 기록하지 않고 끝내고 메인 화면으로
  function cancelAll() {
    setAskCancel(true);
  }
  function confirmCancel() {
    setAskCancel(false);
    setFinishing(false);
    discard();
    navigate("/");
  }

  return (
    <>
    {floatBar}
    <div
      className="paper-texture fixed inset-0 z-[60] flex flex-col"
      style={sheetStyle}
      aria-hidden={!open}
      // 맨 위에서 아래로 쓸어내리면 작은 바로
      onTouchStart={(e) => {
        swipeRef.current = !finishing && (scrollRef.current?.scrollTop ?? 0) <= 0 && e.touches[0].clientY < window.innerHeight * 0.6 ? e.touches[0].clientY : null;
      }}
      onTouchEnd={(e) => {
        if (swipeRef.current !== null && e.changedTouches[0].clientY - swipeRef.current > 90) setOpen(false);
        swipeRef.current = null;
      }}
    >
      <div className="mx-auto mt-1.5 h-1 w-10 flex-none rounded-full bg-stone-300" aria-hidden="true" />
      <div className="flex flex-none items-center gap-2 px-4 py-2">
        <button onClick={() => setOpen(false)} aria-label="작게 보기" className="grid h-10 w-10 place-items-center rounded-full text-stone-600 active:bg-stone-200">
          <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round">
            <path d="M6 9l6 6 6-6" />
          </svg>
        </button>
        <div
          className="min-w-0 flex-1 text-center"
          onClick={() => scrollRef.current?.scrollTo({ top: 0, behavior: "smooth" })}
        >
          <div className="truncate text-[15px] font-semibold text-ink">{book.title}</div>
          {scrolled && !finishing ? (
            <div className="font-mono text-[13px] font-semibold tabular-nums text-emerald-700">
              {running ? "● " : "❚❚ "}
              {reached ? "+" : ""}
              {fmtClock(shown)}
            </div>
          ) : (
            <div className="truncate text-[12px] text-stone-500">{book.author}</div>
          )}
        </div>
        {scrolled && !finishing ? (
          <>
            <button
              onClick={running ? pause : resume}
              aria-label={running ? "일시정지" : "계속"}
              className="grid h-9 w-9 place-items-center rounded-full border border-stone-300 text-ink"
            >
              <PlayPauseIcon playing={running} size={14} />
            </button>
            <button onClick={openFinish} className="h-9 rounded-full bg-emerald-600 px-3 text-[13px] font-bold text-white">
              종료
            </button>
          </>
        ) : (
          <button onClick={cancelAll} className="rounded-full px-3 py-2 text-[13px] text-stone-500 active:bg-stone-200">
            취소
          </button>
        )}
      </div>

      {!finishing ? (
        <div
          ref={scrollRef}
          className="flex-1 overflow-y-auto overscroll-contain"
          onScroll={(e) => {
            const top = e.currentTarget.scrollTop;
            setScrolled(top > 160);
            if (top > 20 && !showMap) setShowMap(true);
          }}
        >
        <div className="flex min-h-full flex-col items-center justify-center gap-7 px-6 pb-4 pt-2">
          <div className="relative grid place-items-center">
            <svg width="260" height="260" viewBox="0 0 260 260" className="-rotate-90">
              <circle cx="130" cy="130" r={R} fill="none" stroke="rgb(var(--accent-600) / 0.14)" strokeWidth="10" />
              <circle
                cx="130"
                cy="130"
                r={R}
                fill="none"
                stroke={reached ? "rgb(var(--second-500, 245 158 11))" : "rgb(var(--accent-600))"}
                strokeWidth="10"
                strokeLinecap="round"
                strokeDasharray={C}
                strokeDashoffset={C * (1 - ratio)}
                style={{ transition: "stroke-dashoffset .5s linear" }}
              />
            </svg>
            <div className="absolute flex flex-col items-center">
              {book.coverUrl && (
                <img
                  src={book.coverUrl}
                  alt=""
                  className="mb-2 h-16 w-11 rounded object-cover shadow-md"
                  onError={(e) => (e.currentTarget.style.display = "none")}
                />
              )}
              <span className="font-mono text-[44px] font-bold leading-none tabular-nums text-ink">
                {reached ? "+" : ""}
                {fmtClock(shown)}
              </span>
              <span className="mt-1.5 text-[12px] font-semibold text-stone-500">
                {targetMs === null ? "스톱워치" : reached ? "목표 달성! 계속 읽는 중" : `${active.targetMin}분 목표 · 남은 시간`}
              </span>
            </div>
          </div>

          {/* 마지막으로 읽은 곳 — 여기서부터 이어 읽기 */}
          <div className="-mt-3 flex items-center gap-2 rounded-full bg-stone-900/5 px-4 py-2 text-[14px] text-stone-700">
            <span className="text-stone-500">마지막 읽은 곳</span>
            {book.currentPage ? (
              <b className="tabular-nums text-ink">
                {isEbook ? `${book.currentPage}%` : `p.${book.currentPage}`}
                {!isEbook && total > 0 && <span className="font-normal text-stone-500"> / {total}</span>}
              </b>
            ) : (
              <b className="text-ink">처음부터</b>
            )}
            {total > 0 && book.currentPage ? (
              <span className="text-[12px] text-stone-500">· {Math.min(100, Math.round((book.currentPage / total) * 100))}%</span>
            ) : null}
          </div>

          <div className="flex flex-wrap justify-center gap-2">
            {chips.map((c) => (
              <button
                key={String(c)}
                onClick={() => setTarget(c)}
                className={`rounded-full border px-3 py-1.5 text-[13px] font-semibold ${
                  active.targetMin === c ? "border-emerald-600 bg-emerald-600 text-white" : "border-stone-300 text-stone-600"
                }`}
              >
                {c === null ? "스톱워치" : c === goal ? `하루 목표 ${c}분` : `${c}분`}
              </button>
            ))}
          </div>

          <div className="flex items-center gap-5">
            <button
              onClick={running ? pause : resume}
              className="grid h-16 w-16 place-items-center rounded-full border-2 border-stone-300 text-ink active:bg-stone-200"
              aria-label={running ? "일시정지" : "계속"}
            >
              <PlayPauseIcon playing={running} size={22} />
            </button>
            <button onClick={openFinish} className="h-16 rounded-full bg-emerald-600 px-8 text-[16px] font-bold text-white shadow-lg active:opacity-80">
              읽기 종료
            </button>
          </div>
          <button
            onClick={() => setMapOpen(true)}
            className="-mt-2 flex items-center gap-1.5 rounded-full border border-stone-300 px-4 py-2 text-[14px] font-semibold text-stone-700 active:bg-stone-200"
          >
            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round"><circle cx="6" cy="12" r="2.5" /><circle cx="18" cy="6" r="2.5" /><circle cx="18" cy="18" r="2.5" /><path d="M8.5 12h3l4-5M11.5 12l4 5" /></svg>
            마인드맵 전체 화면
          </button>
          {!running && <p className="-mt-3 text-[12px] text-amber-600">일시정지됨</p>}
          <button
            onClick={() => {
              setShowMap(true);
              requestAnimationFrame(() => mapRef.current?.scrollIntoView({ behavior: "smooth", block: "start" }));
            }}
            className="mt-2 flex flex-col items-center gap-0.5 text-[12px] font-semibold text-stone-500"
          >
            읽으면서 마인드맵 쓰기
            <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" className="animate-bounce">
              <path d="M6 9l6 6 6-6" />
            </svg>
          </button>
        </div>
        {/* 마인드맵 — 타이머는 위 머리줄에서 계속 보이고 멈출 수 있다 */}
        <div ref={mapRef} className="px-3 pb-3" style={{ height: "calc(100dvh - 72px - env(safe-area-inset-top) - env(safe-area-inset-bottom))" }}>
          {showMap ? (
            <MindMapEditor bookId={book.id} />
          ) : (
            <div className="grid h-full place-items-center text-[13px] text-stone-400">마인드맵 불러오는 중…</div>
          )}
        </div>
        </div>
      ) : (
        <div className="flex flex-1 flex-col gap-5 overflow-y-auto px-6 pt-6">
          <div className="text-center">
            <p className="text-[13px] text-stone-500">이번에 읽은 시간</p>
            <p className="mt-1 text-[32px] font-bold text-ink">{fmtDuration(Math.round(ms / 1000))}</p>
          </div>
          <div className="paper-card flex flex-col gap-2 rounded-2xl p-4">
            <div className="flex items-baseline justify-between">
              <span className="text-[13px] font-semibold text-stone-600">{isEbook ? "어디까지 읽었나요?" : "몇 쪽까지 읽었나요?"}</span>
              <span className="text-[11px] text-stone-400">
                {book.currentPage != null ? `지난 기록 ${isEbook ? `${book.currentPage}%` : `p.${book.currentPage}`}` : ""}
                {!isEbook && total > 0 ? ` · 전체 ${total}쪽` : ""}
              </span>
            </div>
            {/* 돌려서 맞추기 */}
            <PageWheel
              value={page}
              max={total > 0 ? total : Math.max(2000, (book.currentPage ?? 0) + 500)}
              onChange={setPage}
              // "80 p (20%)" — 전자책은 "45% (p.139)"
              label={(v) =>
                isEbook
                  ? `${v}%${book.pageCount ? ` (p.${percentToPage(v, book.pageCount)})` : ""}`
                  : `${v} p${total > 0 ? ` (${Math.round((v / total) * 100)}%)` : ""}`
              }
              ringPct={(v) => (isEbook ? v : total > 0 ? (v / total) * 100 : undefined)}
              ringLabel={(v) => (isEbook ? `${v}%` : `${Math.round((v / Math.max(1, total)) * 100)}%`)}
            />
            {page !== (book.currentPage ?? 0) && (
              <span className="text-center text-[12px] font-semibold text-emerald-700">
                이번에 {isEbook ? `${page - (book.currentPage ?? 0)}%` : `${page - (book.currentPage ?? 0)}쪽`} 읽음
              </span>
            )}
            {/* 이번 속도와 남은 분량 예상 */}
            {(() => {
              const delta = page - (book.currentPage ?? 0);
              const mins = ms / 60000;
              if (delta <= 0 || mins < 1) return null;
              const speed = delta / mins;
              const unit = isEbook ? "%" : "쪽";
              const left = total > 0 ? Math.max(0, total - page) : 0;
              return (
                <div className="rounded-xl bg-emerald-600/10 px-3 py-2 text-center text-[13px] text-stone-700">
                  이번 속도 <b className="text-ink">{fmtSpeed(speed, unit)}</b>
                  {left > 0 ? (
                    <>
                      <br />
                      이 속도면 남은 {left}
                      {unit}는 <b className="text-ink">약 {fmtDuration((left / speed) * 60)}</b>
                    </>
                  ) : total > 0 ? (
                    <>
                      <br />
                      <b className="text-ink">다 읽었어요! 🎉</b>
                    </>
                  ) : null}
                </div>
              );
            })()}
          </div>
          <label className="paper-card flex flex-col gap-2 rounded-2xl p-4">
            <span className="text-[13px] font-semibold text-stone-600">한 줄 메모 (선택)</span>
            <textarea
              value={memo}
              onChange={(e) => setMemo(e.target.value)}
              rows={3}
              placeholder="오늘 읽은 부분에서 남기고 싶은 것"
              className="rounded-lg border border-stone-300 bg-white px-3 py-2 text-[15px] text-stone-800"
            />
          </label>
          <div className="flex gap-2 pb-6">
            <button
              onClick={() => {
                setFinishing(false);
                resume();
              }}
              className="flex-1 rounded-xl border border-stone-300 py-3 text-[15px] font-semibold text-stone-700"
            >
              계속 읽기
            </button>
            <button onClick={save} className="flex-[2] rounded-xl bg-emerald-600 py-3 text-[15px] font-bold text-white">
              기록 저장
            </button>
          </div>
        </div>
      )}
      {askCancel && (
        <div className="fixed inset-0 z-[90] grid place-items-center bg-black/40 px-8" onClick={() => setAskCancel(false)}>
          <div role="alertdialog" aria-modal="true" aria-labelledby="cancel-title" className="w-full max-w-xs rounded-2xl bg-white p-5 text-center shadow-2xl" onClick={(e) => e.stopPropagation()}>
            <div id="cancel-title" className="text-[17px] font-bold text-stone-900">중단하시겠습니까?</div>
            <p className="mt-1.5 text-[13px] leading-relaxed text-stone-500">이번 독서 시간은 기록되지 않고<br />메인 화면으로 돌아가요.</p>
            <div className="mt-4 flex gap-2">
              <button onClick={() => setAskCancel(false)} className="flex-1 rounded-xl bg-stone-100 py-3 text-[15px] font-semibold text-stone-700">
                아니요
              </button>
              <button onClick={confirmCancel} className="flex-1 rounded-xl bg-red-500 py-3 text-[15px] font-bold text-white">
                예
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
    </>
  );
}
