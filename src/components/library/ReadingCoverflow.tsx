import { useEffect, useMemo, useRef, useState } from "react";
import type { Book, MindMap, Review } from "../../types";
import { useLibraryStore } from "../../store/useLibraryStore";
import { startReading, useTimerStore } from "../../store/useTimerStore";
import { useTransitionNavigate } from "../../lib/useTransitionNavigate";
import { fmtDuration, fmtSpeed, remainingInfo } from "../../lib/readingTime";
import { daysReading } from "../../lib/progress";

const W = 150;
const H = 216;
/** 한 권 넘기는 데 끄는 거리 */
const STEP = 110;

/** 마지막으로 남긴 한마디 — 독서 메모 · 구절 · 마인드맵 노드 가운데 가장 최근 것 */
function lastWords(book: Book, map?: MindMap, review?: Review): { text: string; from: string } | null {
  const found: { text: string; from: string; at: number }[] = [];
  const s = [...(book.sessions ?? [])].reverse().find((x) => x.memo?.trim());
  if (s?.memo) found.push({ text: s.memo, from: "독서 메모", at: new Date(s.start).getTime() });
  const q = [...(review?.quotes ?? [])].sort((a, b) => b.createdAt.localeCompare(a.createdAt))[0];
  if (q) found.push({ text: q.text, from: q.page ? `구절 · ${q.page}` : "구절", at: new Date(q.createdAt).getTime() });
  const n = [...(map?.nodes ?? [])].reverse().find((x) => x.data.text.trim() && x.data.level !== "title" && x.data.text.trim() !== book.title);
  if (map && n) found.push({ text: n.data.text, from: "마인드맵", at: new Date(map.updatedAt).getTime() });
  return found.sort((a, b) => b.at - a.at)[0] ?? null;
}

function Cover({ book }: { book: Book }) {
  const [failed, setFailed] = useState(false);
  const ok = !!book.coverUrl && !failed;
  return (
    <>
      <span className="cf-cover" style={{ width: W, height: H }}>
        {ok ? (
          <img src={book.coverUrl} alt="" draggable={false} className="h-full w-full object-cover" onError={() => setFailed(true)} />
        ) : (
          <span className="flex h-full w-full flex-col items-center justify-center gap-2 bg-emerald-700 p-3 text-center text-white">
            <span className="line-clamp-4 text-[16px] font-bold leading-snug">{book.title}</span>
            <span className="line-clamp-2 text-[11px] opacity-75">{book.author}</span>
          </span>
        )}
      </span>
      {ok && (
        <span className="cf-reflect" aria-hidden="true">
          <img src={book.coverUrl} alt="" draggable={false} style={{ height: H }} />
        </span>
      )}
    </>
  );
}

/**
 * 서재 '읽는 중' — 음악 앱 커버플로우처럼 표지를 돌려 고른다.
 * 가운데 책을 누르면 책 화면, 옆 책을 누르면 그 책이 가운데로 돌아온다. 세게 밀면 여러 권을 지나간다.
 */
export default function ReadingCoverflow({ books }: { books: Book[] }) {
  const n = books.length;
  const mindMaps = useLibraryStore((s) => s.mindMaps);
  const reviews = useLibraryStore((s) => s.reviews);
  const activeId = useTimerStore((s) => s.active?.bookId);
  const navigate = useTransitionNavigate();

  // 위치가 아니라 책으로 기억한다 — 기록을 남겨 순서가 바뀌어도 보던 책이 그대로 가운데
  const [centerId, setCenterId] = useState<string | null>(null);
  const index = Math.max(0, books.findIndex((b) => b.id === centerId));
  const [drag, setDrag] = useState<number | null>(null);
  const st = useRef<{ x: number; y: number; id: number; mode: "?" | "h" | "v"; from: number; lastX: number; lastT: number; v: number } | null>(null);
  const moved = useRef(false);
  const stageRef = useRef<HTMLDivElement>(null);

  const pos = drag ?? index;
  const near = Math.max(0, Math.min(n - 1, Math.round(pos)));
  const book = books[near];
  const go = (i: number) => setCenterId(books[Math.max(0, Math.min(n - 1, i))].id);

  // 끄는 도중 전화 · 알림 등으로 손 떼기를 못 받아도 멈춘 채 남지 않게
  useEffect(() => {
    const reset = () => {
      st.current = null;
      setDrag(null);
    };
    window.addEventListener("blur", reset);
    return () => window.removeEventListener("blur", reset);
  }, []);

  const info = useMemo(() => {
    const map = mindMaps.find((m) => m.bookId === book.id);
    const review = reviews.find((r) => r.bookId === book.id);
    return {
      words: lastWords(book, map, review),
      notes: Math.max(0, (map?.nodes.length ?? 1) - 1) + (review?.quotes.length ?? 0),
      rem: remainingInfo(book),
    };
  }, [book, mindMaps, reviews]);

  function onDown(e: React.PointerEvent) {
    if (e.pointerType === "mouse" && e.button !== 0) return;
    moved.current = false;
    if (n < 2) return;
    st.current = { x: e.clientX, y: e.clientY, id: e.pointerId, mode: "?", from: index, lastX: e.clientX, lastT: performance.now(), v: 0 };
  }
  function onMove(e: React.PointerEvent) {
    const s = st.current;
    if (!s || s.id !== e.pointerId) return;
    const dx = e.clientX - s.x;
    const dy = e.clientY - s.y;
    if (s.mode === "?") {
      if (Math.abs(dx) < 8 && Math.abs(dy) < 8) return;
      s.mode = Math.abs(dx) > Math.abs(dy) ? "h" : "v";
      if (s.mode === "h") stageRef.current?.setPointerCapture(e.pointerId);
    }
    if (s.mode !== "h") return;
    moved.current = true;
    const now = performance.now();
    s.v = (e.clientX - s.lastX) / Math.max(1, now - s.lastT);
    s.lastX = e.clientX;
    s.lastT = now;
    let p = s.from - dx / STEP;
    // 양 끝에서는 고무줄처럼 덜 끌린다
    if (p < 0) p *= 0.35;
    if (p > n - 1) p = n - 1 + (p - (n - 1)) * 0.35;
    setDrag(p);
  }
  function onUp(e: React.PointerEvent) {
    const s = st.current;
    st.current = null;
    if (!s || s.mode !== "h") return;
    let p = drag ?? index;
    // 손을 멈췄다 뗐으면 그 자리, 튕기듯 뗐으면 그만큼 더 간다
    if (performance.now() - s.lastT < 80 && Math.abs(s.v) > 0.5) p -= s.v * 1.2;
    go(Math.round(p));
    setDrag(null);
    if (stageRef.current?.hasPointerCapture(e.pointerId)) stageRef.current.releasePointerCapture(e.pointerId);
  }

  const { rem, words, notes } = info;
  const pct = rem.total > 0 ? Math.min(100, Math.round((rem.current / rem.total) * 100)) : 0;
  const isEbook = rem.unit === "%";

  return (
    <div>
      <div
        ref={stageRef}
        role="listbox"
        aria-label="읽는 중인 책 — 좌우로 넘겨 고르기"
        tabIndex={0}
        className={`cf-stage -mx-5 outline-none ${drag !== null ? "cf-dragging" : ""}`}
        style={{ height: H + 54 }}
        onPointerDown={onDown}
        onPointerMove={onMove}
        onPointerUp={onUp}
        onPointerCancel={() => {
          st.current = null;
          setDrag(null);
        }}
        // 표지 그림의 기본 끌기가 넘기기를 끊지 않게
        onDragStart={(e) => e.preventDefault()}
        onClickCapture={(e) => {
          if (!moved.current) return;
          moved.current = false;
          e.preventDefault();
          e.stopPropagation();
        }}
        onKeyDown={(e) => {
          if (e.key === "ArrowLeft") go(index - 1);
          else if (e.key === "ArrowRight") go(index + 1);
        }}
      >
        {books.map((b, i) => {
          const d = i - pos;
          const a = Math.abs(d);
          if (a > 4) return null;
          const x = a < 1 ? d * 92 : Math.sign(d) * (92 + (a - 1) * 46);
          const ry = -Math.max(-1, Math.min(1, d)) * 52;
          const z = -Math.min(a, 1) * 130 - Math.max(0, a - 1) * 60;
          const center = i === near;
          return (
            <button
              key={b.id}
              type="button"
              role="option"
              aria-selected={center}
              aria-label={center ? `${b.title} 열기` : `${b.title} 가운데로`}
              tabIndex={center ? 0 : -1}
              onClick={(e) =>
                center
                  ? navigate(`/book/${b.id}`, { sharedEl: e.currentTarget.querySelector<HTMLElement>(".cf-cover") })
                  : go(i)
              }
              className="cf-item"
              style={{
                width: W,
                marginLeft: -W / 2,
                transform: `perspective(700px) translateX(${x}px) translateZ(${z}px) rotateY(${ry}deg)`,
                zIndex: 100 - Math.round(a * 10),
                filter: `brightness(${1 - Math.min(a, 2) * 0.22})`,
                opacity: a > 2.6 ? 0 : 1,
                pointerEvents: a > 2.6 ? "none" : "auto",
              }}
            >
              <Cover book={b} />
            </button>
          );
        })}
      </div>

      {n > 1 && (
        <div className="mb-2 flex justify-center gap-1.5" aria-hidden="true">
          {n <= 12 ? (
            books.map((b, i) => (
              <span
                key={b.id}
                className={`h-1.5 rounded-full transition-all duration-300 ${i === near ? "bg-emerald-600" : "bg-stone-400/50"}`}
                style={{ width: i === near ? 16 : 6 }}
              />
            ))
          ) : (
            <span className="text-[12px] font-semibold tabular-nums text-stone-500">
              {near + 1} / {n}
            </span>
          )}
        </div>
      )}

      {/* 가운데 책 정보 */}
      <div className="paper-card p-4">
        <div key={book.id} className="cf-info">
          <div className="text-center">
            <h3 className="line-clamp-2 text-[18px] font-bold leading-snug text-stone-900">{book.title}</h3>
            <p className="mt-0.5 truncate text-[13px] text-stone-500">
              {[book.author, `${daysReading(book)}일째`, `노트 ${notes}개`].filter(Boolean).join(" · ")}
            </p>
          </div>
          {words && (
            <p className="mt-2.5 line-clamp-2 text-center text-[14px] leading-relaxed text-stone-700">
              “{words.text.trim()}” <span className="whitespace-nowrap text-[12px] text-stone-400">{words.from}</span>
            </p>
          )}
          {rem.total > 0 && (
            <div className="mt-3">
              <div className="progress-track h-1.5 overflow-hidden rounded-full bg-stone-900/10">
                <div className="progress-fill h-full rounded-full bg-emerald-600" style={{ width: `${pct}%` }} />
              </div>
              <div className="mt-1.5 flex justify-between text-[13px] font-semibold tabular-nums text-stone-700">
                <span>{isEbook ? `${rem.current}%` : `p.${rem.current} / ${rem.total}`}</span>
                <span>{rem.left === 0 ? "다 읽었어요" : isEbook ? `남은 ${rem.left}%` : `${pct}% · 남은 ${rem.left}쪽`}</span>
              </div>
            </div>
          )}
          <div className="mt-3 flex items-center gap-3">
            <div className="min-w-0 flex-1">
              <div className="truncate text-[14px] font-bold text-stone-900">
                {rem.etaSec ? `완독까지 약 ${fmtDuration(rem.etaSec)}` : rem.total === 0 ? "전체 쪽수를 적어 주세요" : rem.left === 0 ? "완독으로 바꿔 보세요" : "남은 시간 계산 전"}
              </div>
              <div className="truncate text-[12px] text-stone-500">
                {rem.pagesPerMin ? `내 속도 ${fmtSpeed(rem.pagesPerMin, rem.unit)}` : "타이머로 5분 읽으면 속도를 계산해요"}
              </div>
            </div>
            <button onClick={() => void startReading(book.id)} aria-label={`${book.title} 읽기 시작`} className="btn btn-primary flex-none">
              <svg width="14" height="14" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
                <path d="M7 4.5v15l12.5-7.5z" />
              </svg>
              {activeId === book.id ? "이어서" : "읽기"}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
