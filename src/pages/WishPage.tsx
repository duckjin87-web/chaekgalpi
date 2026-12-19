import { useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { useLocation } from "react-router-dom";
import type { Book, BookCandidate } from "../types";
import { snapshotBooks, useLibraryStore } from "../store/useLibraryStore";
import { useUndoStore } from "../store/useUndoStore";
import { cleanTitle, enrichWishBook, fillFrom } from "../lib/wishEnrich";
import {
  fetchLibStatus,
  fetchEbookOnly,
  libraryLink,
  loadStatusCache,
  saveStatusCache,
  type BookLibStatus,
  type LibStatus,
} from "../lib/libraryStatus";
import TLink from "../components/common/TLink";
import WishAddSheet from "../components/wish/WishAddSheet";

/** 읽고 싶은 책 — 국립세종도서관 대여 상태를 표로 (세종시립은 외부 조회를 막고 있어 보류) */
export default function WishPage() {
  const allBooks = useLibraryStore((s) => s.books);
  const updateBook = useLibraryStore((s) => s.updateBook);
  const removeBook = useLibraryStore((s) => s.removeBook);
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
  // 아래 탭 ＋ → '읽고 싶은 책 담기'로 들어오면 바로 담기 창
  const addWishReq = (useLocation().state as { addWish?: number } | null)?.addWish;
  useEffect(() => {
    if (addWishReq) setAdding(true);
  }, [addWishReq]);
  const [picking, setPicking] = useState<Book | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const runRef = useRef(0);
  const statusesRef = useRef(statuses);
  statusesRef.current = statuses;
  // 조회할 책 선택 (체크한 것만 조회, 나머지는 마지막 결과 유지) — 다음에 열어도 기억
  const [selected, setSelected] = useState<Set<string>>(loadSelected);
  function toggle(id: string) {
    setSelected((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      saveSelected(next);
      return next;
    });
  }
  // 조회 조건: 전체 상태 / 전자책 여부만 (빠름)
  const [scope, setScope] = useState<"all" | "ebook">(() => {
    try {
      return localStorage.getItem("chaekgalpi-wish-scope") === "ebook" ? "ebook" : "all";
    } catch {
      return "all";
    }
  });
  function changeScope(v: "all" | "ebook") {
    setScope(v);
    try {
      localStorage.setItem("chaekgalpi-wish-scope", v);
    } catch {
      /* 무시 */
    }
  }
  // 정렬: 최근 담은 순 / 제목 오름·내림차순 / 대여 가능 많은 순 (선택 기억)
  type Sort = "recent" | "asc" | "desc" | "avail";
  const [sort, setSort] = useState<Sort>(() => {
    try {
      const v = localStorage.getItem("chaekgalpi-wish-sort");
      return v === "asc" || v === "desc" || v === "avail" ? v : "recent";
    } catch {
      return "recent";
    }
  });
  // 보기 필터: 대여 가능한 책만 / 전자책 있는 책만 (둘 다 고르면 둘 다 되는 책)
  const [only, setOnly] = useState<{ avail: boolean; ebook: boolean }>(() => {
    try {
      return { avail: false, ebook: false, ...JSON.parse(localStorage.getItem("chaekgalpi-wish-only") ?? "{}") };
    } catch {
      return { avail: false, ebook: false };
    }
  });
  function toggleOnly(k: "avail" | "ebook") {
    setOnly((o) => {
      const n = { ...o, [k]: !o[k] };
      try {
        localStorage.setItem("chaekgalpi-wish-only", JSON.stringify(n));
      } catch {
        /* 무시 */
      }
      return n;
    });
  }
  const availOf = (id: string) => statuses[id]?.nl?.availableCopies ?? (statuses[id]?.nl?.state === "available" ? 1 : 0);
  const ebookOf = (id: string) => statuses[id]?.ebook?.has === true;
  function changeSort(v: Sort) {
    setSort(v);
    try {
      localStorage.setItem("chaekgalpi-wish-sort", v);
    } catch {
      /* 무시 */
    }
  }
  const rows = useMemo(() => {
    let list = books.filter((b) => (!only.avail || availOf(b.id) > 0) && (!only.ebook || ebookOf(b.id)));
    if (sort === "avail") {
      // 대여 가능 권수가 많은 순, 같으면 전자책 있는 책 먼저
      list = [...list].sort((a, b) => availOf(b.id) - availOf(a.id) || Number(ebookOf(b.id)) - Number(ebookOf(a.id)));
    } else if (sort !== "recent") {
      const dir = sort === "asc" ? 1 : -1;
      list = [...list].sort((a, b) => dir * cleanTitle(a.title).localeCompare(cleanTitle(b.title), "ko", { numeric: true }));
    }
    return list;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [books, sort, only, statuses]);
  // 10 정렬 이동: 정렬 · 걸러 보기가 바뀌면 줄이 새 자리로 미끄러진다 (FLIP)
  const tbodyRef = useRef<HTMLTableSectionElement>(null);
  const rowPos = useRef(new Map<string, number>());
  useLayoutEffect(() => {
    const body = tbodyRef.current;
    if (!body) return;
    const reduce = window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;
    const had = rowPos.current.size > 0;
    const next = new Map<string, number>();
    body.querySelectorAll<HTMLElement>("tr[data-row]").forEach((tr) => {
      const id = tr.dataset.row!;
      const top = tr.offsetTop;
      next.set(id, top);
      if (reduce) return;
      const prev = rowPos.current.get(id);
      if (prev !== undefined && prev !== top) {
        tr.animate([{ transform: `translateY(${prev - top}px)` }, { transform: "none" }], { duration: 380, easing: "cubic-bezier(.2,.8,.2,1)" });
      } else if (prev === undefined && had) {
        tr.animate([{ opacity: 0, transform: "translateY(-6px)" }, { opacity: 1, transform: "none" }], { duration: 260, easing: "ease-out" });
      }
    });
    rowPos.current = next;
  });
  const picked = books.filter((b) => selected.has(b.id));
  const allPicked = books.length > 0 && picked.length === books.length;
  function toggleAll() {
    const next = allPicked ? new Set<string>() : new Set(books.map((b) => b.id));
    saveSelected(next);
    setSelected(next);
  }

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
          const prevSt = statusesRef.current[b.id];
          const st = scope === "ebook" ? await fetchEbookOnly(b, prevSt) : await fetchLibStatus(b);
          setStatuses((prev) => {
            const next = { ...prev, [b!.id]: scope === "ebook" ? { ...st, ...(prev[b!.id] ?? {}), ebook: st.ebook, ebookAt: st.ebookAt, at: prev[b!.id]?.at ?? st.at } : st };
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
    // 전자책만 조회는 가벼워서 더 많이 동시에
    await Promise.all(Array.from({ length: scope === "ebook" ? 4 : 2 }, worker));
  }

  // 예전에 "제목 | 저자 | 출판사"로 저장된 책은 제목만 남긴다
  useEffect(() => {
    for (const b of books) {
      const t = cleanTitle(b.title);
      if (t !== b.title) updateBook(b.id, { title: t });
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // 대여 상태는 '조회' 버튼을 눌렀을 때만 불러온다 (탭을 열 때는 지난 결과만 보여준다)
  // 정보를 못 채운 책은 여기서 다시 채운다 (도서관 조회와는 별개)
  useEffect(() => {
    void (async () => {
      for (const b of books.filter((x) => x.enrichPending)) await enrichWishBook(b, updateBook);
    })();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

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

  /** 체크한 책을 읽고 싶은 목록(서재)에서 지운다 */
  function deletePicked() {
    if (!picked.length) {
      flash("지울 책을 왼쪽 체크박스로 먼저 골라 주세요");
      return;
    }
    // 13 삭제 되돌리기: 묻지 않고 지운 뒤 '되돌리기'
    const snaps = snapshotBooks(picked.map((b) => b.id));
    const prevSel = new Set(selected);
    for (const b of picked) removeBook(b.id);
    const next = new Set([...selected].filter((id) => !picked.some((b) => b.id === id)));
    saveSelected(next);
    setSelected(next);
    useUndoStore.getState().show(
      picked.length === 1 ? `‘${cleanTitle(picked[0].title)}’ 삭제됨` : `${picked.length}권 삭제됨`,
      () => {
        useLibraryStore.getState().restoreBooks(snaps);
        saveSelected(prevSel);
        setSelected(prevSel);
      }
    );
  }

  const lastAt = Math.max(0, ...books.map((b) => statuses[b.id]?.at ?? 0));

  return (
    <div className="paper-texture min-h-screen px-4 pb-28 pt-4">
      <header className="mb-3 flex items-end justify-between px-1">
        <div className="flex flex-col gap-0.5">
          <span className="text-[13px] font-semibold text-stone-500">국립세종도서관 기준</span>
          <h1 className="font-serif text-[30px] font-extrabold leading-tight tracking-tight text-ink">읽고 싶은 책</h1>
        </div>
        <div className="mb-1 flex items-center gap-2">
          {/* 체크한 책 삭제 */}
          <button
            onClick={deletePicked}
            aria-label="체크한 책 삭제"
            className={`flex h-11 items-center gap-1 rounded-full px-3.5 text-[13px] font-semibold shadow ${
              picked.length ? "bg-red-600 text-white" : "bg-white text-stone-500"
            }`}
          >
            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden="true">
              <path d="M4 7h16M10 11v6M14 11v6M6 7l1 13h10l1-13M9 7V4h6v3" />
            </svg>
            삭제{picked.length ? ` ${picked.length}` : ""}
          </button>
          <button
            onClick={() => setAdding(true)}
            aria-label="읽고 싶은 책 담기"
            className="flex h-11 w-11 items-center justify-center rounded-full bg-emerald-700 text-2xl leading-none text-white shadow"
          >
            +
          </button>
        </div>
      </header>

      <div className="mb-2 flex items-center justify-between px-1 text-xs text-stone-500">
        <span>
          {books.length}권 ·{" "}
          {checking.size > 0
            ? `${checking.size}권 확인 중…`
            : picked.length
              ? `${picked.length}권 선택됨`
              : lastAt
                ? `마지막 조회 ${fmtAt(lastAt)}`
                : "조회할 책을 체크하세요"}
        </span>
        <button
          onClick={() => void check(picked)}
          disabled={checking.size > 0 || picked.length === 0}
          className="h-8 rounded-full bg-white px-3 font-semibold text-stone-700 shadow-sm disabled:opacity-50"
        >
          {checking.size > 0 ? "조회 중…" : `↻ 선택 조회${picked.length ? ` (${picked.length})` : ""}`}
        </button>
      </div>

      {/* 조회 조건 + 보기(걸러 보기)를 한 줄에 */}
      <div className="mb-2 flex items-center gap-1.5 px-1 text-xs">
        <span className="whitespace-nowrap font-semibold text-stone-500">조회</span>
        <div className="flex rounded-full bg-stone-200/70 p-0.5" role="radiogroup" aria-label="조회 조건">
          {(
            [
              ["all", "전체"],
              ["ebook", "전자책만"],
            ] as const
          ).map(([v, label]) => (
            <button
              key={v}
              role="radio"
              aria-checked={scope === v}
              onClick={() => changeScope(v)}
              disabled={checking.size > 0}
              className={`h-7 whitespace-nowrap rounded-full px-2.5 font-semibold ${scope === v ? "bg-white text-stone-900 shadow-sm" : "text-stone-500"}`}
            >
              {label}
            </button>
          ))}
        </div>
        <span className="ml-auto whitespace-nowrap font-semibold text-stone-500">보기</span>
        {(
          [
            ["avail", "대여가능"],
            ["ebook", "전자책"],
          ] as const
        ).map(([k, label]) => (
          <button
            key={k}
            onClick={() => toggleOnly(k)}
            aria-pressed={only[k]}
            className={`h-7 whitespace-nowrap rounded-full border px-2.5 font-semibold ${
              only[k] ? "border-emerald-700 bg-emerald-700 text-white" : "border-stone-300 bg-white text-stone-600"
            }`}
          >
            {only[k] ? "✓ " : ""}
            {label}
          </button>
        ))}
      </div>
      {(only.avail || only.ebook) && rows.length > 0 && (
        <p className="mb-2 px-1 text-[11px] text-stone-500">
          {only.avail && only.ebook ? "대여가능 + 전자책 있는" : only.avail ? "대여가능한" : "전자책 있는"} 책 {rows.length}권 / 전체 {books.length}권
        </p>
      )}
      {(only.avail || only.ebook) && rows.length === 0 && books.length > 0 && (
        <p className="mb-2 px-1 text-[12px] text-stone-500">
          조건에 맞는 책이 없어요. 아직 조회하지 않은 책은 대여 가능 · 전자책 여부를 몰라서 빠져요 — 먼저 조회해 보세요.
        </p>
      )}

      <div className="mb-2 flex items-center gap-2 overflow-x-auto px-1 text-xs [scrollbar-width:none]">
        <span className="whitespace-nowrap font-semibold text-stone-500">정렬</span>
        <div className="flex flex-none rounded-full bg-stone-200/70 p-0.5" role="radiogroup" aria-label="정렬">
          {(
            [
              ["recent", "최근 순"],
              ["avail", "대여 가능 많은 순"],
              ["asc", "제목 ↑"],
              ["desc", "제목 ↓"],
            ] as const
          ).map(([v, label]) => (
            <button
              key={v}
              role="radio"
              aria-checked={sort === v}
              onClick={() => changeSort(v)}
              className={`h-7 whitespace-nowrap rounded-full px-2.5 font-semibold ${sort === v ? "bg-white text-stone-900 shadow-sm" : "text-stone-500"}`}
            >
              {label}
            </button>
          ))}
        </div>
      </div>

      {notice && <p className="mb-2 px-1 text-xs text-emerald-700">{notice}</p>}

      {books.length === 0 ? (
        <div className="paper-card rounded-2xl p-6 text-center text-sm text-stone-500">
          아직 담은 책이 없어요.
          <br />
          오른쪽 위 <b>+</b>를 눌러 제목만 적어 두세요.
        </div>
      ) : (
        <div className="wish-grid-wrap paper-card overflow-auto rounded-2xl">
          <table className="wish-grid w-full whitespace-nowrap text-center">
            {/* 한 화면 폭에 맞춘 열 너비 */}
            <colgroup>
              <col style={{ width: 26 }} />
              <col />
              <col style={{ width: 26 }} />
              <col style={{ width: 40 }} />
              <col style={{ width: 32 }} />
              <col style={{ width: 44 }} />
              <col style={{ width: 30 }} />
              <col style={{ width: 38 }} />
            </colgroup>
            <caption className="sr-only">읽고 싶은 책의 국립세종도서관 소장 · 대여 상태</caption>
            <thead>
              <tr className="text-[10px] font-semibold text-stone-500">
                <th scope="col" rowSpan={2} className="freeze-1 align-middle">
                  <input
                    type="checkbox"
                    checked={allPicked}
                    onChange={toggleAll}
                    aria-label="전체 선택"
                    className="h-3.5 w-3.5 accent-emerald-600"
                  />
                </th>
                <th scope="col" rowSpan={2} className="freeze-2 px-1 text-left align-middle"
                  aria-sort={sort === "asc" ? "ascending" : sort === "desc" ? "descending" : "none"}
                >
                  <button onClick={() => changeSort(sort === "asc" ? "desc" : "asc")} className="font-semibold">
                    책 제목 {sort === "asc" ? "↑" : sort === "desc" ? "↓" : ""}
                  </button>
                </th>
                <th scope="colgroup" colSpan={5} className="head-1 px-1 text-stone-700">
                  국립세종
                </th>
                <th scope="col" rowSpan={2} className="px-0 align-middle">
                  링크
                </th>
              </tr>
              <tr className="text-[9px] font-semibold tracking-tighter text-stone-500">
                <th scope="col" className="head-2 px-0">보유</th>
                <th scope="col" className="head-2 px-0">대여가능</th>
                <th scope="col" className="head-2 px-0">예약중</th>
                <th scope="col" className="head-2 px-0">서가배치</th>
                <th scope="col" className="head-2 px-0">전자책</th>
              </tr>
            </thead>
            <tbody ref={tbodyRef}>
              {rows.map((b) => {
                const st = statuses[b.id];
                const busy = checking.has(b.id) && !st;
                const nl = st?.nl;
                const c = counts(nl, busy);
                return (
                  <tr
                    data-row={b.id}
                    key={b.id}
                    className={`align-middle ${checking.has(b.id) ? "opacity-50" : ""}`}
                  >
                    <td className="freeze-1">
                      <input
                        type="checkbox"
                        checked={selected.has(b.id)}
                        onChange={() => toggle(b.id)}
                        aria-label={`${cleanTitle(b.title)} 조회 선택`}
                        className="h-3.5 w-3.5 accent-emerald-600"
                      />
                    </td>
                    <th scope="row" className="freeze-2 px-1 py-2 text-left font-normal">
                      <TLink to={`/book/${b.id}`} className="block" title={cleanTitle(b.title)}>
                        {/* 책 제목만 — 칸을 넘으면 … */}
                        <span className="block truncate text-[12px] font-semibold leading-snug text-stone-900">
                          {cleanTitle(b.title)}
                        </span>
                      </TLink>
                      {nl?.state === "unknown" && nl.note && (
                        <span className="block truncate text-[10px] leading-tight text-stone-400">{nl.note}</span>
                      )}
                      {b.matchCandidates?.length ? (
                        <button
                          onClick={() => setPicking(b)}
                          className="mt-1 block rounded-full bg-amber-100 px-2 py-0.5 text-[10px] font-semibold text-amber-900"
                        >
                          이 책이 맞나요?
                        </button>
                      ) : null}
                    </th>
                    {/* 보유 0권(도서관에 없음)은 빨간 글씨 */}
                    <td
                      className={`px-0 py-2 text-[12px] tabular-nums ${
                        c.total === "0" ? "font-extrabold text-red-600" : "font-semibold text-stone-700"
                      }`}
                    >
                      {c.total}
                    </td>
                    <td className="px-0 py-2">
                      <span
                        className={`inline-flex min-w-[22px] justify-center rounded-md px-1 py-0.5 text-[12px] font-bold tabular-nums ${
                          c.availableNum > 0 ? "bg-[#e7f6ec] text-[#17703a]" : "text-stone-400"
                        }`}
                      >
                        {c.available}
                      </span>
                    </td>
                    <td
                      className={`px-0 py-2 text-[12px] font-semibold tabular-nums ${
                        c.holdsNum > 0 ? "text-amber-700" : "text-stone-400"
                      }`}
                    >
                      {c.holds}
                    </td>
                    <td className="truncate px-0 py-2 text-[10px] leading-tight tracking-tighter text-stone-600">{c.shelf}</td>
                    <td className="px-0 py-2 text-[12px] font-bold">
                      {busy || !st ? (
                        <span className="text-stone-300">…</span>
                      ) : st.ebook.has === null ? (
                        <span className="text-stone-400">?</span>
                      ) : st.ebook.has ? (
                        <span className="text-[#17703a]">O</span>
                      ) : (
                        <span className="text-stone-400">X</span>
                      )}
                    </td>
                    <td className="px-0 py-2">
                      <button
                        onClick={() => openLibrary("nl", cleanTitle(b.title))}
                        aria-label={`${cleanTitle(b.title)} 국립세종도서관에서 열기`}
                        className="inline-flex h-7 items-center whitespace-nowrap rounded-md border border-stone-300 px-1.5 text-[10px] font-semibold text-stone-700 active:bg-stone-100"
                      >
                        열기
                      </button>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}

      <p className="mt-3 px-1 text-[11px] leading-relaxed text-stone-400">
        <b>대여가능</b>은 지금 빌릴 수 있는 권수(서고 책은 온라인 신청 후), <b>예약중</b>은 예약자 몫으로 묶여 있는 권수예요(서가에 있어도 예약자가 먼저). <b>링크</b>의 ‘열기’를 누르면
        <b>책 제목으로 검색한 화면</b>이 열려요. 로그인 · 예약 · 대출은 도서관 사이트에서 직접 해 주세요. 왼쪽에 <b>체크한 책만</b>
        ‘선택 조회’로 새로 불러오고, 나머지는 마지막 조회 결과가 그대로 남아요. 조회 조건을 <b>전자책만</b>으로 바꾸면 전자책 O/X만 빠르게 확인하고 다른 칸은 그대로 둬요.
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

/** 표의 숫자 칸 — 확인 중이면 …, 못 읽었으면 ?, 미소장이면 0 */
const SELECT_KEY = "chaekgalpi-wish-selected";
function loadSelected(): Set<string> {
  try {
    return new Set(JSON.parse(localStorage.getItem(SELECT_KEY) ?? "[]") as string[]);
  } catch {
    return new Set();
  }
}
function saveSelected(s: Set<string>) {
  try {
    localStorage.setItem(SELECT_KEY, JSON.stringify([...s]));
  } catch {
    /* 저장 못 해도 이번 화면에서는 동작 */
  }
}
/** 오늘이면 시각만, 아니면 날짜+시각 */
function fmtAt(ms: number): string {
  const d = new Date(ms);
  const t = d.toLocaleTimeString("ko-KR", { hour: "2-digit", minute: "2-digit", hour12: false });
  return d.toDateString() === new Date().toDateString() ? t : `${d.getMonth() + 1}.${d.getDate()} ${t}`;
}

function counts(s: LibStatus | undefined, busy: boolean) {
  const dash = busy ? "…" : !s ? "–" : "?";
  if (!s || busy || s.state === "unknown") {
    return { total: dash, available: dash, availableNum: 0, holds: dash, holdsNum: 0, shelf: dash };
  }
  if (s.state === "none") return { total: "0", available: "0", availableNum: 0, holds: "-", holdsNum: 0, shelf: "-" };
  const shelf = s.note ? shortShelf(s.note) : "-";
  if (s.state === "owned") {
    // 소장은 확인했지만 권별 상태를 못 읽음
    return { total: "소장", available: "?", availableNum: 0, holds: "?", holdsNum: 0, shelf };
  }
  const availableNum = s.availableCopies ?? (s.state === "available" ? 1 : 0);
  // 빌릴 수 있는 권이 모두 서고에 있으면 온라인 신청이 필요하다고 알려준다
  const stackOnly = availableNum > 0 && (s.stackCopies ?? 0) >= availableNum;
  // 예약중 = 도서관 화면처럼 예약 때문에 묶여 있는 권수
  const holdsNum = s.reservedCopies ?? 0;
  return {
    total: String(s.copies ?? "?"),
    available: String(availableNum),
    availableNum,
    holds: String(holdsNum),
    holdsNum,
    // 서고에만 있으면 '서고 · 신청' (온라인 신청 후 이용)
    shelf: stackOnly ? "서고 · 신청" : shelf,
  };
}

/** "인문예술자료실(1층)" → "인문예술 1층" */
function shortShelf(where: string): string {
  return where
    .replace(/자료실/g, "")
    .replace(/\(([^)]*)\)/g, " $1")
    .replace(/\s+/g, " ")
    .trim();
}
