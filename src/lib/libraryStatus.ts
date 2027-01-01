import type { Book } from "../types";
import { cleanTitle } from "./wishEnrich";

export type LibState = "available" | "loaned" | "noloan" | "owned" | "none" | "unknown";

export interface LibStatus {
  state: LibState;
  holds?: number;
  due?: string;
  /** 소장 권수 · 그중 대출가능 권수 */
  copies?: number;
  availableCopies?: number;
  /** 대여가능 중 서고(온라인 신청 후 이용) 권수 */
  stackCopies?: number;
  /** 예약자 몫으로 묶여 있는 권수 (도서관 화면의 '예약중') */
  reservedCopies?: number;
  note?: string;
}

export interface BookLibStatus {
  at: number;
  /** 1순위: 국립세종도서관 (전자책만 조회한 적만 있으면 없음) */
  nl?: LibStatus;
  /** 2순위: 세종시립도서관 */
  city?: LibStatus;
  /** 전자책 — has: true/false, null 은 확인 불가 */
  ebook: { has: boolean | null; state?: LibState; where?: string; note?: string };
  /** 전자책만 따로 조회한 시각 */
  ebookAt?: number;
}

const KEY = "chaekgalpi-lib-status";
export function loadStatusCache(): Record<string, BookLibStatus> {
  try {
    const v = JSON.parse(localStorage.getItem(KEY) ?? "{}");
    return v && typeof v === "object" && !Array.isArray(v) ? v : {};
  } catch {
    return {};
  }
}

export function saveStatusCache(c: Record<string, BookLibStatus>) {
  try {
    localStorage.setItem(KEY, JSON.stringify(c));
  } catch {
    /* 저장 실패해도 이번에는 보여준다 */
  }
}

export async function fetchLibStatus(book: Book): Promise<BookLibStatus> {
  // 도서관 조회는 책 제목만으로
  const q = new URLSearchParams({ mode: "status", title: cleanTitle(book.title) });
  // 저자는 검색어가 아니라, 같은 제목의 다른 책을 걸러내는 데만 쓴다
  if (book.author) q.set("author", book.author);
  // 제목으로 못 찾을 때 ISBN 으로 다시 찾는다
  if (book.isbn) q.set("isbn", book.isbn);
  const res = await fetch(`/api/library?${q}`);
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  const data = await res.json();
  return { at: Date.now(), nl: data.nl, city: data.city, ebook: data.ebook };
}

/** 전자책 여부만 빠르게 — 나머지 칸은 이전 결과 유지 */
export async function fetchEbookOnly(book: Book, prev?: BookLibStatus): Promise<BookLibStatus> {
  const q = new URLSearchParams({ mode: "status", only: "ebook", title: cleanTitle(book.title) });
  const res = await fetch(`/api/library?${q}`);
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  const data = await res.json();
  return { ...(prev ?? {}), at: prev?.at ?? Date.now(), ebookAt: Date.now(), ebook: data.ebook } as BookLibStatus;
}

/** 도서관 검색 화면으로 가는 주소 — 검색어는 책 제목만 */
export function libraryLink(lib: "nl" | "city", title: string): string {
  return `/api/library?mode=go&lib=${lib}&q=${encodeURIComponent(cleanTitle(title))}`;
}

/** 표에 보여줄 글과 색 */
export function stateLabel(s: LibStatus | undefined): {
  text: string;
  sub?: string;
  tone: "ok" | "wait" | "own" | "none" | "muted";
} {
  if (!s) return { text: "확인 중", tone: "muted" };
  switch (s.state) {
    case "available":
      // 여러 권 중 한 권이라도 대출가능이면 대여가능
      return {
        text: "대여가능",
        sub: s.copies && s.copies > 1 ? `${s.copies}권 중 ${s.availableCopies ?? 1}권` : s.note,
        tone: "ok",
      };
    case "loaned":
      return {
        text: "불가 · 대출중",
        sub: [
          s.copies && s.copies > 1 ? `${s.copies}권 모두` : "",
          s.holds ? `예약 ${s.holds}명` : "예약 가능",
          s.due ? `반납 ${s.due.slice(5)}` : "",
        ]
          .filter(Boolean)
          .join(" · "),
        tone: "wait",
      };
    case "owned":
      // 소장은 확인했지만 대출 상태는 아직 못 읽음 — 열어서 확인
      return { text: "소장 중", sub: s.note ? `${s.note} · 대출 여부는 열어서 확인` : "대출 여부는 열어서 확인", tone: "own" };
    case "noloan":
      return { text: "불가 · 열람만", tone: "wait" };
    case "none":
      return { text: "불가 · 미소장", tone: "none" };
    default:
      return { text: "확인 불가", sub: s.note, tone: "muted" };
  }
}
