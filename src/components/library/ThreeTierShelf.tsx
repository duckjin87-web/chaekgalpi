import { useEffect, useRef, useState } from "react";
import TLink from "../common/TLink";
import type { Book } from "../../types";
import { fetchBestsellers, isFresh, loadCachedBestsellers, type Bestseller } from "../../lib/bestsellers";
import { useViewport } from "../../lib/useViewport";
import { fetchSpineUrl, spineDisplayUrl } from "../../lib/bookSpine";
import { useLibraryStore } from "../../store/useLibraryStore";

interface ThreeTierShelfProps {
  recentBooks: Book[];
  oldBooks: Book[];
  allBooks: Book[];
}

function stableHash(s: string): number {
  let h = 0;
  for (let i = 0; i < s.length; i++) h = (h * 31 + s.charCodeAt(i)) | 0;
  return Math.abs(h);
}

const SPINE_STYLES: { bg: string; fg: string }[] = [
  { bg: "#1c2340", fg: "#e5dcbf" },
  { bg: "#e8dcb5", fg: "#2a2620" },
  { bg: "#7f8a99", fg: "#f4f0e5" },
  { bg: "#1a1a1a", fg: "#e5dcbf" },
  { bg: "#eae4d0", fg: "#2a2620" },
  { bg: "#3a4258", fg: "#e5dcbf" },
  { bg: "#b09779", fg: "#2a2620" },
  { bg: "#2c3a30", fg: "#e5dcbf" },
  { bg: "#6b2f2a", fg: "#e5dcbf" },
  { bg: "#4a3a5a", fg: "#e5dcbf" },
];

const SPINE_HEIGHT_DEFAULT = 200;
/** 가로모드(세로 공간 부족)에서는 책등을 낮춘다 */
const SPINE_HEIGHT_SHORT = 140;
/** 책등 조회 로직 버전. 올리면 저장된 책등 결과를 버리고 다시 조회한다. */
const SPINE_V = 6;

/** 제목 길이에 따른 책등 두께 (색상 책등 폴백용) */
function spineWidth(title: string): number {
  const len = Math.min(title.length, 18);
  return 36 + Math.round(len * 1.6);
}
function spineFontSize(title: string, h: number): number {
  const usable = h - 28;
  const perChar = usable / title.length;
  return Math.max(8, Math.min(17, Math.round(perChar / 1.05)));
}

/** 실제 YES24 책등 이미지. 없으면 색상 책등으로 폴백 */
function BookSpineFromBook({
  book,
  h: spineH,
  onPlaceholder,
}: {
  book: Book;
  h: number;
  /** YES24 '이미지 준비중' 그림이 왔을 때 (책등 없음) */
  onPlaceholder: (book: Book) => void;
}) {
  const h = stableHash(book.id);
  const style = SPINE_STYLES[h % SPINE_STYLES.length];
  const rotate = ((h % 5) - 2) * 0.35;
  // 0 = 앱에 저장되는 주소(/api/spine-image), 1 = YES24 원본, 2 = 실패 → 색상 책등
  const [stage, setStage] = useState(0);
  const useRealSpine = !!book.spineUrl && stage < 2;
  const src = book.spineUrl ? (stage === 0 ? spineDisplayUrl(book.spineUrl) : book.spineUrl) : "";

  const shared = {
    transform: `rotate(${rotate}deg)`,
    transformOrigin: "bottom center" as const,
  };

  if (useRealSpine) {
    return (
      <TLink
        to={`/book/${book.id}`}
        className="relative block flex-shrink-0 overflow-hidden rounded-[2px] shadow-[1px_3px_5px_-2px_rgba(20,10,5,0.5)] transition-transform hover:-translate-y-1"
        style={shared}
        title={`${book.title}${book.author ? ` — ${book.author}` : ""}`}
      >
        <img
          src={src}
          alt={book.title}
          className="block w-auto"
          style={{ height: spineH }}
          onError={() => setStage((v) => (v === 0 && src !== book.spineUrl ? 1 : 2))}
          onLoad={(e) => {
            // 진짜 책등은 세로로 길쭉하다. 넓은 그림이면 YES24 '이미지 준비중' → 색상 책등 + 다시 조회
            const { naturalWidth: w, naturalHeight: hh } = e.currentTarget;
            if (w && hh && w / hh >= 0.4) {
              setStage(2);
              onPlaceholder(book);
            }
          }}
          loading="lazy"
          referrerPolicy="no-referrer"
        />
        {/* 입체감: 좌우 미세 음영 */}
        <span
          className="pointer-events-none absolute inset-0"
          style={{
            background:
              "linear-gradient(90deg, rgba(0,0,0,0.22) 0%, rgba(255,255,255,0.10) 10%, rgba(255,255,255,0) 45%, rgba(255,255,255,0.06) 88%, rgba(0,0,0,0.26) 100%)",
          }}
        />
      </TLink>
    );
  }

  return (
    <TLink
      to={`/book/${book.id}`}
      className="book-spine group flex flex-shrink-0 flex-col items-center justify-start transition-transform hover:-translate-y-1"
      style={{
        ...shared,
        width: spineWidth(book.title),
        height: spineH,
        backgroundColor: style.bg,
        color: style.fg,
      }}
      title={`${book.title}${book.author ? ` — ${book.author}` : ""}`}
    >
      <span className="book-spine-title" style={{ fontSize: spineFontSize(book.title, spineH) }}>
        {book.title}
      </span>
    </TLink>
  );
}

/** 베스트셀러 — 표지 앞면이 보이게 세워 둔 모습 */
function FaceOutCover({ item }: { item: Bestseller }) {
  const [failed, setFailed] = useState(false);
  return (
    <a
      href={item.link}
      target="_blank"
      rel="noopener noreferrer"
      className="relative block aspect-[0.68] w-full transition-transform hover:-translate-y-1"
      title={`${item.rank}위 · ${item.title}${item.author ? ` — ${item.author}` : ""}`}
      aria-label={`${item.rank}위 ${item.title}`}
    >
      {item.coverUrl && !failed ? (
        <img
          src={item.coverUrl}
          alt=""
          className="h-full w-full rounded-[2px] object-cover shadow-[2px_4px_7px_-2px_rgba(20,10,5,0.6)]"
          loading="lazy"
          referrerPolicy="no-referrer"
          onError={() => setFailed(true)}
        />
      ) : (
        <span className="flex h-full w-full items-center justify-center rounded-[2px] bg-[#e8dcb5] p-1.5 text-center text-[10px] font-semibold leading-tight text-stone-700 shadow-[2px_4px_7px_-2px_rgba(20,10,5,0.6)]">
          {item.title}
        </span>
      )}
      {/* 표지 위 은은한 광택 */}
      <span
        className="pointer-events-none absolute inset-0 rounded-[2px]"
        style={{ background: "linear-gradient(100deg, rgba(255,255,255,0.18) 0%, rgba(255,255,255,0) 35%, rgba(0,0,0,0.08) 100%)" }}
      />
      <span className="absolute -left-1 -top-1 flex h-[18px] min-w-[18px] items-center justify-center rounded-full bg-stone-900/85 px-1 text-[10px] font-bold leading-none text-white shadow">
        {item.rank}
      </span>
    </a>
  );
}

interface TierProps {
  label: string;
  children: React.ReactNode;
  h: number;
  /** 라벨 우측에 놓을 버튼 등 */
  action?: React.ReactNode;
  /** 책 사이 간격 (기본 3px — 책등이 맞닿게) */
  gap?: number;
}
function Tier({ label, children, h, action, gap = 3 }: TierProps) {
  return (
    <div className="wood-panel relative">
      <div
        className="flex items-end overflow-x-auto overflow-y-hidden px-3 pb-[11px] pt-2"
        style={{ height: h, gap }}
      >
        {children}
      </div>
      <span className="wood-label pointer-events-none absolute left-2 top-1">{label}</span>
      {action && <div className="absolute right-2 top-1 z-10">{action}</div>}
      <div className="wood-plank absolute inset-x-1 bottom-0 h-[10px]" />
    </div>
  );
}

export default function ThreeTierShelf({ recentBooks, oldBooks, allBooks }: ThreeTierShelfProps) {
  const [best, setBest] = useState<Bestseller[]>(() => loadCachedBestsellers()?.items ?? []);
  const [bestState, setBestState] = useState<"idle" | "loading" | "error">("idle");

  async function loadBestsellers(force: boolean) {
    setBestState("loading");
    try {
      setBest(await fetchBestsellers(force));
      setBestState("idle");
    } catch {
      setBestState("error");
    }
  }

  // 저장해 둔 목록이 6시간 넘었거나 없으면 새로 읽는다
  useEffect(() => {
    if (!isFresh(loadCachedBestsellers())) void loadBestsellers(false);
  }, []);

  const { shortLandscape } = useViewport();
  const spineH = shortLandscape ? SPINE_HEIGHT_SHORT : SPINE_HEIGHT_DEFAULT;
  const tierH = spineH + 35;
  // 베스트셀러는 표지 앞면을 작게, 다섯 권씩 두 줄로 세워 둔다
  const coverRowH = Math.round((spineH - 16) / 2);
  const bestMaxW = Math.round(coverRowH * 0.68 * 5 + 8 * 4);
  const updateBook = useLibraryStore((s) => s.updateBook);
  const inFlightRef = useRef<Set<string>>(new Set());
  const mountedRef = useRef(true);
  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
    };
  }, []);

  // 아직 조회하지 않은 책의 책등을 자동으로 채운다 (동시 2건).
  // 자동으로 못 찾은 책은 '정보 수정'에서 YES24 상품번호를 직접 넣을 수 있다.
  useEffect(() => {
    const pending = allBooks.filter(
      (b) =>
        (b.isbn || b.title) &&
        // 책등을 이미 찾은 책은 다시 묻지 않는다 (버전이 올라도 그대로) — 못 찾은 책만 새 방식으로 재조회
        (!b.spineChecked || (b.spineV !== SPINE_V && !b.spineUrl)) &&
        !(b.spineFailAt && Date.now() - b.spineFailAt < 24 * 60 * 60 * 1000) &&
        !inFlightRef.current.has(b.id)
    );
    if (pending.length === 0) return;

    const queue = [...pending];

    async function worker() {
      while (mountedRef.current) {
        const book = queue.shift();
        if (!book) return;
        // 목록이 바뀌어 이 작업이 겹쳐 돌아도 같은 책을 두 번 묻지 않는다
        if (inFlightRef.current.has(book.id)) continue;
        inFlightRef.current.add(book.id);
        const { spineUrl, definitive } = await fetchSpineUrl(book.isbn, book.title).catch(() => ({ spineUrl: null, definitive: false }));
        inFlightRef.current.delete(book.id);

        // 통신 실패(definitive=false)면 아무것도 기록하지 않는다.
        // → '조회 완료'로 굳지 않고, 다음에 앱을 열 때 다시 시도한다.
        if (!definitive && !spineUrl) {
          updateBook(book.id, { spineFailAt: Date.now() });
          continue;
        }

        updateBook(book.id, {
          // 수동으로 지정해 둔 책등이 있으면 덮어쓰지 않는다
          spineUrl: useLibraryStore.getState().books.find((b) => b.id === book.id)?.spineUrl ?? spineUrl ?? undefined,
          spineChecked: true,
          spineV: SPINE_V,
          spineFailAt: undefined,
        });
      }
    }
    void worker();
    void worker();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [allBooks.map((b) => `${b.id}:${b.spineV ?? 0}:${b.spineChecked ? 1 : 0}:${b.spineFailAt ?? 0}`).join(",")]);

  /** '이미지 준비중' 그림을 받은 책: 저장된 책등을 지우고 새 방식(다른 판 찾기)으로 다시 조회 */
  function onPlaceholder(book: Book) {
    if (inFlightRef.current.has(book.id)) return;
    updateBook(book.id, { spineUrl: undefined, spineChecked: false, spineV: SPINE_V, spineFailAt: undefined });
  }

  return (
    <section className="mt-6">
      <div className="mb-2 flex items-baseline gap-2 px-1">
        <h2 className="section-title">나의 서재</h2>
      </div>

      <div className="wood-frame overflow-hidden rounded-[var(--r-card)] p-2">
        <div className="flex flex-col gap-1">
          <Tier label="1단 · 읽은 책 (~6개월)" h={tierH}>
            {recentBooks.length > 0 ? (
              recentBooks.map((b) => <BookSpineFromBook key={`${b.id}:${b.spineUrl ?? ""}`} book={b} h={spineH} onPlaceholder={onPlaceholder} />)
            ) : (
              <p className="w-full py-10 text-center text-[12px] italic text-stone-100/60">
                최근 6개월 안에 완독한 책이 없어요
              </p>
            )}
          </Tier>

          <Tier
            label="2단 · 지금 베스트셀러 TOP 10"
            h={tierH}
            gap={10}
            action={
              <button
                onClick={() => void loadBestsellers(true)}
                disabled={bestState === "loading"}
                className="flex items-center gap-1 rounded-full border border-white/40 bg-white/85 px-2 py-0.5 text-[11px] font-medium text-stone-700 shadow disabled:opacity-60"
                title="베스트셀러 순위 새로 불러오기"
              >
                <span className={bestState === "loading" ? "inline-block animate-spin" : "inline-block"}>↻</span>
                {bestState === "loading" ? "불러오는 중" : "새로고침"}
              </button>
            }
          >
            {best.length > 0 ? (
              // 다섯 권씩 두 줄 — 10권이 한눈에 보이게, 줄 사이에는 얇은 선반
              <div className="mx-auto flex w-full flex-col justify-end gap-[6px]" style={{ maxWidth: bestMaxW }}>
                {[best.slice(0, 5), best.slice(5, 10)].map((row, ri) => (
                  <div key={ri} className="flex flex-col gap-[3px]">
                    <div className="grid grid-cols-5 items-end gap-2">
                      {row.map((item) => (
                        <FaceOutCover key={`${item.rank}-${item.title}`} item={item} />
                      ))}
                    </div>
                    {ri === 0 && <div className="wood-plank h-[5px] rounded-[1px]" />}
                  </div>
                ))}
              </div>
            ) : bestState === "error" ? (
              <p className="w-full py-10 text-center text-[12px] italic text-stone-100/70">
                베스트셀러를 불러오지 못했어요. 새로고침을 눌러 다시 시도해 주세요.
              </p>
            ) : (
              Array.from({ length: 6 }, (_, i) => (
                <span
                  key={i}
                  className="block flex-none animate-pulse rounded-[2px] bg-white/25"
                  style={{ width: Math.round(coverRowH * 0.68), height: coverRowH }}
                />
              ))
            )}
          </Tier>

          <Tier label="3단 · 이전에 읽은 책 (6개월+)" h={tierH}>
            {oldBooks.length > 0 ? (
              oldBooks.map((b) => <BookSpineFromBook key={`${b.id}:${b.spineUrl ?? ""}`} book={b} h={spineH} onPlaceholder={onPlaceholder} />)
            ) : (
              <p className="w-full py-10 text-center text-[12px] italic text-stone-100/60">
                6개월 이상 지난 완독 책이 없어요
              </p>
            )}
          </Tier>
        </div>
      </div>
    </section>
  );
}
