import { create } from "zustand";
import { persist } from "zustand/middleware";
import type { Book, MindMap, MindMapEdge, MindMapNode, ReadingSession, Review } from "../types";
import { seedBooks, seedMindMaps, seedReviews } from "../data/seed";
import { libraryStorage } from "../lib/persistStorage";
import {
  bookmarkColors,
  memoColors,
  shuffleBookmarkPalette,
  shuffleMemoPalette,
} from "../theme";

interface LibraryState {
  books: Book[];
  mindMaps: MindMap[];
  reviews: Review[];
  bookmarkPalette: string[];
  memoPalette: string[];
  /** 하루 독서 목표(분) — 없으면 기본값 */
  dailyGoalMin?: number;
  setDailyGoal: (min: number) => void;
  /** 연도별 완독 목표(권) */
  yearlyGoals?: Record<string, number>;
  setYearlyGoal: (year: number, books: number) => void;

  /** 타이머/기록 한 번 저장 — 페이지가 있으면 현재 페이지도 갱신 */
  logSession: (bookId: string, s: ReadingSession) => void;
  removeSession: (bookId: string, start: string) => void;

  addBook: (book: Omit<Book, "id" | "createdAt">) => Book;
  updateBook: (id: string, patch: Partial<Book>) => void;
  removeBook: (id: string) => void;
  /** 지운 책을 마인드맵 · 독후감과 함께 되살리기 (되돌리기용) */
  restoreBooks: (snaps: BookSnapshot[]) => void;

  getMindMap: (bookId: string) => MindMap | undefined;
  updateMindMap: (
    bookId: string,
    patch: { nodes?: MindMapNode[]; edges?: MindMapEdge[]; layoutPreset?: string }
  ) => void;

  getReview: (bookId: string) => Review | undefined;
  upsertReview: (bookId: string, patch: Partial<Omit<Review, "id" | "bookId">>) => void;

  /** 다른 앱 기록을 한 번에 추가 (책 + 마인드맵 + 독후감/인용) */
  importBooks: (items: ImportItem[]) => number;

  reshuffleBookmarkPalette: () => void;
  reshuffleMemoPalette: () => void;
}

export interface BookSnapshot {
  book: Book;
  mindMap?: MindMap;
  review?: Review;
  index: number;
}

/** 지우기 전에 떠 두는 사본 */
export function snapshotBooks(ids: string[]): BookSnapshot[] {
  const st = useLibraryStore.getState();
  return ids
    .map((id): BookSnapshot | null => {
      const index = st.books.findIndex((b) => b.id === id);
      if (index < 0) return null;
      return {
        book: st.books[index],
        mindMap: st.mindMaps.find((m) => m.bookId === id),
        review: st.reviews.find((r) => r.bookId === id),
        index,
      };
    })
    .filter((x): x is BookSnapshot => !!x);
}

export interface ImportItem {
  book: Omit<Book, "id" | "createdAt">;
  createdAt?: string;
  review?: { content: string; rating: number };
  quotes?: { text: string; page?: number; createdAt: string }[];
}

export const useLibraryStore = create<LibraryState>()(
  persist(
    (set, get) => ({
      books: seedBooks,
      mindMaps: seedMindMaps,
      reviews: seedReviews,
      bookmarkPalette: [...bookmarkColors],
      memoPalette: [...memoColors],

      addBook: (book: Omit<Book, "id" | "createdAt">) => {
        const newBook: Book = {
          ...book,
          id: crypto.randomUUID(),
          createdAt: new Date().toISOString(),
        };
        const titleNode: MindMapNode = {
          id: crypto.randomUUID(),
          type: "bookmark",
          position: { x: 0, y: 0 },
          data: {
            text: newBook.title,
            color: get().bookmarkPalette[0],
            memo: "",
            attachments: [],
            level: "title",
          },
        };
        const newMindMap: MindMap = {
          id: crypto.randomUUID(),
          bookId: newBook.id,
          title: `${newBook.title} 마인드맵`,
          nodes: [titleNode],
          edges: [],
          updatedAt: new Date().toISOString(),
        };
        set((state: LibraryState) => ({
          books: [...state.books, newBook],
          mindMaps: [...state.mindMaps, newMindMap],
        }));
        return newBook;
      },

      updateBook: (id: string, patch: Partial<Book>) =>
        set((state: LibraryState) => ({
          books: state.books.map((b: Book) => (b.id === id ? { ...b, ...patch } : b)),
        })),

      removeBook: (id: string) =>
        set((state: LibraryState) => ({
          books: state.books.filter((b: Book) => b.id !== id),
          mindMaps: state.mindMaps.filter((m: MindMap) => m.bookId !== id),
          reviews: state.reviews.filter((r: Review) => r.bookId !== id),
        })),

      restoreBooks: (snaps: BookSnapshot[]) =>
        set((state: LibraryState) => {
          const books = [...state.books];
          for (const sn of [...snaps].sort((a, b) => a.index - b.index)) {
            if (books.some((b) => b.id === sn.book.id)) continue;
            books.splice(Math.min(sn.index, books.length), 0, sn.book);
          }
          return {
            books,
            mindMaps: [...state.mindMaps, ...snaps.flatMap((sn) => (sn.mindMap && !state.mindMaps.some((m) => m.id === sn.mindMap!.id) ? [sn.mindMap] : []))],
            reviews: [...state.reviews, ...snaps.flatMap((sn) => (sn.review && !state.reviews.some((r) => r.id === sn.review!.id) ? [sn.review] : []))],
          };
        }),

      getMindMap: (bookId: string) =>
        get().mindMaps.find((m: MindMap) => m.bookId === bookId),

      updateMindMap: (
        bookId: string,
        patch: { nodes?: MindMapNode[]; edges?: MindMapEdge[]; layoutPreset?: string }
      ) =>
        set((state: LibraryState) => ({
          mindMaps: state.mindMaps.map((m: MindMap) =>
            m.bookId === bookId
              ? { ...m, ...patch, updatedAt: new Date().toISOString() }
              : m
          ),
        })),

      getReview: (bookId: string) =>
        get().reviews.find((r: Review) => r.bookId === bookId),

      upsertReview: (bookId: string, patch: Partial<Omit<Review, "id" | "bookId">>) =>
        set((state: LibraryState) => {
          const existing = state.reviews.find((r: Review) => r.bookId === bookId);
          if (existing) {
            return {
              reviews: state.reviews.map((r: Review) =>
                r.bookId === bookId
                  ? { ...r, ...patch, updatedAt: new Date().toISOString() }
                  : r
              ),
            };
          }
          const newReview: Review = {
            id: crypto.randomUUID(),
            bookId,
            content: "",
            rating: 0,
            quotes: [],
            updatedAt: new Date().toISOString(),
            ...patch,
          };
          return { reviews: [...state.reviews, newReview] };
        }),

      setDailyGoal: (min: number) => set({ dailyGoalMin: Math.max(5, Math.min(600, Math.round(min))) }),

      setYearlyGoal: (year: number, books: number) =>
        set((state: LibraryState) => ({
          yearlyGoals: { ...(state.yearlyGoals ?? {}), [String(year)]: Math.max(1, Math.min(999, Math.round(books))) },
        })),

      logSession: (bookId: string, sess: ReadingSession) =>
        set((state: LibraryState) => ({
          books: state.books.map((b: Book) => {
            if (b.id !== bookId) return b;
            const sessions = [...(b.sessions ?? []), sess].sort((x, y) => x.start.localeCompare(y.start));
            const patch: Partial<Book> = { sessions };
            if (sess.page != null && sess.page > (b.currentPage ?? 0)) patch.currentPage = sess.page;
            if (b.status === "읽고싶음") {
              patch.status = "읽는중";
              patch.startDate = b.startDate ?? sess.start;
            }
            return { ...b, ...patch };
          }),
        })),

      removeSession: (bookId: string, start: string) =>
        set((state: LibraryState) => ({
          books: state.books.map((b: Book) =>
            b.id === bookId ? { ...b, sessions: (b.sessions ?? []).filter((x) => x.start !== start) } : b
          ),
        })),

      importBooks: (items: ImportItem[]) => {
        const now = new Date().toISOString();
        const color = get().bookmarkPalette[0];
        const books: Book[] = [];
        const mindMaps: MindMap[] = [];
        const reviews: Review[] = [];
        for (const it of items) {
          const book: Book = { ...it.book, id: crypto.randomUUID(), createdAt: it.createdAt ?? now };
          books.push(book);
          mindMaps.push({
            id: crypto.randomUUID(),
            bookId: book.id,
            title: `${book.title} 마인드맵`,
            nodes: [
              {
                id: crypto.randomUUID(),
                type: "bookmark",
                position: { x: 0, y: 0 },
                data: { text: book.title, color, memo: "", attachments: [], level: "title" },
              },
            ],
            edges: [],
            updatedAt: now,
          });
          if (it.review || it.quotes?.length) {
            reviews.push({
              id: crypto.randomUUID(),
              bookId: book.id,
              content: it.review?.content ?? "",
              rating: it.review?.rating ?? 0,
              quotes: (it.quotes ?? []).map((q) => ({
                id: crypto.randomUUID(),
                bookId: book.id,
                text: q.text,
                page: q.page != null ? String(q.page) : undefined,
                color: "cream" as const,
                createdAt: q.createdAt || now,
              })),
              updatedAt: now,
            });
          }
        }
        set((state: LibraryState) => ({
          books: [...state.books, ...books],
          mindMaps: [...state.mindMaps, ...mindMaps],
          reviews: [...state.reviews, ...reviews],
        }));
        return books.length;
      },

      reshuffleBookmarkPalette: () => set({ bookmarkPalette: shuffleBookmarkPalette() }),
      reshuffleMemoPalette: () => set({ memoPalette: shuffleMemoPalette() }),
    }),
    {
      name: "chaekgalpi-library",
      // localStorage + IndexedDB 백업(쓰기 실패 감지 포함). 키 이름은 바꾸지 말 것.
      storage: libraryStorage,
    }
  )
);
