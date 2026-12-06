import { useEffect, useMemo, useRef, useState } from "react";
import type { Book, BookCandidate } from "../types";
import { useLibraryStore } from "../store/useLibraryStore";
import { enrichWishBook, fillFrom } from "../lib/wishEnrich";
import {
  fetchLibStatus,
  libraryLink,
  loadStatusCache,
  saveStatusCache,
  stateLabel,
  type BookLibStatus,
  type LibStatus,
} from "../lib/libraryStatus";
import TLink from "../components/common/TLink";
import WishAddSheet from "../components/wish/WishAddSheet";

const TONE: Record<string, string> = {
  // 대여가능은 테마 색과 상관없이 늘 초록
  ok: "bg-[#e7f6ec] text-[#17703a] ring-[#17703a]/30",
  wait: "bg-amber-50 text-amber-900 ring-amber-600/30",
  own: "bg-sky-50 text-sky-900 ring-sky-600/25",
  none: "bg-stone-100 text-stone-500 ring-stone-300",
  muted: "bg-white text-stone-400 ring-stone-200",
};

/** 읽고 싶은 책 — 국립세종(1순위) · 세종시립(2순위) 대여 상태를 표로 */
export default function WishPage() {
  const allBooks = useLibraryStore((s) => s.books);
  const updateBook = useLibraryStore((s) => s.updateBook);
  const books = useMemo(
    () =>
      allBooks
        .filter((b) => b.status === "읽고싶음")
        .sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime()),
    [allBooks]
  );

  const [statuses, setStatuses] = useState<Record<string, BookLibStatus>>(loadStatusCache);
  const [checking, setChecking] = useState<Set<string>>(new Set());
  const [adding, setAdding] = useState(false);
  const [picking, setPicking] = useState<Book | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const runRef = useRef(0);

  function flash(text: string) {
    setNotice(text);
    window.setTimeout(() => setNotice(null), 2500);
  }

  /** 대여 상태 확인 (동시에 2권씩) */
  async function check(targets: Book[]) {
    if (!targets.length) return;
    const run = ++runRef.current;
    setChecking((prev) => new Set([...prev, ...targets.map((b) => b.id)]));
    const queue = [...targets];
    const worker = async () => {
      for (let b = queue.shift(); b; b = queue.shift()) {
        try {
          const st = await fetchLibStatus(b);
          setStatuses((prev) => {
            const next = { ...prev, [b!.id]: st };
            saveStatusCache(next);
            return next;
          });
        } catch {
          /* 통신 실패 — 이전 결과를 그대로 둔다 */
        }
        setChecking((prev) => {
          const next = new Set(prev);
          next.delete(b!.id);
          return next;
        });
        if (run !== runRef.current) return;
      }
    };
    await Promise.all([worker(), worker()]);
  }

  // '읽고 싶은' 탭을 열 때마다 모든 책의 대여 상태를 새로 확인한다
  // (앱을 열 때는 조회하지 않음. 지난 결과는 확인하는 동안 그대로 보여준다)
  useEffect(() => {
    void (async () => {
      for (const b of books.filter((x) => x.enrichPending)) await enrichWishBook(b, updateBook);
    })();
    void check(books);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // 이 화면에서 새로 담은 책은 바로 확인
  useEffect(() => {
    const fresh = books.filter((b) => !statuses[b.id] && !checking.has(b.id));
    if (fresh.length) void check(fresh);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [books.map((b) => `${b.id}:${b.title}`).join("|")]);

  function openLibrary(lib: "nl" | "city", title: string) {
    // 도서관 화면에서 다시 입력해야 할 때를 위해 제목을 복사해 둔다
    void navigator.clipboard?.writeText(title)?.catch(() => {});
    window.open(libraryLink(lib, title), "_blank", "noopener");
    flash(`“${title}” 제목으로 검색합니다 (제목 복사됨)`);
  }

  function pick(book: Book, c: BookCandidate) {
    updateBook(book.id, { title: c.title, ...fillFrom({ ...book, author: "" }, c), matchCandidates: undefined });
    setPicking(null);
  }

  const lastAt = Math.max(0, ...books.map((b) => statuses[b.id]?.at ?? 0));

  return (
    <div className="paper-texture min-h-screen px-4 pb-28 pt-4">
      <header className="mb-3 flex items-end justify-between px-1">
        <div className="flex flex-col gap-0.5">
          <span className="text-[13px] font-semibold text-stone-500">국립세종 1순위 · 세종시립 2순위</span>
          <h1 className="font-serif text-[30px] font-extrabold leading-tight tracking-tight text-ink">읽고 싶은 책</h1>
        </div>
        <button
          onClick={() => setAdding(true)}
          aria-label="읽고 싶은 책 담기"
          className="mb-1 flex h-11 w-11 items-center justify-center rounded-full bg-emerald-700 text-2xl leading-none text-white shadow"
        >
          +
        </button>
      </header>

      <div className="mb-2 flex items-center justify-between px-1 text-xs text-stone-500">
        <span>
          {books.length}권 ·{" "}
          {checking.size > 0
            ? `${checking.size}권 확인 중…`
            : lastAt
              ? `${new Date(lastAt).toLocaleTimeString("ko-KR", { hour: "2-digit", minute: "2-digit" })} 확인`
              : "아직 확인 전"}
        </span>
        <button
          onClick={() => void check(books)}
          disabled={checking.size > 0 || books.length === 0}
          className="h-8 rounded-full bg-white px-3 font-semibold text-stone-700 shadow-sm disabled:opacity-50"
        >
          ↻ 다시 확인
        </button>
      </div>

      {notice && <p className="mb-2 px-1 text-xs text-emerald-700">{notice}</p>}

      {books.length === 0 ? (
        <div className="paper-card rounded-2xl p-6 text-center text-sm text-stone-500">
          아직 담은 책이 없어요.
          <br />
          오른쪽 위 <b>+</b>를 눌러 제목만 적어 두세요.
        </div>
      ) : (
        <div className="paper-card overflow-x-auto rounded-2xl">
          <table className="w-full min-w-[340px] border-collapse text-left">
            <caption className="sr-only">읽고 싶은 책의 도서관 대여 상태</caption>
            <thead>
              <tr className="border-b border-stone-200 text-[11px] font-semibold text-stone-500">
                <th scope="col" className="py-2 pl-3 pr-1">
                  책
                </th>
                <th scope="col" className="px-1 py-2">
                  국립세종
                </th>
                <th scope="col" className="px-1 py-2">
                  세종시립
                </th>
                <th scope="col" className="py-2 pl-1 pr-3">
                  전자책
                </th>
              </tr>
            </thead>
            <tbody>
              {books.map((b) => {
                const st = statuses[b.id];
                const busy = checking.has(b.id);
                return (
                  <tr key={b.id} className="border-b border-stone-100 align-top last:border-0">
                    <th scope="row" className="py-2.5 pl-3 pr-1 font-normal">
                      <TLink to={`/book/${b.id}`} className="block">
                        <span className="line-clamp-2 text-[13px] font-semibold leading-snug text-stone-900">
                          {b.title}
                        </span>
                        <span className="mt-0.5 block truncate text-[11px] text-stone-500">
                          {b.enrichPending ? "정보 찾는 중…" : b.author || "저자 미상"}
                        </span>
                      </TLink>
                      {b.matchCandidates?.length ? (
                        <button
                          onClick={() => setPicking(b)}
                          className="mt-1 rounded-full bg-amber-100 px-2 py-0.5 text-[10px] font-semibold text-amber-900"
                        >
                          이 책이 맞나요?
                        </button>
                      ) : null}
                    </th>
                    <td className="px-1 py-2.5">
                      <StatusCell s={st?.nl} busy={busy && !st} onOpen={() => openLibrary("nl", b.title)} />
                    </td>
                    <td className="px-1 py-2.5">
                      <StatusCell s={st?.city} busy={busy && !st} onOpen={() => openLibrary("city", b.title)} />
                    </td>
                    <td className="py-2.5 pl-1 pr-3">
                      <EbookCell e={st?.ebook} busy={busy && !st} />
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}

      <p className="mt-3 px-1 text-[11px] leading-relaxed text-stone-400">
        상태 칸을 누르면 그 도서관에서 <b>책 제목으로 검색한 화면</b>이 열려요. 로그인 · 예약 · 대출은 도서관
        사이트에서 직접 해 주세요. 상태는 도서관 검색 화면을 읽어 판단하며, 이 탭을 열 때마다 새로 확인해요.
      </p>

      {adding && (
        <WishAddSheet onClose={() => setAdding(false)} onSaved={(t) => flash(`“${t}”을 담았어요`)} />
      )}

      {picking && (
        <div className="sheet-backdrop fixed inset-0 z-[60] flex items-end justify-center bg-black/30" onClick={() => setPicking(null)}>
          <div
            className="sheet max-h-[80vh] w-full max-w-md overflow-y-auto rounded-t-3xl bg-white px-5 pt-3 shadow-2xl"
            style={{ paddingBottom: "calc(20px + env(safe-area-inset-bottom, 0px))" }}
            onClick={(e) => e.stopPropagation()}
          >
            <div className="mx-auto mb-3 h-1 w-10 rounded-full bg-stone-300" />
            <h3 className="text-base font-bold">“{picking.title}” — 어느 책인가요?</h3>
            <ul className="mt-3 flex flex-col gap-2">
              {picking.matchCandidates?.map((c, i) => (
                <li key={`${c.isbn ?? c.title}-${i}`}>
                  <button
                    onClick={() => pick(picking, c)}
                    className="flex w-full gap-3 rounded-xl border border-stone-200 p-2 text-left active:bg-stone-50"
                  >
                    <div className="h-[60px] w-[42px] flex-none overflow-hidden rounded bg-stone-200">
                      {c.coverUrl && <img src={c.coverUrl} alt="" className="h-full w-full object-cover" />}
                    </div>
                    <div className="min-w-0">
                      <p className="text-sm font-semibold">{c.title}</p>
                      <p className="truncate text-xs text-stone-500">
                        {[c.author, c.publisher, c.publishedDate?.slice(0, 4)].filter(Boolean).join(" · ")}
                      </p>
                    </div>
                  </button>
                </li>
              ))}
            </ul>
            <button
              onClick={() => {
                updateBook(picking.id, { matchCandidates: undefined });
                setPicking(null);
              }}
              className="mt-3 h-11 w-full rounded-xl bg-stone-100 text-sm text-stone-600"
            >
              목록에 없어요 · 제목만 둘게요
            </button>
          </div>
        </div>
      )}
    </div>
  );
}

function StatusCell({ s, busy, onOpen }: { s?: LibStatus; busy: boolean; onOpen: () => void }) {
  const l = busy ? { text: "확인 중…", tone: "muted" as const, sub: undefined } : stateLabel(s);
  return (
    <button
      onClick={onOpen}
      title={l.sub ?? "도서관에서 검색"}
      className={`flex w-full min-w-[78px] flex-col items-start rounded-lg px-2 py-1.5 text-left ring-1 ${TONE[l.tone]}`}
    >
      <span className="text-[11px] font-bold leading-tight">{l.text}</span>
      {l.sub && <span className="mt-0.5 line-clamp-2 text-[10px] leading-tight opacity-80">{l.sub}</span>}
      <span className="mt-0.5 text-[10px] font-semibold opacity-70">열기 ›</span>
    </button>
  );
}

function EbookCell({ e, busy }: { e?: BookLibStatus["ebook"]; busy: boolean }) {
  if (busy || !e) return <span className="text-[11px] text-stone-400">확인 중</span>;
  if (e.has === null) return <span className="text-[11px] text-stone-400" title={e.note}>? 확인 불가</span>;
  if (!e.has)
    return (
      <span className="flex flex-col text-[11px] leading-tight text-stone-400">
        <span className="text-[13px] font-bold">X</span>
        {e.where && <span>{e.where}</span>}
      </span>
    );
  return (
    <span className="flex flex-col text-[11px] leading-tight">
      <span className="text-[13px] font-bold text-[#17703a]">O</span>
      {e.where && <span className="font-semibold text-stone-700">{e.where}</span>}
      <span className={e.state === "available" ? "text-[#17703a]" : e.state ? "text-amber-700" : "text-stone-500"}>
        {e.state === "available" ? "대여가능" : e.state === "loaned" ? "대여중" : e.note ?? "대여 여부는 열어서"}
      </span>
    </span>
  );
}
