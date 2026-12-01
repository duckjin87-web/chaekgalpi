export interface BookSearchResult {
  title: string;
  author: string;
  coverUrl?: string;
  pageCount?: number;
  description?: string;
  categories?: string[];
  isbn?: string;
  publisher?: string;
  publishedDate?: string;
  toc?: string[];
}

interface ProxyResponse {
  source?: string;
  results?: BookSearchResult[];
}

/** 제목으로 도서 검색 (알라딘 우선, 서버에서 Google Books 폴백) */
export async function searchBooksByTitle(title: string): Promise<BookSearchResult[]> {
  const query = title.trim();
  if (!query) return [];
  const res = await fetch(`/api/book-search?q=${encodeURIComponent(query)}&maxResults=5`);
  let data: ProxyResponse & { error?: string } = {};
  try {
    data = await res.json();
  } catch {
    /* 함수 시간 초과 등으로 JSON이 아닐 때 */
  }
  if (!res.ok) throw new Error(data.error ?? `도서 검색에 실패했어요. (HTTP ${res.status})`);
  return data.results ?? [];
}

/**
 * 저장된 책에 빠진 정보(출판사 · 출판일 · 페이지수 · 목차)를 찾아 온다.
 * ok=false 는 통신 실패 — 다음에 다시 시도해야 한다.
 */
export async function lookupMissingMeta(book: {
  isbn?: string;
  title: string;
}): Promise<{ ok: boolean; found: BookSearchResult | null }> {
  const norm = (t: string) => t.replace(/[\s\p{P}]/gu, "").toLowerCase();
  try {
    const isbn = book.isbn?.replace(/[^0-9Xx]/g, "");
    const url = isbn
      ? `/api/book-search?isbn=${encodeURIComponent(isbn)}`
      : `/api/book-search?q=${encodeURIComponent(book.title)}&maxResults=5`;
    const res = await fetch(url);
    if (!res.ok) return { ok: false, found: null };
    const data = (await res.json()) as ProxyResponse;
    const list = data.results ?? [];
    // 제목으로 찾을 때는 같은 책인지 확인 (비슷한 다른 책의 출판사가 들어가지 않게)
    const found = isbn ? list[0] ?? null : list.find((r) => norm(r.title) === norm(book.title)) ?? null;
    return { ok: true, found };
  } catch {
    return { ok: false, found: null };
  }
}

/** ISBN으로 단일 도서 상세 조회 (페이지수·목차 포함) */
export async function fetchBookByIsbn(isbn: string): Promise<BookSearchResult | null> {
  const clean = isbn.replace(/[^0-9Xx]/g, "");
  if (!clean) return null;
  const res = await fetch(`/api/book-search?isbn=${encodeURIComponent(clean)}`);
  if (!res.ok) return null;
  const data = (await res.json()) as ProxyResponse;
  return data.results?.[0] ?? null;
}
