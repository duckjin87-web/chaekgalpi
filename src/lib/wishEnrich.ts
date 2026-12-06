import type { Book, BookCandidate } from "../types";
import { searchBooksByTitle, type BookSearchResult } from "./bookSearch";

/** 제목 비교용 — 띄어쓰기 · 문장부호 · 대소문자 무시 */
export function normTitle(t: string): string {
  return t.replace(/[\s\p{P}\p{S}]/gu, "").toLowerCase();
}

/** 검색 결과로 비어 있는 칸만 채운다 (이미 있는 값은 그대로) */
export function fillFrom(book: Book, r: BookSearchResult | BookCandidate): Partial<Book> {
  const full = r as BookSearchResult;
  return {
    ...(!book.coverUrl && r.coverUrl ? { coverUrl: r.coverUrl } : {}),
    ...(!book.author && r.author ? { author: r.author } : {}),
    ...(!book.isbn && r.isbn ? { isbn: r.isbn } : {}),
    ...(!book.publisher && r.publisher ? { publisher: r.publisher } : {}),
    ...(!book.publishedDate && r.publishedDate ? { publishedDate: r.publishedDate } : {}),
    ...(!book.pageCount && r.pageCount ? { pageCount: r.pageCount } : {}),
    ...(!book.description && full.description ? { description: full.description } : {}),
    ...(!book.toc?.length && full.toc?.length ? { toc: full.toc } : {}),
  };
}

function slim(r: BookSearchResult): BookCandidate {
  return {
    title: r.title,
    author: r.author,
    coverUrl: r.coverUrl,
    isbn: r.isbn,
    publisher: r.publisher,
    publishedDate: r.publishedDate,
    pageCount: r.pageCount,
  };
}

/**
 * 제목만 저장한 책의 정보를 채운다.
 * - 제목이 정확히 같은 결과가 있으면 그 책으로 채운다
 * - 애매하면 후보를 남겨 두고 '이 책이 맞나요?'로 고르게 한다
 * - 통신 실패면 enrichPending 으로 표시해 다음에 다시 시도한다
 */
export async function enrichWishBook(book: Book, update: (id: string, patch: Partial<Book>) => void) {
  let results: BookSearchResult[];
  try {
    results = await searchBooksByTitle(book.title);
  } catch {
    update(book.id, { enrichPending: true });
    return;
  }
  const want = normTitle(book.title);
  const exact = results.find((r) => normTitle(r.title) === want);
  if (exact) {
    update(book.id, { ...fillFrom(book, exact), enrichPending: false, matchCandidates: undefined, metaChecked: true });
  } else if (results.length) {
    update(book.id, { enrichPending: false, matchCandidates: results.slice(0, 5).map(slim) });
  } else {
    update(book.id, { enrichPending: false, matchCandidates: undefined });
  }
}

/** 도서관 검색 화면으로 가는 주소 (서버가 그 도서관 검색 양식에 제목을 넣어 보낸다) */
export function libraryLink(lib: "nl" | "city", title: string): string {
  return `/api/library?mode=go&lib=${lib}&q=${encodeURIComponent(title)}`;
}
