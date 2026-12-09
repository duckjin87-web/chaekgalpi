import { useEffect, useRef, useState } from "react";
import type { Book } from "../../types";
import { useLibraryStore } from "../../store/useLibraryStore";
import { searchBooksByTitle, type BookSearchResult } from "../../lib/bookSearch";
import { cleanTitle, fillFrom, normTitle } from "../../lib/wishEnrich";

interface WishAddSheetProps {
  onClose: () => void;
  /** 저장 후 (토스트 등) */
  onSaved?: (title: string) => void;
}

/**
 * 읽고 싶은 책 담기 — 제목만 적고 저장.
 * 제목이 딱 맞는 책이 있으면 바로 저장하고, 아니면 비슷한 제목의 책 목록을 보여줘 고르게 한다.
 */
export default function WishAddSheet({ onClose, onSaved }: WishAddSheetProps) {
  const addBook = useLibraryStore((s) => s.addBook);
  const updateBook = useLibraryStore((s) => s.updateBook);
  const books = useLibraryStore((s) => s.books);
  const [dupMsg, setDupMsg] = useState<string | null>(null);

  /** 같은 책이 이미 있으면 그 책 (제목이 같거나 ISBN 이 같으면) */
  function findDup(t: string, isbn?: string): Book | undefined {
    const key = normTitle(cleanTitle(t));
    return books.find((b) => (isbn && b.isbn && b.isbn === isbn) || normTitle(cleanTitle(b.title)) === key);
  }
  function dupText(b: Book): string {
    return b.status === "읽고싶음"
      ? `“${cleanTitle(b.title)}”은(는) 이미 추가된 책입니다.`
      : `“${cleanTitle(b.title)}”은(는) 이미 서재에 있는 책입니다 (${b.status === "읽는중" ? "읽는 중" : "완독"}).`;
  }
  const [title, setTitle] = useState("");
  const [phase, setPhase] = useState<"input" | "searching" | "pick">("input");
  const [results, setResults] = useState<BookSearchResult[]>([]);
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    inputRef.current?.focus();
  }, []);

  function save(base: { title: string }, match?: BookSearchResult, pending = false) {
    // 중복 등록 막기
    const dup = findDup(base.title, match?.isbn);
    if (dup) {
      setDupMsg(dupText(dup));
      setPhase("input");
      return;
    }
    const book = addBook({ title: cleanTitle(base.title), author: "", status: "읽고싶음", tags: [], enrichPending: pending });
    if (match) updateBook(book.id, { ...fillFrom({ ...book } as Book, match), metaChecked: false });
    onSaved?.(base.title);
    onClose();
  }

  async function submit() {
    const t = title.trim();
    if (!t) return;
    const dup = findDup(t);
    if (dup) {
      setDupMsg(dupText(dup));
      return;
    }
    setPhase("searching");
    let found: BookSearchResult[];
    try {
      found = await searchBooksByTitle(t);
    } catch {
      // 통신이 안 되면 제목만 저장하고, 다음에 앱을 열 때 정보를 채운다
      save({ title: t }, undefined, true);
      return;
    }
    const exact = found.find((r) => normTitle(cleanTitle(r.title)) === normTitle(cleanTitle(t)));
    if (exact) {
      save({ title: exact.title }, exact);
      return;
    }
    if (found.length === 0) {
      save({ title: t });
      return;
    }
    setResults(found.slice(0, 8));
    setPhase("pick");
  }

  return (
    <div className="sheet-backdrop fixed inset-0 z-[60] flex items-end justify-center bg-black/30" onClick={onClose}>
      <div
        className="sheet flex max-h-[85vh] w-full max-w-md flex-col rounded-t-3xl bg-white px-5 pt-3 text-stone-800 shadow-2xl"
        style={{ paddingBottom: "calc(18px + env(safe-area-inset-bottom, 0px))" }}
        onClick={(e) => e.stopPropagation()}
      >
        <div className="mx-auto mb-3 h-1 w-10 flex-none rounded-full bg-stone-300" />
        <div className="mb-3 flex flex-none items-center justify-between">
          <h2 className="text-base font-bold">읽고 싶은 책 담기</h2>
          <button onClick={onClose} className="h-9 rounded-full bg-stone-100 px-4 text-sm text-stone-600">
            닫기
          </button>
        </div>

        <form
          className="flex flex-none items-center gap-2"
          onSubmit={(e) => {
            e.preventDefault();
            void submit();
          }}
        >
          <label htmlFor="wish-add-title" className="sr-only">
            책 제목
          </label>
          <input
            id="wish-add-title"
            ref={inputRef}
            value={title}
            onChange={(e) => {
              setTitle(e.target.value);
              setDupMsg(null);
              if (phase === "pick") setPhase("input");
            }}
            placeholder="책 제목"
            enterKeyHint="done"
            autoComplete="off"
            className="h-12 min-w-0 flex-1 rounded-xl border-0 bg-stone-100 px-3 text-base outline-none"
          />
          <button
            type="submit"
            disabled={!title.trim() || phase === "searching"}
            className="h-12 flex-none rounded-xl bg-emerald-700 px-5 text-sm font-semibold text-white disabled:opacity-40"
          >
            {phase === "searching" ? "찾는 중…" : "저장"}
          </button>
        </form>

        {dupMsg && (
          <p role="alert" className="mt-3 flex-none rounded-xl bg-amber-50 px-3 py-2.5 text-sm font-semibold text-amber-900">
            {dupMsg}
          </p>
        )}

        {phase === "pick" && (
          <div className="mt-4 flex min-h-0 flex-col">
            <p className="mb-2 flex-none text-sm text-stone-600">
              “{title.trim()}”과 똑같은 제목이 없어요. <b>비슷한 책</b> 중에서 골라 주세요.
            </p>
            <ul className="flex min-h-0 flex-col gap-2 overflow-y-auto">
              {results.map((r, i) => (
                <li key={`${r.isbn ?? r.title}-${i}`}>
                  <button
                    onClick={() => save({ title: r.title }, r)}
                    className="flex w-full gap-3 rounded-xl border border-stone-200 p-2 text-left active:bg-stone-50"
                  >
                    <div className="h-[60px] w-[42px] flex-none overflow-hidden rounded bg-stone-200">
                      {r.coverUrl && <img src={r.coverUrl} alt="" className="h-full w-full object-cover" />}
                    </div>
                    <div className="min-w-0">
                      <p className="text-sm font-semibold">{r.title}</p>
                      <p className="truncate text-xs text-stone-500">
                        {[r.author, r.publisher, r.publishedDate?.slice(0, 4)].filter(Boolean).join(" · ")}
                      </p>
                    </div>
                  </button>
                </li>
              ))}
            </ul>
            <button
              onClick={() => save({ title: title.trim() })}
              className="mt-3 h-11 flex-none rounded-xl bg-stone-100 text-sm text-stone-600"
            >
              목록에 없어요 · 입력한 제목 그대로 저장
            </button>
          </div>
        )}
      </div>
    </div>
  );
}
