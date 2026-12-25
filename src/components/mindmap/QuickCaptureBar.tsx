import { useState } from "react";
import { parseQuick } from "../../lib/pageNotes";

/**
 * 빠른 기록 줄 — "45 행동하면…"처럼 쪽수로 시작하면 쪽수와 내용을 나눠 노드로 만든다.
 * 숫자가 없으면 지난 쪽수를 이어 쓴다. 엔터 후에도 입력 줄이 열려 있어 바로 다음 문장을 쓴다.
 */
export default function QuickCaptureBar({
  lastPage,
  target,
  onAdd,
}: {
  lastPage: number | null;
  /** 이 쪽수가 들어갈 곳 이름 (미리보기용) */
  target: (page: number | null) => string | null;
  onAdd: (page: number | null, text: string, important: boolean) => void;
}) {
  const [v, setV] = useState("");
  const [star, setStar] = useState(false);
  const r = parseQuick(v, lastPage);
  const where = r ? target(r.page) : null;

  function submit(e: React.FormEvent) {
    e.preventDefault();
    if (!r) return;
    onAdd(r.page, r.text, star);
    setV("");
  }

  return (
    <div className="nodrag nowheel absolute inset-x-2 bottom-2 z-20 rounded-2xl border border-stone-200 bg-white/95 p-2 shadow-lg backdrop-blur">
      <div className="mb-1 flex min-h-[18px] flex-wrap items-center gap-1.5 px-1 text-[11.5px] text-stone-500">
        {r ? (
          <>
            {r.page != null && <span className="rounded-md bg-[#eef1f8] px-1.5 font-extrabold text-[#22335a]">P{r.page}</span>}
            {r.auto && <span>쪽수 이어서 ·</span>}
            <span className="min-w-0 truncate">{r.text}</span>
            {where && <span className="flex-none text-emerald-700">→ {where}</span>}
          </>
        ) : (
          <span>쪽수로 시작하면 자동 분리{lastPage != null ? ` · 숫자가 없으면 p.${lastPage} 이어서` : ""}</span>
        )}
      </div>
      <form onSubmit={submit} className="flex items-center gap-1.5">
        <button
          type="button"
          onClick={() => setStar((s) => !s)}
          aria-pressed={star}
          aria-label="중요 표시"
          className={`grid h-10 w-10 flex-none place-items-center rounded-xl text-[16px] ${star ? "bg-amber-300 text-stone-900" : "bg-stone-100 text-stone-400"}`}
        >
          ★
        </button>
        <input
          value={v}
          onChange={(e) => setV(e.target.value)}
          enterKeyHint="send"
          placeholder="45 행동하면 반드시 무언가가 변한다"
          className="min-w-0 flex-1 rounded-xl border border-stone-300 bg-[#f7f5f1] px-3 py-2 text-[16px]"
        />
        <button type="submit" disabled={!r} className="h-10 flex-none rounded-xl bg-[#22335a] px-3.5 text-[14px] font-bold text-white disabled:opacity-40">
          추가
        </button>
      </form>
    </div>
  );
}
