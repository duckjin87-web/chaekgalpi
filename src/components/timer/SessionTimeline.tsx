import { useMemo, useState } from "react";
import type { Book, ReadingSession } from "../../types";
import { useLibraryStore } from "../../store/useLibraryStore";
import { useUndoStore } from "../../store/useUndoStore";
import { dayKey, fmtDuration } from "../../lib/readingTime";

const WD = ["일", "월", "화", "수", "목", "금", "토"];

function hm(d: Date) {
  const h = d.getHours();
  return `${h < 12 ? "오전" : "오후"} ${h % 12 || 12}:${String(d.getMinutes()).padStart(2, "0")}`;
}
function minLabel(sec?: number) {
  if (!sec) return "시간 기록 없음";
  if (sec < 60) return `${sec}초 동안`;
  return `${fmtDuration(sec)} 동안`;
}
const pad = (n: number) => String(n).padStart(2, "0");
function toDateInput(d: Date) {
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}
function toTimeInput(d: Date) {
  return `${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

type Row = ReadingSession & { delta?: number };

/**
 * 책 상세 '읽은 기록' — 읽은 날마다 몇 분 · 몇 쪽까지(+몇 쪽) 읽었는지 타임라인으로.
 * 날짜별 합계, 정렬, 직접 추가 · 수정 · 삭제(되돌리기)
 */
export default function SessionTimeline({ book }: { book: Book }) {
  const updateBook = useLibraryStore((s) => s.updateBook);
  const isEbook = book.bookType === "전자책";
  const unit = isEbook ? "%" : "쪽";
  const [asc, setAsc] = useState(false);
  const [menu, setMenu] = useState<string | null>(null);
  const [form, setForm] = useState<null | { orig?: string; date: string; time: string; min: string; page: string; memo: string }>(null);

  const sessions = useMemo(() => [...(book.sessions ?? [])].sort((a, b) => a.start.localeCompare(b.start)), [book.sessions]);

  // 오래된 순으로 훑으며 '지난 기록보다 몇 쪽 더'를 계산
  const rows: Row[] = useMemo(() => {
    let last = 0;
    return sessions.map((s) => {
      if (s.page == null) return { ...s };
      const delta = s.page - last;
      last = s.page;
      return { ...s, delta };
    });
  }, [sessions]);

  const first = rows[0] ? new Date(book.startDate && book.startDate < rows[0].start ? book.startDate : rows[0].start) : null;
  const firstDay = first ? new Date(first.getFullYear(), first.getMonth(), first.getDate()).getTime() : 0;

  const groups = useMemo(() => {
    const m = new Map<string, Row[]>();
    for (const r of rows) {
      const k = dayKey(r.start);
      if (!m.has(k)) m.set(k, []);
      m.get(k)!.push(r);
    }
    const list = [...m.entries()].map(([k, items]) => {
      const d = new Date(items[0].start);
      const day0 = new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime();
      return {
        key: k,
        date: d,
        nth: Math.round((day0 - firstDay) / 86400000) + 1,
        sec: items.reduce((a, x) => a + (x.sec ?? 0), 0),
        pages: items.reduce((a, x) => a + Math.max(0, x.delta ?? 0), 0),
        items: asc ? items : [...items].reverse(),
      };
    });
    return asc ? list : list.reverse();
  }, [rows, asc, firstDay]);

  const totalSec = rows.reduce((a, x) => a + (x.sec ?? 0), 0);

  function openAdd() {
    const now = new Date();
    const lastPage = [...rows].reverse().find((r) => r.page != null)?.page;
    setForm({ date: toDateInput(now), time: toTimeInput(new Date(now.getTime() - 30 * 60000)), min: "30", page: lastPage != null ? String(lastPage) : "", memo: "" });
  }
  function openEdit(s: ReadingSession) {
    const d = new Date(s.start);
    setForm({ orig: s.start, date: toDateInput(d), time: toTimeInput(d), min: s.sec ? String(Math.round(s.sec / 60)) : "", page: s.page != null ? String(s.page) : "", memo: s.memo ?? "" });
  }
  function saveForm() {
    if (!form) return;
    const start = new Date(`${form.date}T${form.time || "00:00"}`);
    if (isNaN(start.getTime())) return;
    const min = parseInt(form.min, 10);
    const page = parseInt(form.page, 10);
    const max = isEbook ? 100 : book.pageCount;
    let iso = start.toISOString();
    const others = (book.sessions ?? []).filter((x) => x.start !== form.orig);
    while (others.some((x) => x.start === iso)) iso = new Date(new Date(iso).getTime() + 1000).toISOString();
    const sess: ReadingSession = {
      start: iso,
      sec: min > 0 ? min * 60 : undefined,
      page: page >= 0 && !isNaN(page) ? (max ? Math.min(max, page) : page) : undefined,
      memo: form.memo.trim() || undefined,
    };
    const before = book.sessions ?? [];
    const next = [...others, sess].sort((a, b) => a.start.localeCompare(b.start));
    const maxPage = Math.max(book.currentPage ?? 0, ...next.map((x) => x.page ?? 0));
    updateBook(book.id, { sessions: next, currentPage: maxPage || book.currentPage });
    if (form.orig) useUndoStore.getState().show("기록 수정됨", () => useLibraryStore.getState().updateBook(book.id, { sessions: before }));
    setForm(null);
  }
  function remove(s: ReadingSession) {
    const before = book.sessions ?? [];
    updateBook(book.id, { sessions: before.filter((x) => x.start !== s.start) });
    useUndoStore.getState().show("독서 기록 삭제됨", () => useLibraryStore.getState().updateBook(book.id, { sessions: before }));
  }

  return (
    <div className="mt-2">
      {/* 한눈에 */}
      <div className="grid grid-cols-3 gap-2">
        {[
          ["기록이 있는 날", `${groups.length}일`],
          ["읽은 기록", `${rows.length}건`],
          ["전체 시간", totalSec ? fmtDuration(totalSec) : "–"],
        ].map(([l, v]) => (
          <div key={l} className="rounded-xl bg-stone-900/[0.04] px-2.5 py-2 text-center">
            <div className="text-[11px] text-stone-500">{l}</div>
            <div className="text-[15px] font-bold text-ink">{v}</div>
          </div>
        ))}
      </div>

      <div className="mt-2.5 flex items-center justify-between">
        <button onClick={() => setAsc((v) => !v)} className="rounded-full bg-stone-900/[0.05] px-3 py-1.5 text-[12px] font-semibold text-stone-600">
          날짜 순서 {asc ? "▲" : "▼"}
        </button>
        <button onClick={openAdd} className="rounded-full bg-stone-900/[0.05] px-3 py-1.5 text-[12px] font-semibold text-stone-700">
          읽은 기록 추가 ＋
        </button>
      </div>

      {form && (
        <div className="mt-2.5 rounded-xl border border-stone-200 bg-white p-3 text-[13px]">
          <div className="mb-2 font-semibold text-stone-700">{form.orig ? "기록 수정" : "읽은 기록 추가"}</div>
          <div className="grid grid-cols-2 gap-2">
            <label className="flex flex-col gap-1 text-[11px] text-stone-500">
              날짜
              <input type="date" value={form.date} onChange={(e) => setForm({ ...form, date: e.target.value })} className="rounded-lg border border-stone-200 px-2 py-1.5 text-[14px] text-stone-800" />
            </label>
            <label className="flex flex-col gap-1 text-[11px] text-stone-500">
              시작 시각
              <input type="time" value={form.time} onChange={(e) => setForm({ ...form, time: e.target.value })} className="rounded-lg border border-stone-200 px-2 py-1.5 text-[14px] text-stone-800" />
            </label>
            <label className="flex flex-col gap-1 text-[11px] text-stone-500">
              읽은 시간(분)
              <input inputMode="numeric" value={form.min} onChange={(e) => setForm({ ...form, min: e.target.value.replace(/\D/g, "") })} className="rounded-lg border border-stone-200 px-2 py-1.5 text-[14px] text-stone-800" />
            </label>
            <label className="flex flex-col gap-1 text-[11px] text-stone-500">
              {isEbook ? "어디까지(%)" : "몇 쪽까지"}
              <input inputMode="numeric" value={form.page} onChange={(e) => setForm({ ...form, page: e.target.value.replace(/\D/g, "") })} className="rounded-lg border border-stone-200 px-2 py-1.5 text-[14px] text-stone-800" />
            </label>
          </div>
          <input value={form.memo} onChange={(e) => setForm({ ...form, memo: e.target.value })} placeholder="한 줄 메모 (선택)" className="mt-2 w-full rounded-lg border border-stone-200 px-2 py-1.5 text-[14px]" />
          <div className="mt-2.5 flex gap-2">
            <button onClick={() => setForm(null)} className="flex-1 rounded-lg bg-stone-100 py-2 font-semibold text-stone-600">취소</button>
            <button onClick={saveForm} className="flex-[2] rounded-lg bg-emerald-600 py-2 font-bold text-white">저장</button>
          </div>
        </div>
      )}

      {groups.length === 0 && !form && <p className="py-4 text-center text-[12px] text-stone-400">아직 읽은 기록이 없어요.</p>}

      <div className="mt-1">
        {groups.map((g) => (
          <section key={g.key} className="pt-3">
            <div className="flex items-center gap-2">
              <span className="text-[15px] font-extrabold text-stone-800">{g.nth}일째</span>
              <span className="h-px flex-1 bg-stone-200" />
              <span className="text-[11px] text-stone-500">
                {g.date.getMonth() + 1}.{g.date.getDate()} ({WD[g.date.getDay()]})
              </span>
            </div>
            <div className="mt-0.5 text-[11px] font-semibold text-emerald-700">
              {[g.sec ? fmtDuration(g.sec) : "", g.pages ? `+${g.pages}${unit}` : ""].filter(Boolean).join(" · ") || " "}
            </div>
            <ol className="relative ml-2 mt-1.5 border-l-2 border-stone-200 pl-4">
              {g.items.map((s) => {
                const d = new Date(s.start);
                const end = s.sec ? new Date(d.getTime() + s.sec * 1000) : null;
                return (
                  <li key={s.start} className="relative pb-2.5 last:pb-0">
                    <span className="absolute -left-[23px] top-3 h-3 w-3 rounded-full border-2 border-white bg-[#22335a]" />
                    <div className="flex items-start gap-1">
                      <div className="min-w-0 flex-1 rounded-xl bg-stone-900/[0.04] px-3 py-2">
                        <div className="text-[11px] text-stone-500">
                          {hm(d)}
                          {end ? ` - ${hm(end)}` : ""}
                        </div>
                        <div className="flex flex-wrap items-baseline gap-x-2">
                          <span className="text-[14px] font-bold text-ink">{minLabel(s.sec)}</span>
                          {s.page != null && (
                            <span className="text-[13px] text-stone-700">
                              {isEbook ? `${s.page}%` : `p.${s.page}`}
                              {s.delta ? <span className={s.delta > 0 ? "ml-1 text-emerald-700" : "ml-1 text-stone-400"}>({s.delta > 0 ? "+" : ""}{s.delta}{unit})</span> : null}
                            </span>
                          )}
                        </div>
                        {s.memo && <div className="mt-0.5 whitespace-pre-wrap text-[12px] text-stone-600">{s.memo}</div>}
                      </div>
                      <div className="relative">
                        <button onClick={() => setMenu(menu === s.start ? null : s.start)} aria-label="기록 메뉴" className="px-1.5 py-2 text-[16px] leading-none text-stone-400">
                          ⋮
                        </button>
                        {menu === s.start && (
                          <div className="absolute right-0 top-8 z-10 w-24 overflow-hidden rounded-xl border border-stone-200 bg-white text-[13px] shadow-lg">
                            <button onClick={() => { setMenu(null); openEdit(s); }} className="block w-full px-3 py-2 text-left active:bg-stone-100">수정</button>
                            <button onClick={() => { setMenu(null); remove(s); }} className="block w-full px-3 py-2 text-left text-red-600 active:bg-stone-100">삭제</button>
                          </div>
                        )}
                      </div>
                    </div>
                  </li>
                );
              })}
            </ol>
          </section>
        ))}
      </div>
    </div>
  );
}
