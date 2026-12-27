import { useEffect, useRef, useState } from "react";
import type { Book, BookStatus, ReadingPrompts } from "../../types";
import { searchBooksByTitle, fetchBookByIsbn, type BookSearchResult } from "../../lib/bookSearch";
import { cleanTitle } from "../../lib/wishEnrich";
import { useLibraryStore } from "../../store/useLibraryStore";
import { findDuplicate, statusLabel } from "../../lib/bookDup";
import { fetchReadingPrompts, generateReadingPrompts } from "../../lib/readingPrompts";

interface AddBookModalProps {
  onClose: () => void;
  onAdd: (book: Omit<Book, "id" | "createdAt">) => void;
}

export default function AddBookModal({ onClose, onAdd }: AddBookModalProps) {
  const [title, setTitle] = useState("");
  const [author, setAuthor] = useState("");
  const [pageCount, setPageCount] = useState("");
  const [publisher, setPublisher] = useState("");
  const [publishedDate, setPublishedDate] = useState("");
  const [isbn, setIsbn] = useState("");
  const [coverUrl, setCoverUrl] = useState<string | undefined>(undefined);
  const [status, setStatus] = useState<BookStatus>("읽고싶음");
  const [dupMsg, setDupMsg] = useState<string | null>(null);
  const [tagsInput, setTagsInput] = useState("");

  const [results, setResults] = useState<BookSearchResult[]>([]);
  const [searching, setSearching] = useState(false);
  const [searchError, setSearchError] = useState<string | null>(null);
  const lastAppliedTitle = useRef<string | null>(null);
  const searchSeq = useRef(0);

  const [bookType, setBookType] = useState<"종이책" | "전자책">("종이책");

  // 서평 기반 질문 — 제안할 때마다 히스토리에 쌓아 앞/뒤로 골라볼 수 있게
  const [promptHistory, setPromptHistory] = useState<
    { prompts: ReadingPrompts; source: "ai" | "local" }[]
  >([]);
  const [hidx, setHidx] = useState(0);
  const [promptsLoading, setPromptsLoading] = useState(false);
  const autoPromptSeq = useRef(0);
  const [promptsError, setPromptsError] = useState<string | null>(null);
  const bookMetaRef = useRef<{ description?: string; categories?: string[] }>({});
  const [toc, setToc] = useState<string[] | undefined>(undefined);

  const current = promptHistory[hidx];
  const prompts = current?.prompts ?? null;
  const promptsSource = current?.source ?? null;

  async function suggestPrompts(meta?: { title: string; author: string; description?: string; categories?: string[] }) {
    const src = meta ?? {
      title,
      author,
      description: bookMetaRef.current.description,
      categories: bookMetaRef.current.categories,
    };
    if (!src.title.trim()) return;
    setPromptsLoading(true);
    setPromptsError(null);
    try {
      const { prompts: p, source, error } = await fetchReadingPrompts(src);
      setPromptHistory((prev) => {
        const base = prev.slice(0, hidx + 1);
        const next = [...base, { prompts: p, source }];
        setHidx(next.length - 1);
        return next;
      });
      if (source === "local" && error) {
        setPromptsError(
          error === "quota"
            ? "AI 무료 사용량이 초과됐어요. 잠시 후(또는 내일) 다시 시도해 주세요. (지금은 기본 질문)"
            : `AI 생성 실패: ${error} (지금은 기본 질문)`
        );
      }
    } finally {
      setPromptsLoading(false);
    }
  }

  useEffect(() => {
    if (title.trim().length < 2 || title === lastAppliedTitle.current) return;
    const timer = window.setTimeout(() => {
      handleSearch();
    }, 600);
    return () => window.clearTimeout(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [title]);

  async function handleSearch() {
    if (!title.trim()) return;
    // 타이핑 중 여러 검색이 겹치면 마지막 요청의 결과만 반영한다
    const reqId = ++searchSeq.current;
    setSearching(true);
    setSearchError(null);
    try {
      const found = await searchBooksByTitle(title);
      if (reqId !== searchSeq.current) return;
      setResults(found);
      if (found.length === 0) setSearchError("검색 결과가 없어요. 직접 입력해주세요.");
    } catch (e) {
      if (reqId !== searchSeq.current) return;
      setResults([]);
      setSearchError(
        `${e instanceof Error ? e.message : "검색에 실패했어요."} 직접 입력하거나 다시 검색해 주세요.`
      );
    } finally {
      if (reqId === searchSeq.current) setSearching(false);
    }
  }

  function applyResult(result: BookSearchResult) {
    lastAppliedTitle.current = result.title;
    setTitle(cleanTitle(result.title));
    setAuthor(result.author);
    setCoverUrl(result.coverUrl);
    if (result.pageCount) setPageCount(String(result.pageCount));
    setPublisher(result.publisher ?? "");
    setPublishedDate(result.publishedDate ?? "");
    setIsbn(result.isbn ?? "");
    setToc(result.toc);
    setResults([]);
    bookMetaRef.current = { description: result.description, categories: result.categories };
    // 책 선택 시: 먼저 기본 질문을 바로 보여주고(아래) AI 질문이 오면 바꿔 넣는다
    setPromptHistory([
      {
        prompts: generateReadingPrompts({
          title: result.title,
          author: result.author,
          description: result.description,
          categories: result.categories,
        }),
        source: "local",
      },
    ]);
    setHidx(0);
    // 이어서 서평 기반 AI 질문을 자동으로 받아 바꿔 넣는다 (실패하면 기본 질문 그대로)
    const seq = ++autoPromptSeq.current;
    setPromptsLoading(true);
    setPromptsError(null);
    void fetchReadingPrompts({
      title: result.title,
      author: result.author,
      description: result.description,
      categories: result.categories,
    })
      .then((r) => {
        if (seq !== autoPromptSeq.current || r.source !== "ai") return;
        setPromptHistory((prev) => {
          const next = [...prev, { prompts: r.prompts, source: "ai" as const }];
          setHidx(next.length - 1);
          return next;
        });
      })
      .catch(() => {})
      .finally(() => {
        if (seq === autoPromptSeq.current) setPromptsLoading(false);
      });
    // ISBN으로 페이지수·목차 등 상세 정보 보강 (검색 목록엔 없을 수 있음)
    if (result.isbn) {
      void fetchBookByIsbn(result.isbn).then((detail) => {
        if (!detail) return;
        if (detail.pageCount) setPageCount((p) => p || String(detail.pageCount));
        if (detail.publisher) setPublisher((p) => p || detail.publisher!);
        if (detail.publishedDate) setPublishedDate((p) => p || detail.publishedDate!);
        if (detail.toc?.length) setToc(detail.toc);
        if (detail.description) bookMetaRef.current.description = detail.description;
      });
    }
  }

  function handleSubmit() {
    if (!title.trim()) return;
    // 읽고 싶은 책은 같은 제목이 이미 있으면 저장하지 않는다
    if (status === "읽고싶음") {
      const dup = findDuplicate(useLibraryStore.getState().books, { title: title.trim(), author: author.trim(), isbn: isbn.trim() || undefined });
      if (dup) {
        setDupMsg(`“${dup.title}”은(는) 이미 등록된 책입니다 (${statusLabel(dup.status)}).`);
        return;
      }
    }
    onAdd({
      title: title.trim(),
      author: author.trim(),
      coverUrl,
      bookType,
      // 전자책도 종이책 기준 전체 페이지를 저장해 두고 % → 페이지 환산에 쓴다
      pageCount: pageCount ? Number(pageCount) : undefined,
      publisher: publisher.trim() || undefined,
      publishedDate: publishedDate.trim() || undefined,
      isbn: isbn.trim() || undefined,
      description: bookMetaRef.current.description,
      toc: toc && toc.length ? toc : undefined,
      status,
      tags: tagsInput
        .split(",")
        .map((t) => t.trim())
        .filter(Boolean),
      readingPrompts: prompts ?? undefined,
    });
    onClose();
  }

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/30">
      <div className="paper-card max-h-[90vh] w-80 space-y-3 overflow-y-auto rounded-md p-5">
        <h2 className="font-serif text-lg text-stone-800">책 추가</h2>
        <div>
          <label className="block text-xs font-medium text-stone-600">제목</label>
          <div className="mt-1 flex gap-1">
            <input
              autoFocus
              className="w-full rounded border border-stone-300 px-2 py-1 text-sm"
              value={title}
              onChange={(e) => { setTitle(e.target.value); setDupMsg(null); }}
              onKeyDown={(e) => {
                if (e.key === "Enter") {
                  e.preventDefault();
                  handleSearch();
                }
              }}
            />
            <button
              onClick={handleSearch}
              disabled={searching || !title.trim()}
              className="shrink-0 rounded bg-stone-700 px-2 py-1 text-xs text-white hover:bg-stone-800 disabled:opacity-50"
            >
              {searching ? "검색중…" : "검색"}
            </button>
          </div>
          {searchError && <p className="mt-1 text-xs text-red-500">{searchError}</p>}
          {results.length > 0 && (
            <ul className="mt-1 max-h-40 space-y-1 overflow-y-auto rounded border border-stone-200 p-1">
              {results.map((r, i) => (
                <li key={i}>
                  <button
                    onClick={() => applyResult(r)}
                    className="flex w-full items-center gap-2 rounded px-1 py-1 text-left text-xs hover:bg-stone-100"
                  >
                    {r.coverUrl && (
                      <img src={r.coverUrl} alt={r.title} className="h-8 w-6 shrink-0 object-cover" />
                    )}
                    <span className="truncate">
                      <span className="font-medium text-stone-800">{r.title}</span>
                      {r.author && <span className="text-stone-500"> · {r.author}</span>}
                      {r.publisher && <span className="text-stone-400"> · {r.publisher}</span>}
                      {r.pageCount ? <span className="text-stone-400"> · {r.pageCount}p</span> : null}
                    </span>
                  </button>
                </li>
              ))}
            </ul>
          )}
        </div>
        <div>
          <label className="block text-xs font-medium text-stone-600">저자</label>
          <input
            className="mt-1 w-full rounded border border-stone-300 px-2 py-1 text-sm"
            value={author}
            onChange={(e) => setAuthor(e.target.value)}
          />
        </div>
        <div className="flex gap-2">
          <div className="flex-1">
            <label className="block text-xs font-medium text-stone-600">책 유형</label>
            <select
              className="mt-1 w-full rounded border border-stone-300 px-2 py-1 text-sm"
              value={bookType}
              onChange={(e) => setBookType(e.target.value as "종이책" | "전자책")}
            >
              <option value="종이책">종이책</option>
              <option value="전자책">전자책</option>
            </select>
          </div>
          <div className="flex-1">
            <label className="block text-xs font-medium text-stone-600">출판일</label>
            <input
              className="mt-1 w-full rounded border border-stone-300 px-2 py-1 text-sm"
              value={publishedDate}
              onChange={(e) => setPublishedDate(e.target.value)}
              placeholder="2020"
            />
          </div>
        </div>
        {/* 페이지 수 · 출판사 한 줄 */}
        <div className="flex gap-2">
          <div className="flex-1">
            <label className="block text-xs font-medium text-stone-600">
              {bookType === "전자책" ? "전체 페이지(종이책)" : "페이지 수"}
            </label>
            <input
              type="number"
              min={0}
              inputMode="numeric"
              className="mt-1 w-full rounded border border-stone-300 px-2 py-1 text-sm"
              value={pageCount}
              onChange={(e) => setPageCount(e.target.value)}
            />
          </div>
          <div className="flex-1">
            <label className="block text-xs font-medium text-stone-600">출판사</label>
            <input
              className="mt-1 w-full rounded border border-stone-300 px-2 py-1 text-sm"
              value={publisher}
              onChange={(e) => setPublisher(e.target.value)}
            />
          </div>
        </div>
        {bookType === "전자책" && (
          <p className="-mt-1 text-[11px] text-stone-400">
            📱 전자책은 진도를 %로 기록하고, 이 페이지 수로 환산해 보여드려요.
          </p>
        )}
        {/* ISBN · 상태 한 줄 */}
        <div className="flex gap-2">
          <div className="flex-1">
            <label className="block text-xs font-medium text-stone-600">ISBN</label>
            <input
              className="mt-1 w-full rounded border border-stone-300 px-2 py-1 text-sm"
              value={isbn}
              onChange={(e) => setIsbn(e.target.value)}
              placeholder="검색 시 자동 입력"
            />
          </div>
          <div className="flex-1">
            <label className="block text-xs font-medium text-stone-600">상태</label>
            <select
              className="mt-1 w-full rounded border border-stone-300 px-2 py-1 text-sm"
              value={status}
              onChange={(e) => setStatus(e.target.value as BookStatus)}
            >
              <option value="읽고싶음">읽고 싶음</option>
              <option value="읽는중">읽는 중</option>
              <option value="완독">완독</option>
            </select>
          </div>
        </div>
        <div>
          <label className="block text-xs font-medium text-stone-600">태그 (쉼표로 구분)</label>
          <input
            className="mt-1 w-full rounded border border-stone-300 px-2 py-1 text-sm"
            value={tagsInput}
            onChange={(e) => setTagsInput(e.target.value)}
            placeholder="인문, 소설"
          />
        </div>
        <div>
          <div className="flex items-center justify-between gap-1">
            <label className="block text-xs font-medium text-stone-600">
              서평 기반 질문 3가지
              {promptsSource === "ai" && <span className="ml-1 text-[10px] text-emerald-600">· AI</span>}
              {promptsSource === "local" && <span className="ml-1 text-[10px] text-stone-400">· 기본</span>}
            </label>
            <div className="flex items-center gap-1">
              {promptHistory.length > 1 && (
                <div className="flex items-center gap-0.5 text-[11px] text-stone-500">
                  <button
                    type="button"
                    onClick={() => setHidx((i) => Math.max(0, i - 1))}
                    disabled={hidx <= 0}
                    className="rounded px-1 hover:bg-stone-100 disabled:opacity-30"
                    title="이전 제안"
                  >
                    ◀
                  </button>
                  <span>
                    {hidx + 1}/{promptHistory.length}
                  </span>
                  <button
                    type="button"
                    onClick={() => setHidx((i) => Math.min(promptHistory.length - 1, i + 1))}
                    disabled={hidx >= promptHistory.length - 1}
                    className="rounded px-1 hover:bg-stone-100 disabled:opacity-30"
                    title="다음 제안"
                  >
                    ▶
                  </button>
                </div>
              )}
              <button
                type="button"
                onClick={() => suggestPrompts()}
                disabled={!title.trim() || promptsLoading}
                className="rounded px-1.5 py-0.5 text-[11px] text-emerald-700 hover:bg-emerald-50 disabled:opacity-40"
              >
                {promptsLoading
                  ? "생성중…"
                  : promptHistory.some((h) => h.source === "ai")
                    ? "AI 다시 제안 ↻"
                    : "AI 질문 받기 ✨"}
              </button>
            </div>
          </div>
          {promptsError && (
            <p className="mt-1 text-[11px] text-amber-600">⚠️ {promptsError}</p>
          )}
          {promptsLoading ? (
            <p className="mt-1 text-[11px] text-emerald-600">AI가 이 책의 서평을 바탕으로 질문을 만들고 있어요…</p>
          ) : prompts ? (
            <div className="mt-1 space-y-1.5 rounded border border-emerald-100 bg-emerald-50/60 p-2 text-xs text-stone-700">
              {prompts.questions.map((q, i) => (
                <p key={i}>
                  <span className="mr-1 font-medium text-emerald-800">Q{i + 1}.</span>
                  {q}
                </p>
              ))}
              {prompts.coreTheme && (
                <p className="border-t border-emerald-100 pt-1.5">
                  <span className="mr-1 font-medium text-amber-700">핵심 주제.</span>
                  {prompts.coreTheme}
                </p>
              )}
            </div>
          ) : (
            <p className="mt-1 text-[11px] text-stone-400">
              책을 검색해 선택하거나 제목 입력 후 '제안 받기'를 누르면 이 책의 서평을 토대로 질문 3가지를 제안해드려요.
            </p>
          )}
        </div>
        {dupMsg && (
          <div role="alert" className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-[13px] font-semibold text-red-700">
            {dupMsg}
          </div>
        )}
        <div className="flex justify-end gap-2 pt-2">
          <button onClick={onClose} className="rounded px-3 py-1 text-sm text-stone-500 hover:bg-stone-100">
            취소
          </button>
          <button
            onClick={handleSubmit}
            className="rounded bg-emerald-800 px-3 py-1 text-sm text-white hover:bg-emerald-900"
          >
            추가
          </button>
        </div>
      </div>
    </div>
  );
}
