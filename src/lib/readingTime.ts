// 독서 시간 · 습관 계산 도우미
import type { Book, ReadingSession } from "../types";

export const DEFAULT_GOAL_MIN = 30;
const DAY = 24 * 60 * 60 * 1000;

/** 로컬 날짜 키 YYYY-MM-DD */
export function dayKey(d: Date | string | number): string {
  const x = new Date(d);
  return `${x.getFullYear()}-${String(x.getMonth() + 1).padStart(2, "0")}-${String(x.getDate()).padStart(2, "0")}`;
}

export function addDays(d: Date, n: number): Date {
  return new Date(d.getFullYear(), d.getMonth(), d.getDate() + n);
}

/** 3725초 → "1시간 2분", 45초 → "1분 미만" */
export function fmtDuration(sec: number): string {
  const m = Math.floor(sec / 60);
  if (m < 1) return sec > 0 ? "1분 미만" : "0분";
  const h = Math.floor(m / 60);
  return h ? `${h}시간${m % 60 ? ` ${m % 60}분` : ""}` : `${m}분`;
}

/** 타이머 표시 mm:ss / h:mm:ss */
export function fmtClock(ms: number): string {
  const t = Math.max(0, Math.floor(ms / 1000));
  const h = Math.floor(t / 3600);
  const m = Math.floor((t % 3600) / 60);
  const s = t % 60;
  const p = (n: number) => String(n).padStart(2, "0");
  return h ? `${h}:${p(m)}:${p(s)}` : `${p(m)}:${p(s)}`;
}

export interface DayInfo {
  sec: number;
  /** 페이지만 기록한 날도 '읽은 날'로 친다 */
  logged: boolean;
  books: Set<string>;
}

/** 모든 책의 기록을 날짜별로 합산 */
export function dailyTotals(books: Book[]): Map<string, DayInfo> {
  const map = new Map<string, DayInfo>();
  for (const b of books) {
    for (const s of b.sessions ?? []) {
      const k = dayKey(s.start);
      const cur = map.get(k) ?? { sec: 0, logged: false, books: new Set<string>() };
      cur.sec += s.sec ?? 0;
      cur.logged = true;
      cur.books.add(b.id);
      map.set(k, cur);
    }
  }
  return map;
}

/** 오늘(또는 어제)까지 이어진 연속 독서 일수 */
export function currentStreak(days: Map<string, DayInfo>, today = new Date()): number {
  let d = new Date(today.getFullYear(), today.getMonth(), today.getDate());
  if (!days.get(dayKey(d))?.logged) d = addDays(d, -1); // 오늘 아직 안 읽었어도 어제까지 이어졌으면 유지
  let n = 0;
  while (days.get(dayKey(d))?.logged) {
    n += 1;
    d = addDays(d, -1);
  }
  return n;
}

export function longestStreak(days: Map<string, DayInfo>): number {
  const keys = [...days.entries()].filter(([, v]) => v.logged).map(([k]) => k).sort();
  let best = 0;
  let run = 0;
  let prev: number | null = null;
  for (const k of keys) {
    const [y, m, d] = k.split("-").map(Number);
    const t = new Date(y, m - 1, d).getTime();
    run = prev !== null && Math.round((t - prev) / DAY) === 1 ? run + 1 : 1;
    best = Math.max(best, run);
    prev = t;
  }
  return best;
}

export interface BookTimeStats {
  totalSec: number;
  count: number;
  /** 시간당 페이지(전자책은 %) */
  perHour: number | null;
  /** 남은 분량을 읽는 데 걸릴 예상 초 */
  etaSec: number | null;
}

export function bookTimeStats(book: Book): BookTimeStats {
  const ss: ReadingSession[] = [...(book.sessions ?? [])].sort((a, b) => a.start.localeCompare(b.start));
  let totalSec = 0;
  let pages = 0;
  let timedSec = 0;
  let prevPage = 0;
  for (const s of ss) {
    totalSec += s.sec ?? 0;
    if (s.page != null) {
      const delta = s.page - prevPage;
      if (s.sec && s.sec >= 60 && delta > 0) {
        pages += delta;
        timedSec += s.sec;
      }
      prevPage = Math.max(prevPage, s.page);
    }
  }
  const perHour = timedSec >= 300 && pages > 0 ? pages / (timedSec / 3600) : null;
  const total = book.bookType === "전자책" ? 100 : book.pageCount ?? 0;
  const left = total - (book.currentPage ?? 0);
  const etaSec = perHour && left > 0 && book.status !== "완독" ? (left / perHour) * 3600 : null;
  return { totalSec, count: ss.filter((s) => s.sec).length, perHour, etaSec };
}

export interface SessionStat {
  bookId: string;
  start: Date;
  sec: number;
  /** 이번 기록에서 읽은 쪽수 (전자책은 전체 쪽수를 알 때만 환산) */
  pages: number;
}

/** 모든 기록을 '읽은 시간 · 읽은 쪽수' 단위로 펼친다 */
export function sessionStats(books: Book[]): SessionStat[] {
  const out: SessionStat[] = [];
  for (const b of books) {
    const isEbook = b.bookType === "전자책";
    const factor = isEbook ? (b.pageCount ? b.pageCount / 100 : 0) : 1;
    let prev = 0;
    for (const s of [...(b.sessions ?? [])].sort((x, y) => x.start.localeCompare(y.start))) {
      let pages = 0;
      if (s.page != null) {
        pages = Math.max(0, Math.round((s.page - prev) * factor));
        prev = Math.max(prev, s.page);
      }
      out.push({ bookId: b.id, start: new Date(s.start), sec: s.sec ?? 0, pages });
    }
  }
  return out;
}

export function sumStats(list: SessionStat[]): { sec: number; pages: number } {
  return list.reduce((a, s) => ({ sec: a.sec + s.sec, pages: a.pages + s.pages }), { sec: 0, pages: 0 });
}

/** 분당 쪽수 → "분당 1.2쪽" (1 미만이면 "1쪽에 약 1분 40초") */
export function fmtSpeed(pagesPerMin: number, unit = "쪽"): string {
  if (!(pagesPerMin > 0)) return "–";
  if (pagesPerMin >= 1) return `분당 ${pagesPerMin >= 10 ? Math.round(pagesPerMin) : pagesPerMin.toFixed(1)}${unit}`;
  const secPer = Math.round(60 / pagesPerMin);
  const m = Math.floor(secPer / 60);
  const s = secPer % 60;
  return `1${unit}에 약 ${m ? `${m}분` : ""}${s ? ` ${s}초` : ""}`.replace("약  ", "약 ").trim();
}

/** 남은 분량 · 예상 시간 · 속도 (책 카드 · 기록 카드 공용) */
export function remainingInfo(book: Book): {
  total: number;
  current: number;
  left: number;
  unit: string;
  pagesPerMin: number | null;
  etaSec: number | null;
} {
  const isEbook = book.bookType === "전자책";
  const total = isEbook ? 100 : book.pageCount ?? 0;
  const current = Math.min(total || Infinity, book.currentPage ?? 0);
  const left = total > 0 ? Math.max(0, total - current) : 0;
  const st = bookTimeStats(book);
  return {
    total,
    current,
    left,
    unit: isEbook ? "%" : "쪽",
    pagesPerMin: st.perHour ? st.perHour / 60 : null,
    etaSec: st.etaSec,
  };
}

/**
 * 하루 목표를 채운 날이 오늘까지 며칠 이어졌는지 (하루라도 못 채우면 1일부터 다시).
 * todayExtraSec: 아직 저장 안 된 지금 타이머 시간
 */
export function goalStreak(
  days: Map<string, DayInfo>,
  goalSec: number,
  todayExtraSec = 0,
  today = new Date()
): { streak: number; last7: boolean[]; restarted: boolean } {
  const ok = (d: Date, extra = 0) => (days.get(dayKey(d))?.sec ?? 0) + extra >= goalSec;
  const t0 = new Date(today.getFullYear(), today.getMonth(), today.getDate());
  let streak = 0;
  for (let d = t0; ok(d, d === t0 ? todayExtraSec : 0); d = addDays(d, -1)) streak += 1;
  // 최근 7일 (오래된 날 → 오늘)
  const last7 = Array.from({ length: 7 }, (_, i) => {
    const d = addDays(t0, i - 6);
    return ok(d, i === 6 ? todayExtraSec : 0);
  });
  // 예전에 목표를 채운 적이 있는데 어제 끊겨서 오늘 다시 1일째
  const todayKey = dayKey(t0);
  const restarted =
    streak === 1 && [...days.entries()].some(([k, v]) => k !== todayKey && v.sec >= goalSec) && !ok(addDays(t0, -1));
  return { streak, last7, restarted };
}
