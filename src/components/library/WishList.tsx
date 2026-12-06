import { useEffect, useRef, useState } from "react";
import type { Book, BookCandidate } from "../../types";
import { useLibraryStore } from "../../store/useLibraryStore";
import { enrichWishBook, fillFrom, libraryLink } from "../../lib/wishEnrich";
import TLink from "../common/TLink";

interface WishListProps {
  books: Book[];
}

/**
 * 읽고 싶은 책 — 제목만 넣으면 저장, 책 정보는 뒤에서 자동으로 채운다.
 * 책마다 국립세종도서관(1순위) · 세종시립도서관(2순위) 검색으로 바로 간다.
 */
export default function WishList({ books }: WishListProps) {
  const addBook = useLibraryStore((s) => s.addBook);
  const updateBook = useLibraryStore((s) => s.updateBook);
  const [title, setTitle] = useState("");
  const [picking, setPicking] = useState<Book | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const retried = useRef(false);

  // 지난번에 통신이 안 돼 못 채운 책은 앱을 열 때 다시 채운다
  useEffect(() => {
    if (retried.current) return;
    retried.current = true;
    const pending = books.filter((b) => b.enrichPending);
    void (async () => {
      for (const b of pending) await enrichWishBook(b, updateBook);
    })();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  function save() {
    const t = title.trim();
    if (!t) return;
    const book = addBook({ title: t, author: "", status: "읽고싶음", tags: [], enrichPending: true });
    setTitle("");
    inputRef.current?.focus();
    void enrichWishBook(book, updateBook);
  }

  function pick(book: Book, c: BookCandidate) {
    updateBook(book.id, {
      title: c.title,
      ...fillFrom({ ...book, author: "" }, c),
      matchCandidates: undefined,
      metaChecked: false, // 상세 화면을 열면 목차 등 나머지도 채운다
    });
    setPicking(null);
  }

  function openLibrary(lib: "nl" | "city", t: string) {
    // 도서관 화면에서 검색어를 다시 넣어야 할 때를 대비해 제목을 복사해 둔다
    void navigator.clipboard?.writeText(t)?.catch(() => {});
    setNotice(`“${t}” 제목을 복사했어요`);
    window.setTimeout(() => setNotice(null), 2500);
    window.open(libraryLink(lib, t), "_blank", "noopener");
  }

  return (
    <section className="mb-6">
      <h2 className="mb-2 font-serif text-[22px] font-bold tracking-tight text-ink">읽고 싶은 책</h2>

      <form
        className="paper-card mb-3 flex items-center gap-2 rounded-2xl p-2"
        onSubmit={(e) => {
          e.preventDefault();
          save();
        }}
      >
        <label htmlFor="wish-title" className="sr-only">
          읽고 싶은 책 제목
        </label>
        <input
          id="wish-title"
          ref={inputRef}
          value={title}
          onChange={(e) => setTitle(e.target.value)}
          placeholder="책 제목만 적고 저장"
          enterKeyHint="done"
          autoComplete="off"
          className="h-11 min-w-0 flex-1 border-0 bg-transparent px-2 text-base outline-none"
        />
        <button
          type="submit"
          disabled={!title.trim()}
          className="h-11 flex-none rounded-xl bg-emerald-700 px-5 text-sm font-semibold text-white disabled:opacity-40"
        >
          저장
        </button>
      </form>

      {notice && <p className="mb-2 px-1 text-xs text-emerald-700">{notice}</p>}

      {books.length === 0 ? (
        <p className="px-1 text-sm text-stone-400">아직 없어요. 생각날 때 제목만 적어 두세요.</p>
      ) : (
        <ul className="paper-card divide-y divide-stone-200/70 overflow-hidden rounded-2xl">
          {books.map((b) => (
            <li key={b.id} className="flex gap-3 p-3">
              <TLink to={`/book/${b.id}`} className="flex-none">
                <div
                  data-cover
                  className="flex h-[66px] w-[46px] items-center justify-center overflow-hidden rounded bg-stone-200 text-[10px] text-stone-400 shadow-sm"
                >
                  {b.coverUrl ? <img src={b.coverUrl} alt="" className="h-full w-full object-cover" /> : "표지"}
                </div>
              </TLink>
              <div className="flex min-w-0 flex-1 flex-col gap-1">
                <TLink to={`/book/${b.id}`} className="min-w-0">
                  <p className="truncate text-[15px] font-semibold text-stone-900">{b.title}</p>
                  <p className="truncate text-xs text-stone-500">
                    {b.enrichPending
                      ? "책 정보 찾는 중…"
                      : [b.author, b.publisher].filter(Boolean).join(" · ") || "저자 정보 없음"}
                  </p>
                </TLink>
                {b.matchCandidates?.length ? (
                  <button
                    onClick={() => setPicking(b)}
                    className="self-start rounded-full bg-amber-100 px-2.5 py-1 text-[11px] font-semibold text-amber-900"
                  >
                    이 책이 맞나요? 골라 주세요
                  </button>
                ) : null}
                <div className="mt-0.5 flex gap-1.5">
                  <button
                    onClick={() => openLibrary("nl", b.title)}
                    className="h-8 rounded-lg border border-stone-300 px-2.5 text-[12px] font-semibold text-stone-700 active:bg-stone-100"
                  >
                    국립세종 찾기
                  </button>
                  <button
                    onClick={() => openLibrary("city", b.title)}
                    className="h-8 rounded-lg border border-stone-300 px-2.5 text-[12px] font-medium text-stone-600 active:bg-stone-100"
                  >
                    세종시립 찾기
                  </button>
                </div>
              </div>
            </li>
          ))}
        </ul>
      )}

      {picking && (
        <div className="sheet-backdrop fixed inset-0 z-50 flex items-end justify-center bg-black/30" onClick={() => setPicking(null)}>
          <div
            className="sheet max-h-[80vh] w-full max-w-md overflow-y-auto rounded-t-3xl bg-white px-5 pt-3 text-stone-800 shadow-2xl"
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
    </section>
  );
}
