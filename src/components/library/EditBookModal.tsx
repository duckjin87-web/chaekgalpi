import { useState } from "react";
import type { Book, BookStatus } from "../../types";
import { normalizeSpineInput } from "../../lib/bookSpine";
import { percentToPage } from "../../lib/progress";
import Sheet from "../common/Sheet";

interface EditBookModalProps {
  book: Book;
  onClose: () => void;
  onSave: (patch: Partial<Book>) => void;
}

export default function EditBookModal({ book, onClose, onSave }: EditBookModalProps) {
  const [author, setAuthor] = useState(book.author);
  const [bookType, setBookType] = useState<"종이책" | "전자책">(
    book.bookType === "전자책" ? "전자책" : "종이책"
  );
  const [pageCount, setPageCount] = useState(book.pageCount ? String(book.pageCount) : "");
  const [currentPage, setCurrentPage] = useState(book.currentPage ? String(book.currentPage) : "");
  const [publisher, setPublisher] = useState(book.publisher ?? "");
  const [publishedDate, setPublishedDate] = useState(book.publishedDate ?? "");
  const [status, setStatus] = useState<BookStatus>(book.status);
  const [spineInput, setSpineInput] = useState(book.spineUrl ?? "");

  const isEbook = bookType === "전자책";
  const spinePreview = normalizeSpineInput(spineInput);
  const spineInvalid = spineInput.trim().length > 0 && !spinePreview;

  function handleSubmit() {
    const total = isEbook ? 100 : Number(pageCount) || 0;
    const now = new Date().toISOString();
    let cur = currentPage ? Number(currentPage) : undefined;
    if (cur !== undefined && total) cur = Math.min(total, cur);
    if (status !== book.status) {
      // 완독이면 끝까지, 다시 읽기면 처음부터 (그대로 두면 곧바로 다시 완독 처리된다)
      if (status === "완독") cur = total || cur;
      else if (total && (cur ?? 0) >= total) cur = 0;
    }
    onSave({
      author: author.trim(),
      bookType,
      // 전자책도 종이책 기준 전체 페이지를 저장해 두고 % → 페이지 환산에 쓴다
      pageCount: pageCount ? Number(pageCount) : undefined,
      currentPage: cur,
      publisher: publisher.trim() || undefined,
      publishedDate: publishedDate.trim() || undefined,
      status,
      ...(status !== book.status
        ? {
            finishDate: status === "완독" ? book.finishDate ?? now : undefined,
            ...(status === "읽는중" && !book.startDate ? { startDate: now } : {}),
          }
        : {}),
      spineUrl: spineInput.trim() ? spinePreview : undefined,
    });
    onClose();
  }

  return (
    <Sheet
      title="책 정보 수정"
      sub={book.title}
      onClose={onClose}
      footer={
        <>
          <button onClick={onClose} className="btn btn-secondary flex-1">
            취소
          </button>
          <button onClick={handleSubmit} className="btn btn-primary flex-[2]">
            저장
          </button>
        </>
      }
    >
        <div>
          <label className="field-label">저자</label>
          <input
            className="field w-full"
            value={author}
            onChange={(e) => setAuthor(e.target.value)}
          />
        </div>
        <div>
          <label className="field-label">출판사</label>
          <input
            className="field w-full"
            value={publisher}
            onChange={(e) => setPublisher(e.target.value)}
          />
        </div>
        <div>
          <label className="field-label">책 유형</label>
          <select
            className="field w-full"
            value={bookType}
            onChange={(e) => setBookType(e.target.value as "종이책" | "전자책")}
          >
            <option value="종이책">종이책</option>
            <option value="전자책">전자책</option>
          </select>
        </div>
        <div className="flex gap-2">
          <div className="flex-1">
            <label className="field-label">
              {isEbook ? "전체 페이지 (종이책 기준)" : "전체 페이지"}
            </label>
            <input
              type="number"
              min={0}
              className="field w-full"
              value={pageCount}
              onChange={(e) => setPageCount(e.target.value)}
            />
          </div>
          <div className="flex-1">
            <label className="field-label">
              {isEbook ? "현재 진도 (%)" : "현재 페이지"}
            </label>
            <input
              type="number"
              min={0}
              max={isEbook ? 100 : undefined}
              className="field w-full"
              value={currentPage}
              onChange={(e) => setCurrentPage(e.target.value)}
            />
            {isEbook && Number(pageCount) > 0 && currentPage !== "" && (
              <p className="mt-0.5 text-[12px] text-stone-500">
                ≈ p. {percentToPage(Number(currentPage) || 0, Number(pageCount))} / {pageCount}
              </p>
            )}
          </div>
        </div>
        <div>
          <label className="field-label">출판일</label>
          <input
            className="field w-full"
            value={publishedDate}
            onChange={(e) => setPublishedDate(e.target.value)}
            placeholder="2020"
          />
        </div>
        <div>
          <label className="field-label">상태</label>
          <select
            className="field w-full"
            value={status}
            onChange={(e) => setStatus(e.target.value as BookStatus)}
          >
            <option value="읽고싶음">읽고 싶음</option>
            <option value="읽는중">읽는 중</option>
            <option value="완독">완독</option>
          </select>
        </div>
        {/* 책등 이미지 — YES24 상품번호/URL 을 붙여넣으면 책장에 실제 책등이 표시됨 */}
        <div>
          <label className="field-label">
            책등 이미지 <span className="font-normal text-stone-400">(YES24)</span>
          </label>
          <input
            className={`field w-full ${spineInvalid ? "border-red-400" : ""}`}
            value={spineInput}
            onChange={(e) => setSpineInput(e.target.value)}
            placeholder="176223281 또는 YES24 링크 붙여넣기"
          />
          {spineInvalid ? (
            <p className="mt-1 text-[12px] text-red-500">
              인식할 수 없어요. YES24 상품번호나 상품/이미지 링크를 넣어주세요.
            </p>
          ) : (
            <p className="mt-1 text-[12px] leading-relaxed text-stone-400">
              YES24에서 이 책을 열고 주소의 숫자(예: m.yes24.com/goods/detail/
              <b className="text-stone-500">176223281</b>)만 넣어도 돼요.
            </p>
          )}
          {spinePreview && (
            <div className="mt-2 flex items-center gap-2">
              <img
                src={spinePreview}
                alt="책등 미리보기"
                className="h-24 w-auto rounded-[2px] shadow"
                referrerPolicy="no-referrer"
              />
              <div className="min-w-0 flex-1">
                <p className="text-[12px] text-emerald-700">책등 이미지를 찾았어요</p>
                <button
                  onClick={() => setSpineInput("")}
                  className="mt-1 text-[12px] text-red-500 hover:underline"
                >
                  지우기
                </button>
              </div>
            </div>
          )}
        </div>

    </Sheet>
  );
}
