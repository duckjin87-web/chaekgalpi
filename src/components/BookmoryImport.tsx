import { useMemo, useRef, useState } from "react";
import { useLibraryStore } from "../store/useLibraryStore";
import { parseBookmory, type BookmoryBook } from "../lib/bookmoryImport";
import { normTitle } from "../lib/wishEnrich";
import { downloadJson, readRaw } from "../lib/backup";
import type { Book, BookStatus } from "../types";

const STATUSES: BookStatus[] = ["완독", "읽는중", "읽고싶음"];

function isDup(it: BookmoryBook, books: Book[]): boolean {
  const t = normTitle(it.book.title);
  return books.some(
    (b) =>
      b.importedFrom === it.book.importedFrom ||
      (!!it.book.isbn && b.isbn === it.book.isbn) ||
      normTitle(b.title) === t
  );
}

/** 북모리 백업(.bookmory)에서 책·완독일·별점·한줄평·메모를 가져온다 */
export default function BookmoryImport() {
  const books = useLibraryStore((s) => s.books);
  const importBooks = useLibraryStore((s) => s.importBooks);
  const hasGoal = useLibraryStore((s) => s.dailyGoalMin != null);
  const setDailyGoal = useLibraryStore((s) => s.setDailyGoal);
  const [goalMin, setGoalMin] = useState<number | undefined>();
  const existingYearly = useLibraryStore((s) => s.yearlyGoals);
  const setYearlyGoal = useLibraryStore((s) => s.setYearlyGoal);
  const fileRef = useRef<HTMLInputElement>(null);
  const [items, setItems] = useState<BookmoryBook[] | null>(null);
  const [pick, setPick] = useState<Record<BookStatus, boolean>>({ 완독: true, 읽는중: false, 읽고싶음: false });
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState<{ ok: boolean; text: string } | null>(null);

  const summary = useMemo(() => {
    if (!items) return null;
    const by = Object.fromEntries(STATUSES.map((s) => [s, { all: 0, fresh: 0 }])) as Record<
      BookStatus,
      { all: number; fresh: number }
    >;
    for (const it of items) {
      by[it.status].all += 1;
      if (!isDup(it, books)) by[it.status].fresh += 1;
    }
    return by;
  }, [items, books]);

  const selected = useMemo(
    () => (items ?? []).filter((it) => pick[it.status] && !isDup(it, books)),
    [items, pick, books]
  );

  async function onFile(f: File) {
    setBusy(true);
    setNote(null);
    try {
      const { books: list, goalMin: g, yearlyGoals: yg } = await parseBookmory(f);
      // 목표 설정은 책을 새로 가져오지 않아도 바로 반영 (아직 정하지 않은 것만)
      for (const [y, n] of Object.entries(yg ?? {})) if (!existingYearly?.[y]) setYearlyGoal(Number(y), n);
      if (!list.length) throw new Error("가져올 책이 없어요");
      setItems(list);
      setGoalMin(g);
    } catch (e) {
      setItems(null);
      setNote({ ok: false, text: `읽기 실패: ${e instanceof Error ? e.message : String(e)}` });
    } finally {
      setBusy(false);
    }
  }

  function run() {
    if (!selected.length) return;
    if (!window.confirm(`책 ${selected.length}권을 서재에 추가할까요?\n(추가 전에 지금 데이터를 백업 파일로 내려받아 둡니다)`)) return;
    const raw = readRaw();
    if (raw) downloadJson(raw, "chaekgalpi-before-bookmory.json");
    const n = importBooks(selected);
    const goalSet = !hasGoal && !!goalMin;
    if (goalSet) setDailyGoal(goalMin!);
    // 연간 완독 목표: 아직 정하지 않은 해만 북모리 값으로
    setNote({
      ok: true,
      text: `${n}권을 가져왔어요.${goalSet ? ` 하루 독서 목표도 북모리 설정대로 ${goalMin}분으로 맞췄어요.` : ""} 서재의 달력·독서 습관에서 확인해 보세요.`,
    });
    setItems(null);
  }

  return (
    <section className="mt-8 border-t border-stone-200 pt-5">
      <h2 className="mb-1 font-serif text-base font-bold text-ink">북모리에서 가져오기</h2>
      <p className="mb-2 text-[11px] text-stone-500">
        북모리 앱의 백업 파일(.bookmory)을 고르면 책 · 읽은 기간 · 별점 · 한줄평 · 메모(인용)를 가져옵니다. 이미 있는 책은 건너뜁니다.
      </p>
      {note && (
        <p
          className={`mb-2 rounded border px-3 py-2 text-xs ${
            note.ok ? "border-emerald-300 bg-emerald-50 text-emerald-800" : "border-red-300 bg-red-50 text-red-700"
          }`}
        >
          {note.text}
        </p>
      )}

      {items && summary ? (
        <div className="rounded-xl border border-stone-300 bg-white/60 p-3">
          <p className="mb-2 text-xs font-semibold text-ink">파일에서 책 {items.length}권을 찾았어요</p>
          <div className="flex flex-col gap-1.5">
            {STATUSES.map((s) => (
              <label key={s} className="flex items-center gap-2 text-sm text-stone-800">
                <input
                  type="checkbox"
                  checked={pick[s]}
                  disabled={!summary[s].fresh}
                  onChange={(e) => setPick((p) => ({ ...p, [s]: e.target.checked }))}
                />
                <span className="w-14 font-semibold">{s}</span>
                <span className="text-xs text-stone-500">
                  {summary[s].all}권{summary[s].all !== summary[s].fresh && ` (새 책 ${summary[s].fresh}권)`}
                </span>
              </label>
            ))}
          </div>
          <div className="mt-3 flex gap-2">
            <button
              onClick={run}
              disabled={!selected.length}
              className="rounded bg-emerald-600 px-3 py-1.5 text-xs font-semibold text-white disabled:opacity-40"
            >
              {selected.length}권 가져오기
            </button>
            <button onClick={() => setItems(null)} className="rounded border border-stone-400 px-3 py-1.5 text-xs text-ink">
              취소
            </button>
          </div>
        </div>
      ) : (
        <button
          onClick={() => fileRef.current?.click()}
          disabled={busy}
          className="rounded border border-stone-400 px-3 py-1.5 text-xs font-semibold text-ink disabled:opacity-50"
        >
          {busy ? "읽는 중…" : ".bookmory 파일 선택"}
        </button>
      )}
      <input
        ref={fileRef}
        type="file"
        accept=".bookmory,application/zip,application/octet-stream"
        className="hidden"
        onChange={(e) => {
          const f = e.target.files?.[0];
          if (f) void onFile(f);
          e.target.value = "";
        }}
      />
    </section>
  );
}
