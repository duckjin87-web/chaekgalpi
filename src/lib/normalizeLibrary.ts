import type { Book, BookStatus, MindMap, MindMapEdge, MindMapNode, Quote, ReadingSession, Review } from "../types";

/**
 * 저장된 데이터(옛 버전 · 백업 파일 · 다른 앱에서 가져온 것)의 빈 칸을 메운다.
 * tags 같은 배열이 빠져 있으면 화면이 통째로 멈추므로, 읽어 들일 때 한 번에 바로잡는다.
 */
type Any = Record<string, unknown>;
const isObj = (v: unknown): v is Any => !!v && typeof v === "object" && !Array.isArray(v);
const list = (v: unknown): Any[] => (Array.isArray(v) ? v.filter(isObj) : []);
const str = (v: unknown, d = "") => (typeof v === "string" ? v : typeof v === "number" ? String(v) : d);
const validDate = (v: unknown): v is string => typeof v === "string" && !Number.isNaN(new Date(v).getTime());
const num = (v: unknown): number | undefined => {
  const n = typeof v === "string" && v.trim() ? Number(v) : v;
  return typeof n === "number" && Number.isFinite(n) ? n : undefined;
};
const STATUSES: BookStatus[] = ["읽고싶음", "읽는중", "완독"];

function sessions(v: unknown): ReadingSession[] | undefined {
  if (!Array.isArray(v)) return undefined;
  const used = new Set<string>();
  return list(v)
    .filter((s) => validDate(s.start))
    .map((s) => {
      // 시작 시각이 기록의 이름표라서 겹치면 1ms씩 민다 (하나를 지울 때 둘 다 지워지지 않게)
      let t = new Date(s.start as string).getTime();
      while (used.has(new Date(t).toISOString())) t += 1;
      const start = new Date(t).toISOString();
      used.add(start);
      return { start, sec: num(s.sec), page: num(s.page), memo: typeof s.memo === "string" ? s.memo : undefined };
    })
    .sort((a, b) => a.start.localeCompare(b.start));
}

function book(b: Any, now: string): Book {
  return {
    ...(b as unknown as Book),
    title: str(b.title, "제목 없음"),
    author: str(b.author),
    status: STATUSES.includes(b.status as BookStatus) ? (b.status as BookStatus) : "읽고싶음",
    tags: Array.isArray(b.tags) ? b.tags.filter((t): t is string => typeof t === "string") : [],
    createdAt: validDate(b.createdAt) ? b.createdAt : now,
    startDate: validDate(b.startDate) ? b.startDate : undefined,
    finishDate: validDate(b.finishDate) ? b.finishDate : undefined,
    pageCount: num(b.pageCount),
    currentPage: num(b.currentPage),
    sessions: sessions(b.sessions),
    toc: Array.isArray(b.toc) ? b.toc.map((t) => str(t)).filter(Boolean) : undefined,
    readingPrompts: isObj(b.readingPrompts) && Array.isArray(b.readingPrompts.questions) ? (b.readingPrompts as unknown as Book["readingPrompts"]) : undefined,
    promptAnswers: Array.isArray(b.promptAnswers) ? b.promptAnswers.map((a) => str(a)) : undefined,
    promptHistory: Array.isArray(b.promptHistory)
      ? (list(b.promptHistory).filter((h) => Array.isArray(h.questions)) as unknown as Book["promptHistory"])
      : undefined,
  };
}

function mindMap(m: Any, now: string): MindMap {
  const nodes: MindMapNode[] = list(m.nodes)
    .filter((n) => typeof n.id === "string")
    .map((n) => {
      const p = isObj(n.position) ? n.position : {};
      const d = isObj(n.data) ? n.data : {};
      return {
        ...(n as unknown as MindMapNode),
        position: { x: num(p.x) ?? 0, y: num(p.y) ?? 0 },
        data: {
          ...d,
          text: str(d.text),
          color: str(d.color, "#ffffff"),
          memo: str(d.memo),
          attachments: Array.isArray(d.attachments) ? d.attachments : [],
        } as MindMapNode["data"],
      };
    });
  const ids = new Set(nodes.map((n) => n.id));
  const edges = list(m.edges).filter((e) => ids.has(e.source as string) && ids.has(e.target as string)) as unknown as MindMapEdge[];
  return { ...(m as unknown as MindMap), title: str(m.title), nodes, edges, updatedAt: validDate(m.updatedAt) ? m.updatedAt : now };
}

function review(r: Any, now: string): Review {
  return {
    ...(r as unknown as Review),
    content: str(r.content),
    rating: num(r.rating) ?? 0,
    quotes: list(r.quotes).map((q) => ({
      ...(q as unknown as Quote),
      id: str(q.id) || crypto.randomUUID(),
      text: str(q.text),
      createdAt: validDate(q.createdAt) ? q.createdAt : now,
    })),
    updatedAt: validDate(r.updatedAt) ? r.updatedAt : now,
  };
}

/** 같은 이름표가 둘이면 처음 것만 */
function unique<T>(items: T[], key: (t: T) => string): T[] {
  const seen = new Set<string>();
  return items.filter((t) => {
    const k = key(t);
    return !seen.has(k) && !!seen.add(k);
  });
}

export function normalizeLibrary<T extends { books: Book[]; mindMaps: MindMap[]; reviews: Review[] }>(saved: unknown, current: T): T {
  if (!isObj(saved)) return current;
  const now = new Date().toISOString();
  const palette = (v: unknown) => (Array.isArray(v) && v.length ? v : undefined);
  const { bookmarkPalette, memoPalette, ...rest } = saved;
  return {
    ...current,
    ...rest,
    ...(palette(bookmarkPalette) ? { bookmarkPalette } : {}),
    ...(palette(memoPalette) ? { memoPalette } : {}),
    books: unique(list(saved.books).filter((b) => typeof b.id === "string").map((b) => book(b, now)), (b) => b.id),
    mindMaps: unique(list(saved.mindMaps).filter((m) => typeof m.bookId === "string").map((m) => mindMap(m, now)), (m) => m.bookId),
    reviews: unique(list(saved.reviews).filter((r) => typeof r.bookId === "string").map((r) => review(r, now)), (r) => r.bookId),
  };
}
