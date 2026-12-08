import TLink from "../common/TLink";
import type { Book } from "../../types";
import { randomBookmarkColor } from "../../theme";
import { startReading, useTimerStore } from "../../store/useTimerStore";

interface BookCardProps {
  book: Book;
}

const statusLabel: Record<Book["status"], string> = {
  읽고싶음: "읽고 싶음",
  읽는중: "읽는 중",
  완독: "완독",
};

const statusStyle: Record<Book["status"], string> = {
  읽고싶음: "bg-amber-100 text-amber-900",
  읽는중: "bg-emerald-100 text-emerald-900",
  완독: "bg-stone-200 text-stone-700",
};

function scrapRotation(id: string): number {
  let h = 0;
  for (let i = 0; i < id.length; i++) h = (h * 31 + id.charCodeAt(i)) | 0;
  return ((Math.abs(h) % 45) / 10) * (h % 2 === 0 ? 1 : -1);
}

export default function BookCard({ book }: BookCardProps) {
  const accent = book.coverUrl ? undefined : randomBookmarkColor();
  const rotation = scrapRotation(book.id);
  const reading = useTimerStore((s) => s.active?.bookId === book.id);

  return (
    <div className="relative px-2 pt-4">
      <TLink
        to={`/book/${book.id}`}
        className="paper-card group relative flex w-32 shrink-0 flex-col gap-1.5 rounded-sm p-2 pb-2 transition-transform hover:-translate-y-1"
        style={{ transform: `rotate(${rotation}deg)` }}
      >
        <span className="tape tape-tc" />
        <div
          data-cover
          className="flex h-44 w-full items-center justify-center overflow-hidden text-center text-sm text-white shadow-inner"
          style={{ backgroundColor: book.coverUrl ? undefined : accent }}
        >
          {book.coverUrl ? (
            <img src={book.coverUrl} alt={book.title} className="h-full w-full object-cover" />
          ) : (
            <span className="px-2 font-serif">{book.title}</span>
          )}
        </div>
        {/* 제목 — 한 줄, 넘치면 말줄임 */}
        <p
          className="w-full truncate px-0.5 text-center font-serif text-[10.5px] font-bold leading-tight text-stone-800"
          title={book.title}
        >
          {book.title}
        </p>
        <span
          className={`self-center rounded-sm px-2 py-0.5 text-[10px] font-medium tracking-[0.15em] ${statusStyle[book.status]}`}
        >
          {statusLabel[book.status]}
        </span>
      </TLink>
      {/* 읽는 중인 책은 카드에서 바로 타이머 시작 */}
      {book.status === "읽는중" && (
        <button
          onClick={() => startReading(book.id)}
          aria-label={`${book.title} 읽기 시작`}
          className="absolute bottom-12 left-1/2 flex -translate-x-1/2 items-center gap-1 whitespace-nowrap rounded-full bg-emerald-600 px-3 py-1.5 text-[12px] font-bold text-white shadow-lg active:opacity-80"
        >
          {reading ? "⏱ 이어서" : "▶ 읽기"}
        </button>
      )}
    </div>
  );
}
