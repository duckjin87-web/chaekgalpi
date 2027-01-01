import { useEffect, useRef, useState } from "react";
import { Link, useNavigate, useParams, useSearchParams } from "react-router-dom";
import { snapshotBooks, useLibraryStore } from "../store/useLibraryStore";
import { notify, useUndoStore } from "../store/useUndoStore";
import MindMapEditor from "../components/mindmap/MindMapEditor";
import ReviewEditor from "../components/review/ReviewEditor";
import EditBookModal from "../components/library/EditBookModal";
import CompletionCelebration from "../components/common/CompletionCelebration";
import TouchScrollbar from "../components/common/TouchScrollbar";
import { useViewport } from "../lib/useViewport";
import { daysReading, percentToPage } from "../lib/progress";
import { lookupMissingMeta } from "../lib/bookSearch";
import { useThemeSettings } from "../lib/appTheme";
import { statusLabel } from "../lib/bookDup";
import TLink from "../components/common/TLink";
import ReadingLogCard from "../components/timer/ReadingLogCard";
import Collapse from "../components/common/Collapse";
import { useIndicator } from "../lib/useIndicator";
import type { BookStatus } from "../types";

type Tab = "mindmap" | "review";

const statusStyle: Record<BookStatus, string> = {
  읽고싶음: "bg-stone-100 text-stone-600",
  읽는중: "bg-emerald-100 text-emerald-700",
  완독: "bg-amber-100 text-amber-700",
};

/** 다른 책으로 넘어가면 화면 상태(입력 중인 쪽수 · 축하 · 탭)를 처음부터 새로 시작한다 */
export default function BookDetailPage() {
  const { bookId } = useParams<{ bookId: string }>();
  return <BookDetail key={bookId} />;
}

function BookDetail() {
  const { bookId } = useParams<{ bookId: string }>();
  const navigate = useNavigate();
  const book = useLibraryStore((s) => s.books.find((b) => b.id === bookId));
  const removeBook = useLibraryStore((s) => s.removeBook);
  const updateBook = useLibraryStore((s) => s.updateBook);
  const [searchParams] = useSearchParams();
  const [tab, setTab] = useState<Tab>(searchParams.get("tab") === "review" ? "review" : "mindmap");
  const [showEditModal, setShowEditModal] = useState(false);
  const [showInfo, setShowInfo] = useState(true);
  const [pageDraft, setPageDraft] = useState<string | null>(null);
  const [celebrating, setCelebrating] = useState(false);
  const [statusMenu, setStatusMenu] = useState(false);
  const [showMenu, setShowMenu] = useState(false);
  const [exporting, setExporting] = useState<string | null>(null);
  const celebrationFiredRef = useRef(false);
  const scrollRef = useRef<HTMLDivElement>(null);
  const { shortLandscape } = useViewport();
  const review = useLibraryStore((s) => s.getReview(bookId ?? ""));

  // 가로모드로 바뀌면 정보 카드를 접어 마인드맵/독후감 공간을 확보한다
  const prevLandscape = useRef(shortLandscape);
  useEffect(() => {
    if (shortLandscape !== prevLandscape.current) {
      prevLandscape.current = shortLandscape;
      if (shortLandscape) setShowInfo(false);
    }
  }, [shortLandscape]);

  // 출판사가 비어 있는 책은 한 번 조회해서 빠진 정보만 채운다 (이미 있는 값은 덮어쓰지 않음)
  useEffect(() => {
    if (!book || book.publisher || book.metaChecked) return;
    let cancelled = false;
    void lookupMissingMeta(book).then(({ ok, found }) => {
      if (cancelled || !ok) return; // 통신 실패면 다음에 다시 시도
      updateBook(book.id, {
        metaChecked: true,
        ...(found?.publisher ? { publisher: found.publisher } : {}),
        ...(!book.publishedDate && found?.publishedDate ? { publishedDate: found.publishedDate } : {}),
        ...(!book.pageCount && found?.pageCount ? { pageCount: found.pageCount } : {}),
        ...(!book.isbn && found?.isbn ? { isbn: found.isbn } : {}),
        ...(!book.toc?.length && found?.toc?.length ? { toc: found.toc } : {}),
      });
    });
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [book?.id, book?.publisher, book?.metaChecked]);

  // 100% 도달 시 자동으로 완독 처리 + 축하 (한 번만)
  useEffect(() => {
    if (!book) return;
    const totalNow = book.bookType === "전자책" ? 100 : book.pageCount ?? 0;
    const curNow = book.currentPage ?? 0;
    if (
      totalNow > 0 &&
      curNow >= totalNow &&
      book.status !== "완독" &&
      !celebrationFiredRef.current
    ) {
      celebrationFiredRef.current = true;
      updateBook(book.id, {
        status: "완독",
        finishDate: book.finishDate ?? new Date().toISOString(),
      });
      setCelebrating(true);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [book?.currentPage, book?.pageCount, book?.bookType, book?.status]);

  function completeReading() {
    if (!book) return;
    updateBook(book.id, {
      status: "완독",
      finishDate: book.finishDate ?? new Date().toISOString(),
      currentPage:
        book.bookType === "전자책" ? 100 : book.pageCount ?? book.currentPage,
    });
    celebrationFiredRef.current = true;
    setCelebrating(true);
  }

  /** 상태 바꾸기 — 읽고 싶음 · 읽는 중 · 완독 중에서 고른다 */
  function changeStatus(next: BookStatus) {
    if (!book) return;
    setStatusMenu(false);
    if (next === book.status) return;
    if (next === "완독") {
      completeReading();
      return;
    }
    celebrationFiredRef.current = false;
    updateBook(book.id, {
      status: next,
      // 빌려서 읽기 시작하면 시작일을 오늘로
      ...(next === "읽는중" && !book.startDate ? { startDate: new Date().toISOString() } : {}),
      ...(book.status === "완독" ? { finishDate: undefined } : {}),
      // 다시 읽기: 끝 쪽수를 그대로 두면 곧바로 다시 완독 처리되므로 처음부터
      ...((book.currentPage ?? 0) >= (book.bookType === "전자책" ? 100 : book.pageCount ?? Infinity) ? { currentPage: 0 } : {}),
    });
  }

  // 훅은 아래의 '책 없음' 반환보다 먼저 (삭제 직후에도 훅 순서가 같게)
  const tabInd = useIndicator<HTMLDivElement>(tab);
  const { theme } = useThemeSettings();

  if (!book || !bookId) {
    return (
      <div className="paper-texture flex min-h-screen flex-col items-center justify-center gap-4 p-6">
        <p className="section-title">책을 찾을 수 없어요</p>
        <Link to="/" className="btn btn-primary">
          서재로 돌아가기
        </Link>
      </div>
    );
  }

  const currentBook = book;

  // 13 삭제 되돌리기: 묻지 않고 바로 지우고, 서재에서 '되돌리기'를 잠깐 보여 준다
  function handleDelete() {
    const snaps = snapshotBooks([currentBook.id]);
    removeBook(currentBook.id);
    navigate("/");
    useUndoStore.getState().show(`‘${currentBook.title}’ 삭제됨`, () => useLibraryStore.getState().restoreBooks(snaps));
  }

  /** 마인드맵·독후감·생각거리·구절을 한 PDF 로 묶어 저장/공유 */
  async function handleExport(mode: "download" | "share") {
    if (!book) return;
    setExporting(mode === "share" ? "공유 준비 중…" : "PDF 만드는 중…");
    const originalTab = tab;
    try {
      const { buildBookPdf, captureMindMap, downloadBlob, sharePdf } = await import(
        "../lib/exportPdf"
      );

      // 마인드맵은 화면에 떠 있어야 캡처되므로 잠시 마인드맵 탭으로 전환
      let mindMapDataUrl: string | undefined;
      if (originalTab !== "mindmap") {
        setTab("mindmap");
        await new Promise((r) => setTimeout(r, 450));
      }
      mindMapDataUrl = await captureMindMap();
      if (originalTab !== "mindmap") setTab(originalTab);

      const blob = await buildBookPdf({
        book,
        review,
        prompts: book.readingPrompts?.questions ?? [],
        answers: book.promptAnswers ?? [],
        mindMapDataUrl,
      });

      const safe = book.title.replace(/[\\/:*?"<>|]/g, "_").slice(0, 60);
      const filename = `책갈피_${safe}.pdf`;

      if (mode === "share") {
        const shared = await sharePdf(blob, filename, book.title);
        if (!shared) {
          notify("파일 공유를 지원하지 않아 PDF로 저장했어요");
        }
      } else {
        downloadBlob(blob, filename);
      }
    } catch (err: any) {
      notify(`내보내기에 실패했어요: ${String(err?.message ?? err)}`);
      setTab(originalTab);
    } finally {
      setExporting(null);
    }
  }

  function commitCurrentPage() {
    if (pageDraft === null) return;
    const n = Number(pageDraft);
    updateBook(currentBook.id, {
      currentPage: pageDraft.trim() === "" || Number.isNaN(n) ? undefined : Math.min(total || Infinity, Math.max(0, Math.round(n))),
    });
    setPageDraft(null);
  }

  const days = daysReading(book);
  const isEbook = book.bookType === "전자책";
  const total = isEbook ? 100 : book.pageCount ?? 0;
  const current = book.currentPage ?? 0;
  const progress = total > 0 ? Math.min(100, Math.round((current / total) * 100)) : 0;
  const remainingLabel =
    progress >= 100 || total <= 0
      ? null
      : isEbook
        ? book.pageCount
          ? `약 ${book.pageCount - percentToPage(current, book.pageCount)}쪽 남았어요`
          : `${100 - progress}% 남았어요`
        : `${Math.max(0, total - current)}쪽 남았어요`;
  // 읽기 → 생각거리 → 독후감 진행 단계
  const steps = [
    { label: "읽기", done: progress >= 100 || book.status === "완독" },
    { label: "생각", done: (book.promptAnswers ?? []).some((a) => a?.trim()) },
    { label: "독후감", done: Boolean(review?.content?.trim()) },
  ];
  const currentStep = steps.findIndex((s) => !s.done);
  // 전자책: 입력 중인 % 값도 바로 페이지로 환산해 보여준다
  const draftNum = pageDraft !== null && pageDraft.trim() !== "" ? Number(pageDraft) : current;
  const ebookPage =
    isEbook && book.pageCount && !Number.isNaN(draftNum)
      ? percentToPage(draftNum, book.pageCount)
      : null;

  return (
    <div ref={scrollRef} className="paper-texture h-[100dvh] overflow-y-auto">
      <div className="paper-texture sticky top-0 z-30 flex h-12 items-center justify-between px-3">
        <TLink to="/" back className="btn btn-sm btn-text text-stone-600">
          ‹ 서재
        </TLink>
        <div className="flex items-center">
          <button onClick={() => setShowInfo((v) => !v)} aria-expanded={showInfo} className="btn btn-sm btn-text text-stone-500">
            {showInfo ? "정보 접기" : "정보 펼치기"}
          </button>
          <div className="relative">
            <button onClick={() => setShowMenu((v) => !v)} aria-haspopup="menu" aria-expanded={showMenu} className="btn-icon text-xl" aria-label="메뉴">
              ⋮
            </button>
            {showMenu && (
              <>
                <div className="fixed inset-0 z-40" onClick={() => setShowMenu(false)} />
                <div role="menu" className="menu absolute right-0 z-50 mt-1 w-44">
                  {(
                    [
                      ["정보 수정", () => setShowEditModal(true)],
                      ["PDF 저장", () => void handleExport("download")],
                      ["공유하기", () => void handleExport("share")],
                      ["책 삭제", handleDelete],
                    ] as const
                  ).map(([label, run]) => (
                    <button
                      key={label}
                      role="menuitem"
                      disabled={!!exporting}
                      onClick={() => {
                        setShowMenu(false);
                        run();
                      }}
                      className={label === "책 삭제" ? "text-red-600" : ""}
                    >
                      {label}
                    </button>
                  ))}
                </div>
              </>
            )}
          </div>
        </div>
      </div>

      {showInfo && (
        <div className="space-y-3 px-5">
            <div>
              <div className="paper-card relative flex gap-4 p-4">
                <div className="vt-cover-detail relative w-[110px] flex-shrink-0">
                  <span className="tape tape-tl" />
                  {book.coverUrl ? (
                    <img
                      src={book.coverUrl}
                      alt={book.title}
                      className="block w-full rounded-md object-contain shadow-md"
                    />
                  ) : (
                    <div className="flex aspect-[2/3] w-full items-center justify-center rounded-md bg-emerald-700 p-2 text-center text-[13px] font-bold leading-snug text-white shadow-md">
                      <span className="line-clamp-4">{book.title}</span>
                    </div>
                  )}
                </div>
                <div className="min-w-0 flex-1">
                  <h1 className="font-serif text-[22px] font-extrabold leading-tight tracking-tight text-ink">
                    {book.title}
                  </h1>
                  <p className="mt-1 text-sm text-stone-600">{book.author}</p>
                  {book.publisher && (
                    <p className="text-[13px] text-stone-500">{book.publisher}</p>
                  )}
                  <div className="relative mt-2 inline-block">
                    <button
                      onClick={() => setStatusMenu((v) => !v)}
                      aria-expanded={statusMenu}
                      aria-haspopup="menu"
                      className={`inline-flex h-8 items-center gap-1 rounded-full px-3 text-[13px] font-semibold ${statusStyle[book.status]}`}
                      title="눌러서 상태 바꾸기"
                    >
                      {statusLabel(book.status)}
                      <span aria-hidden="true" className="text-[12px] opacity-70">▾</span>
                    </button>
                    {statusMenu && (
                      <>
                        <div className="fixed inset-0 z-40" onClick={() => setStatusMenu(false)} />
                        <div
                          role="menu"
                          className="menu absolute left-0 top-full z-50 mt-1 w-40"
                        >
                          {(["읽고싶음", "읽는중", "완독"] as BookStatus[]).map((s) => (
                            <button
                              key={s}
                              role="menuitemradio"
                              aria-checked={book.status === s}
                              onClick={() => changeStatus(s)}
                              className={book.status === s ? "font-bold" : ""}
                            >
                              {s === "읽고싶음" ? "읽고 싶음" : s === "읽는중" ? "읽는 중" : "완독"}
                              {book.status === s && <span aria-hidden="true">✓</span>}
                            </button>
                          ))}
                        </div>
                      </>
                    )}
                  </div>
                </div>
              </div>
            </div>

            {/* 정보 칩 */}
            <div className="paper-card grid grid-cols-3 divide-x divide-stone-200 py-3 text-center">
              {[
                ["책 유형", book.bookType ?? "종이책"],
                ["전체 쪽수", book.pageCount ? `${book.pageCount}쪽` : isEbook ? "% 진도" : "—"],
                ["출판", book.publishedDate ?? "—"],
              ].map(([l, v]) => (
                <div key={l} className="min-w-0 px-2">
                  <p className="text-[12px] text-stone-500">{l}</p>
                  <p className="mt-0.5 truncate text-[14px] font-semibold text-stone-800">{v}</p>
                </div>
              ))}
            </div>

            {/* 독서 기록 — 진행률 · 쪽수 입력 · 시간 · 속도 · 남은 분량 · 히스토리를 한 카드에 */}
            <ReadingLogCard book={book} days={days}>
              {total > 0 && (
                <>
                <div className="mt-2 flex items-center gap-3">
                  <div className="progress-track h-2.5 w-full overflow-hidden rounded-full bg-stone-100">
                    <div
                      className="progress-fill h-full rounded-full bg-emerald-600 transition-all duration-500"
                      style={{ width: `${progress}%` }}
                    />
                  </div>
                  {/* 리퀴드 글래스: 원형 진행률 */}
                  {theme === "glass" && (
                    <div
                      className="grid h-11 w-11 flex-none place-items-center rounded-full"
                      style={{
                        background: `conic-gradient(rgb(var(--accent-600)) ${progress}%, rgb(var(--accent-600) / 0.15) 0)`,
                      }}
                    >
                      <span className="grid h-8 w-8 place-items-center rounded-full bg-white/95 text-[10px] font-bold text-stone-800">
                        {progress}%
                      </span>
                    </div>
                  )}
                </div>
                {/* 남은 분량 — 끝내지 않은 일이 눈에 보이면 이어 읽게 된다 */}
                {remainingLabel && (
                  <p className="mt-1.5 text-[12px] font-medium text-emerald-700">{remainingLabel}</p>
                )}
                {/* 네오 브루탈: 읽기 → 생각 → 독후감 단계 표시 */}
                {theme === "brutal" && (
                  <div className="mt-2 flex items-center gap-1.5 text-[10px] font-bold">
                    {steps.map((s, i) => (
                      <span key={s.label} className="flex flex-1 items-center gap-1.5 last:flex-none">
                        <span
                          className="grid h-5 w-5 flex-none place-items-center rounded-full border-2 border-black"
                          style={{
                            background: s.done ? "#111" : i === currentStep ? "rgb(var(--second-400))" : "#fff",
                            color: s.done ? "#fff" : "#111",
                          }}
                        >
                          {s.done ? "✓" : i + 1}
                        </span>
                        <span>{s.label}</span>
                        {i < steps.length - 1 && <span className="h-0.5 flex-1 bg-black" />}
                      </span>
                    ))}
                  </div>
                )}
                <div className="mt-2 flex items-center gap-2 text-sm">
                  {!isEbook && <span className="text-stone-400">p.</span>}
                  <input
                    type="number"
                    inputMode="numeric"
                    min={0}
                    max={total}
                    value={pageDraft ?? current}
                    onChange={(e) => setPageDraft(e.target.value)}
                    onBlur={commitCurrentPage}
                    onKeyDown={(e) => {
                      if (e.key === "Enter") (e.target as HTMLInputElement).blur();
                    }}
                    className="field w-20 py-1.5 text-center font-semibold"
                  />
                  <span className="text-stone-400">{isEbook ? "%" : `/ ${total}`}</span>
                  {ebookPage !== null && (
                    <span className="text-xs text-stone-500">
                      ≈ p. <b className="font-semibold text-stone-700">{ebookPage}</b> / {book.pageCount}
                    </span>
                  )}
                  <span className="ml-auto font-semibold text-emerald-700">{progress}%</span>
                </div>
                {isEbook && !book.pageCount && (
                  <p className="mt-1.5 text-[12px] text-stone-400">
                    <button
                      onClick={() => setShowEditModal(true)}
                      className="text-emerald-700 underline"
                    >
                      전체 페이지 수
                    </button>
                    를 입력하면 %를 페이지로 환산해 보여드려요.
                  </p>
                )}
                </>
              )}
            </ReadingLogCard>

            {/* 책 소개 — 기본은 접힘 */}
            {book.description && (
              <Collapse title="책 소개" className="paper-card p-4">
                <p className="whitespace-pre-line text-sm leading-relaxed text-stone-700">{book.description}</p>
              </Collapse>
            )}

            {/* 목차 */}
            {book.toc && book.toc.length > 0 && (
              <Collapse title={`목차 (${book.toc.length})`} className="paper-card p-4">
                <ul className="space-y-1 text-sm leading-relaxed text-stone-700">
                  {book.toc.map((line, i) => (
                    <li key={i}>{line}</li>
                  ))}
                </ul>
              </Collapse>
            )}

            {/* 태그 — 기본은 접힘 */}
            {book.tags.length > 0 && (
              <Collapse title={`태그 (${book.tags.length})`} className="paper-card p-4">
              <div className="flex flex-wrap gap-1.5">
                {book.tags.map((t) => (
                  <span
                    key={t}
                    className="rounded-full bg-stone-100 px-2.5 py-1 text-xs text-stone-600"
                  >
                    #{t}
                  </span>
                ))}
              </div>
              </Collapse>
            )}

          {book.readingPrompts && (
            <p className="helper text-center">
              서평 기반 생각거리는 '독후감' 탭에서 답을 적고, 새 질문으로 바꿀 수도 있어요
            </p>
          )}
        </div>
      )}

      {showEditModal && (
        <EditBookModal
          book={currentBook}
          onClose={() => setShowEditModal(false)}
          onSave={(patch) => updateBook(currentBook.id, patch)}
        />
      )}

      {/* 탭 (스크롤 시 상단 고정) — 02 밑줄이 고른 탭으로 미끄러진다 */}
      <div ref={tabInd.ref} className="paper-texture sticky top-12 z-20 mt-3 flex gap-4 border-b border-stone-200 px-5">
        {(
          [
            ["mindmap", "마인드맵"],
            ["review", "독후감"],
          ] as const
        ).map(([k, label]) => (
          <button
            key={k}
            data-tab={k}
            onClick={() => setTab(k)}
            className={`h-11 text-[16px] transition-colors ${tab === k ? "font-bold text-ink" : "font-medium text-stone-500"}`}
          >
            {label}
          </button>
        ))}
        {tabInd.style && (
          <span
            className="absolute bottom-[-1px] h-[2px] rounded-full bg-emerald-600 transition-[left,width] duration-300 ease-[cubic-bezier(.3,1.3,.4,1)]"
            style={{ left: tabInd.style.left, width: tabInd.style.width }}
          />
        )}
      </div>

      {/* 콘텐츠: 마인드맵은 화면을 꽉 채우고, 위쪽 sticky 헤더/탭으로 정보로 복귀 가능 */}
      <div className="px-5 pb-6 pt-3">
        {tab === "mindmap" ? (
          <div
            className="w-full"
            style={{ height: shortLandscape ? "calc(100dvh - 96px)" : "calc(100dvh - 108px)" }}
          >
            <MindMapEditor key={bookId} bookId={bookId} />
          </div>
        ) : (
          <ReviewEditor bookId={bookId} />
        )}
      </div>

      <TouchScrollbar targetRef={scrollRef} />

      {exporting && (
        <div className="fixed inset-0 z-[9998] flex items-center justify-center bg-black/40">
          <div className="dialog px-6 py-5 text-center">
            <p className="text-sm font-medium text-stone-700">{exporting}</p>
            <p className="mt-1 text-xs text-stone-400">잠시만 기다려 주세요</p>
          </div>
        </div>
      )}

      {celebrating && (
        <CompletionCelebration
          title={currentBook.title}
          onDone={() => {
            setCelebrating(false);
            setTab("review");
            // 정보 카드를 접어 독후감이 바로 보이도록
            setShowInfo(false);
          }}
        />
      )}
    </div>
  );
}
