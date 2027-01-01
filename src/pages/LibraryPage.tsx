import { useEffect, useMemo, useState } from "react";
import { useLocation, useNavigate } from "react-router-dom";
import { useLibraryStore } from "../store/useLibraryStore";
import type { Book, BookStatus } from "../types";
import AddBookModal from "../components/library/AddBookModal";
import LibraryToolbar from "../components/library/LibraryToolbar";
import ThreeTierShelf from "../components/library/ThreeTierShelf";
import JournalSummary from "../components/library/JournalSummary";
import ReadingCoverflow from "../components/library/ReadingCoverflow";
import TLink from "../components/common/TLink";

const SIX_MONTHS_MS = 6 * 30 * 24 * 60 * 60 * 1000;

function readDate(book: Book): Date {
  return new Date(book.finishDate ?? book.createdAt);
}

export default function LibraryPage() {
  const books = useLibraryStore((s) => s.books);
  const addBook = useLibraryStore((s) => s.addBook);
  const [search, setSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState<BookStatus | "전체">("전체");
  const [showAddModal, setShowAddModal] = useState(false);

  // 하단 탭 바의 '책 추가'로 들어오면 추가 창을 연다
  const location = useLocation();
  const addRequest = (location.state as { add?: number } | null)?.add;
  const navigate = useNavigate();
  useEffect(() => {
    if (!addRequest) return;
    setShowAddModal(true);
    // 요청은 한 번만 쓴다 — 남겨두면 새로고침·뒤로가기 때 추가 창이 다시 열린다
    navigate("/", { replace: true, state: null });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [addRequest]);

  const filteredBooks = useMemo(() => {
    return books.filter((book) => {
      const matchesStatus = statusFilter === "전체" || book.status === statusFilter;
      const query = search.trim().toLowerCase();
      const matchesSearch =
        !query ||
        book.title.toLowerCase().includes(query) ||
        book.author.toLowerCase().includes(query) ||
        book.tags.some((tag) => tag.toLowerCase().includes(query));
      return matchesStatus && matchesSearch;
    });
  }, [books, search, statusFilter]);

  const finishedBooks = useMemo(
    () => filteredBooks.filter((b) => b.status === "완독"),
    [filteredBooks]
  );
  const mindMaps = useLibraryStore((s) => s.mindMaps);
  const reviews = useLibraryStore((s) => s.reviews);

  const lastTouched = (b: Book): number => {
    const mm = mindMaps.find((m) => m.bookId === b.id)?.updatedAt;
    const rv = reviews.find((r) => r.bookId === b.id)?.updatedAt;
    const lastSession = b.sessions?.length ? b.sessions[b.sessions.length - 1].start : 0;
    return Math.max(
      new Date(lastSession).getTime() || 0,
      new Date(mm ?? 0).getTime() || 0,
      new Date(rv ?? 0).getTime() || 0,
      new Date(b.createdAt).getTime() || 0
    );
  };

  const inProgressBooks = useMemo(() => {
    return filteredBooks
      .filter((b) => b.status !== "완독")
      .sort((a, b) => lastTouched(b) - lastTouched(a));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [filteredBooks, mindMaps, reviews]);

  // 최근에 읽은 책부터 (inProgressBooks 정렬 그대로) — 맨 앞 책을 바로 골라 읽기 쉽게
  const readingBooks = inProgressBooks.filter((b) => b.status === "읽는중");
  // 읽고 싶은 책은 최근에 적은 것부터
  const wishBooks = filteredBooks
    .filter((b) => b.status === "읽고싶음")
    .sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());

  const now = Date.now();
  const recentFinished = finishedBooks.filter(
    (b) => now - readDate(b).getTime() <= SIX_MONTHS_MS
  );
  const olderFinished = finishedBooks.filter(
    (b) => now - readDate(b).getTime() > SIX_MONTHS_MS
  );

  return (
    <div className="paper-texture min-h-screen px-5 pb-28 pt-4">
      <header className="page-head">
        <div>
          <span className="page-eyebrow">
            {new Date().toLocaleDateString("ko-KR", { month: "long", day: "numeric", weekday: "long" })}
          </span>
          <h1 className="page-title">책갈피</h1>
        </div>
      </header>

      <LibraryToolbar
        search={search}
        onSearchChange={setSearch}
        statusFilter={statusFilter}
        onStatusFilterChange={setStatusFilter}
      />

      {/* 읽는 중 (카드 = 표지 + 상태) */}
      {readingBooks.length > 0 && (
        <div className="mb-6">
          <div className="flex items-baseline gap-2 px-1">
            <h2 className="section-title">읽는 중</h2>
            <span className="helper">{readingBooks.length}권</span>
          </div>
          <ReadingCoverflow books={readingBooks} />
        </div>
      )}

      {/* 읽고 싶은 책 — 전용 탭으로 */}
      {wishBooks.length > 0 && (statusFilter === "전체" || statusFilter === "읽고싶음") && (
        <TLink
          to="/wish"
          className="paper-card mb-6 flex items-center justify-between px-4 py-3.5 text-[15px] font-semibold text-stone-800"
        >
          <span>읽고 싶은 책 {wishBooks.length}권 · 도서관 대여 상태 보기</span>
          <span className="text-stone-400">›</span>
        </TLink>
      )}

      {filteredBooks.length === 0 && (
        <p className="helper mb-4 px-1">{books.length ? "조건에 맞는 책이 없어요." : "아직 담은 책이 없어요. 아래 ‘책 추가’로 첫 책을 담아 보세요."}</p>
      )}

      {/* 저널형 요약 — 오늘의 독서 · 이번 달 완독 · 마인드맵 기록 · 월별 완독 */}
      <div className="mb-6">
        <JournalSummary books={books} mindMaps={mindMaps} />
      </div>

      {/* 하단: 3단 목재 책장 */}
      <ThreeTierShelf
        recentBooks={recentFinished}
        oldBooks={olderFinished}
        allBooks={books}
      />

      {showAddModal && (
        <AddBookModal onClose={() => setShowAddModal(false)} onAdd={addBook} />
      )}
    </div>
  );
}
