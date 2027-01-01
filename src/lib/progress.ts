/** 전자책 진도(%)를 종이책 전체 페이지 기준 페이지로 환산 */
export function percentToPage(percent: number, pageCount: number): number {
  const pct = Math.min(100, Math.max(0, percent));
  return Math.round((pct / 100) * pageCount);
}

/** 읽기 시작한 날을 1일째로 세어 오늘이 며칠째인지 (달력 날짜 기준) */
export function daysReading(book: { startDate?: string; createdAt: string }): number {
  const s = new Date(book.startDate ?? book.createdAt);
  if (Number.isNaN(s.getTime())) return 1;
  const t = new Date();
  const day = (d: Date) => new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime();
  return Math.max(1, Math.round((day(t) - day(s)) / 86400000) + 1);
}
