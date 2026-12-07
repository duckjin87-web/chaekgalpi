// 북모리(Bookmory) 백업 파일(.bookmory = zip 안의 SQLite/sembast DB)을 읽어 책갈피 책 목록으로 변환
import type { Book, BookStatus, ReadingSession } from "../types";

export interface BookmoryQuote {
  text: string;
  page?: number;
  createdAt: string;
}

export interface BookmoryBook {
  key: string;
  status: BookStatus;
  book: Omit<Book, "id" | "createdAt">;
  createdAt: string;
  review?: { content: string; rating: number };
  quotes: BookmoryQuote[];
}

/* eslint-disable @typescript-eslint/no-explicit-any */
type Raw = Record<string, any>;

const iso = (ms: unknown): string | undefined =>
  typeof ms === "number" && ms > 0 ? new Date(ms).toISOString() : undefined;

function statusOf(list: unknown): BookStatus | null {
  const s = Array.isArray(list) ? (list as string[]) : [];
  if (s.includes("DONE")) return "완독";
  if (s.includes("READING")) return "읽는중";
  if (s.includes("NOT_STARTED")) return "읽고싶음";
  return null; // 중도 포기만 있는 책 등은 가져오지 않음
}

/** 노트 본문(Quill delta JSON)을 평문으로 */
function quillText(q: unknown): string {
  if (typeof q !== "string") return "";
  try {
    const ops = JSON.parse(q) as { insert?: unknown }[];
    return ops
      .map((o) => (typeof o.insert === "string" ? o.insert : ""))
      .join("")
      .trim();
  } catch {
    return q.trim();
  }
}

function sessionsOf(reads: Raw[]): ReadingSession[] {
  const out: ReadingSession[] = [];
  for (const r of reads) {
    const pages = new Map<number, number>();
    for (const p of r.page_log_list ?? []) if (typeof p.page === "number") pages.set(p.created_at, p.page);
    for (const t of r.read_timer_list ?? []) {
      const start = iso(t.read_started_at);
      if (!start) continue;
      out.push({ start, sec: t.elapsed_sec || undefined, page: pages.get(t.created_at) });
      pages.delete(t.created_at);
    }
    // 타이머 없이 페이지만 기록한 날
    for (const [at, page] of pages) {
      const start = iso(at);
      if (start) out.push({ start, page });
    }
  }
  return out.sort((a, b) => a.start.localeCompare(b.start));
}

function convert(key: string, b: Raw, notes: Raw[]): BookmoryBook | null {
  const status = statusOf(b.status_list);
  if (!status || !b.title) return null;
  const reads: Raw[] = Array.isArray(b.reads) ? b.reads : [];
  const done = [...reads].reverse().find((r) => r.status === "DONE");
  const isEbook = b.book_type === "eBook" || b.page_type === "PERCENT";
  const realTotal = Number(b.real_total_page) || 0;
  const total = Number(b.total_page) || 0;
  const pageCount = isEbook ? realTotal || undefined : realTotal || total || undefined;
  const tags = String(b.tags ?? "")
    .split(/\s+/)
    .map((t) => t.replace(/^#/, "").trim())
    .filter(Boolean);
  const star = Number(b.last_read_done_star ?? done?.star) || 0;
  const comment = String(done?.comment ?? "").trim();
  const sessions = sessionsOf(reads);

  return {
    key,
    status,
    createdAt: iso(b.created_at) ?? new Date().toISOString(),
    book: {
      title: String(b.title).trim(),
      author: (Array.isArray(b.authors) && b.authors.length ? b.authors.join(", ") : b.author) || "",
      coverUrl: b.image || undefined,
      publisher: b.publisher || undefined,
      isbn: b.isbn || undefined,
      publishedDate: b.publication_date || undefined,
      description: b.description || undefined,
      bookType: isEbook ? "전자책" : "종이책",
      pageCount,
      currentPage: typeof b.cur_page === "number" ? b.cur_page : undefined,
      status,
      rating: star || undefined,
      startDate: status === "읽고싶음" ? undefined : iso(b.first_read_start_date),
      finishDate: status === "완독" ? iso(b.last_read_done_date ?? b.last_finished_read_date) : undefined,
      tags,
      sessions: sessions.length ? sessions : undefined,
      importedFrom: `bookmory:${key}`,
    },
    review: comment || star ? { content: comment, rating: star } : undefined,
    quotes: notes
      .map((n) => ({ text: quillText(n.content_quill), page: n.page || undefined, createdAt: iso(n.created_at) ?? "" }))
      .filter((q) => q.text),
  };
}

/** .bookmory 파일 → 책 목록 */
export async function parseBookmory(file: File): Promise<{ books: BookmoryBook[]; goalMin?: number; yearlyGoals?: Record<string, number> }> {
  const { unzipSync } = await import("fflate");
  const files = unzipSync(new Uint8Array(await file.arrayBuffer()), {
    filter: (f) => f.name.endsWith(".db"),
  });
  const dbName = Object.keys(files).find((n) => /bookmory\.db$/.test(n)) ?? Object.keys(files)[0];
  if (!dbName) throw new Error("북모리 데이터베이스를 찾지 못했어요 (.bookmory 파일인지 확인)");

  const [{ default: initSqlJs }, { default: wasmUrl }] = await Promise.all([
    import("sql.js"),
    import("sql.js/dist/sql-wasm.wasm?url"),
  ]);
  const SQL = await initSqlJs({ locateFile: () => wasmUrl });
  const db = new SQL.Database(files[dbName]);
  try {
    const res = db.exec(
      "select store, key, value from entry where store in ('books','notes','goal','yearly_goal') and (deleted is null or deleted = 0)"
    );
    const rows = res[0]?.values ?? [];
    const books: [string, Raw][] = [];
    const notesBy = new Map<string, Raw[]>();
    let goal: Raw | null = null;
    const yearly: Record<string, number> = {};
    for (const [store, key, value] of rows) {
      let v: Raw;
      try {
        v = JSON.parse(String(value));
      } catch {
        continue;
      }
      if (store === "books") books.push([String(key), v]);
      else if (store === "yearly_goal") {
        if (Number(v.year) > 0 && Number(v.goal) > 0) yearly[String(v.year)] = Number(v.goal);
      } else if (store === "goal") {
        // 지금 적용 중인 하루 시간 목표 (end 0 = 진행 중)
        if (v.period === "daily" && v.condition === "time" && (!goal || (v.start ?? 0) > (goal.start ?? 0))) goal = v;
      }
      else if (v.bid) notesBy.set(v.bid, [...(notesBy.get(v.bid) ?? []), v]);
    }
    const g = goal as Raw | null;
    return {
      books: books.map(([k, b]) => convert(k, b, notesBy.get(k) ?? [])).filter((x): x is BookmoryBook => !!x),
      goalMin: g && Number(g.goal) > 0 ? Math.round(Number(g.goal) / 60) : undefined,
      yearlyGoals: Object.keys(yearly).length ? yearly : undefined,
    };
  } finally {
    db.close();
  }
}
