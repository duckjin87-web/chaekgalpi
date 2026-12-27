import type { Book } from "../types";
import { cleanTitle, normTitle } from "./wishEnrich";

type Lite = { title: string; author?: string; isbn?: string };

const normAuthor = (a?: string) =>
  (a ?? "")
    .split(/[,·;/]|\s(?:지음|저|옮김|역|외)\b/)[0]
    .replace(/[\s\p{P}\p{S}]/gu, "")
    .toLowerCase();

/** 부제 · 괄호 설명을 뗀 핵심 제목 ("노력의 배신 - 부제", "데미안 (양장)" → 노력의배신, 데미안) */
function coreKey(t: string): string {
  const c = cleanTitle(t)
    .replace(/\s*[([{<〈《【].*?[)\]}>〉》】]\s*/g, " ")
    .split(/\s+[-–—:]\s+|\s*:\s+/)[0];
  return normTitle(c) || normTitle(cleanTitle(t));
}

/** 같은 책인지 — ISBN 이 같거나, 제목이 같고 저자가 다르지 않으면 같은 책 */
export function sameBook(a: Lite, b: Lite): boolean {
  if (a.isbn && b.isbn && a.isbn.replace(/\D/g, "") === b.isbn.replace(/\D/g, "")) return true;
  if (normTitle(cleanTitle(a.title)) !== normTitle(cleanTitle(b.title)) && coreKey(a.title) !== coreKey(b.title)) return false;
  const x = normAuthor(a.author);
  const y = normAuthor(b.author);
  return !x || !y || x.includes(y) || y.includes(x);
}

export function findDuplicate(books: Book[], cand: Lite, excludeId?: string): Book | undefined {
  return books.find((b) => b.id !== excludeId && sameBook(b, cand));
}

export function statusLabel(s: Book["status"]): string {
  return s === "읽는중" ? "읽는 중" : s === "완독" ? "완독" : "읽고 싶은 책";
}

/** 이미 완독한 책과 같은 '읽고 싶은 책' — 목록에서 자동으로 뺀다 */
export function wishDoneTwins(books: Book[]): Book[] {
  const done = books.filter((b) => b.status === "완독");
  if (!done.length) return [];
  return books.filter((b) => b.status === "읽고싶음" && !(b.sessions?.length) && done.some((d) => sameBook(d, b)));
}
