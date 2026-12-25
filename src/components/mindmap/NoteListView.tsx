import { useMemo, useState } from "react";
import type { NoteGroup } from "../../lib/pageNotes";

/** 리스트 보기 — 같은 노드를 쪽 순서 목록으로. 검색 · 중요만 · 두 줄 접기 · 맵에서 찾기 */
export default function NoteListView({
  groups,
  onJump,
  topPad = 88,
}: {
  groups: NoteGroup[];
  onJump: (id: string) => void;
  topPad?: number;
}) {
  const [q, setQ] = useState("");
  const [onlyStar, setOnlyStar] = useState(false);
  const [open, setOpen] = useState<string | null>(null);

  const shown = useMemo(
    () =>
      groups
        .map((g) => ({ ...g, notes: g.notes.filter((n) => (!onlyStar || n.important) && (!q || n.text.includes(q))) }))
        .filter((g) => g.notes.length),
    [groups, q, onlyStar]
  );
  const total = groups.reduce((a, g) => a + g.notes.length, 0);

  const hi = (t: string) => {
    if (!q) return t;
    const parts = t.split(q);
    return parts.flatMap((p, i) => (i === 0 ? [p] : [<mark key={i} className="rounded bg-amber-200 text-inherit">{q}</mark>, p]));
  };

  return (
    <div className="nodrag nowheel absolute inset-0 z-30 overflow-y-auto overscroll-contain bg-[#f7f5f1] px-3 pb-24" style={{ paddingTop: topPad }}>
      <div className="mb-2 flex gap-2">
        <input
          value={q}
          onChange={(e) => setQ(e.target.value)}
          placeholder={`노드 ${total}개에서 검색`}
          className="min-w-0 flex-1 rounded-xl border border-stone-300 bg-white px-3 py-2 text-[15px]"
        />
        <button
          onClick={() => setOnlyStar((v) => !v)}
          aria-pressed={onlyStar}
          className={`flex-none rounded-xl border px-3 text-[13px] font-bold ${onlyStar ? "border-amber-400 bg-amber-300 text-stone-900" : "border-stone-300 bg-white text-stone-700"}`}
        >
          ★ 중요만
        </button>
      </div>
      {shown.length === 0 && <p className="py-10 text-center text-[13px] text-stone-400">{total ? "조건에 맞는 노드가 없어요" : "아직 노드가 없어요"}</p>}
      {shown.map((g) => (
        <section key={g.id ?? "etc"} className="mb-3">
          <div className="mb-1.5 mt-3 flex items-baseline justify-between px-1 text-[12px] font-extrabold text-stone-500">
            <span className="truncate">{g.label}</span>
            <span className="flex-none font-semibold">{g.notes.length}개</span>
          </div>
          {g.notes.map((n) => {
            const full = open === n.id;
            return (
              <div key={n.id} className="mb-1.5 rounded-xl border border-stone-200 bg-white">
                <button onClick={() => setOpen(full ? null : n.id)} className="flex w-full gap-2.5 px-3 py-2.5 text-left">
                  <span className={`mt-0.5 flex-none self-start rounded-md px-1.5 text-[11px] font-extrabold ${n.ownPage ? "bg-[#eef1f8] text-[#22335a]" : "bg-stone-100 text-stone-400"}`}>
                    {n.page != null ? (n.ownPage ? `P${n.page}` : `└`) : "·"}
                  </span>
                  <span className={`min-w-0 flex-1 whitespace-pre-wrap text-[13.5px] leading-relaxed text-stone-800 ${full ? "" : "line-clamp-2"}`}>
                    {n.important && <span className="text-amber-500">★ </span>}
                    {hi(n.body)}
                  </span>
                </button>
                {full && (
                  <div className="flex justify-end border-t border-stone-100 px-2 py-1">
                    <button onClick={() => onJump(n.id)} className="rounded-lg px-2.5 py-1.5 text-[12px] font-bold text-emerald-700 active:bg-stone-100">
                      마인드맵에서 보기 →
                    </button>
                  </div>
                )}
              </div>
            );
          })}
        </section>
      ))}
    </div>
  );
}
