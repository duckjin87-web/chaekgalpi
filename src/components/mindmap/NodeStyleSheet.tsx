import type { MindMapNodeData, NodeLevel } from "../../types";
import { IMPORTANT_BORDER, IMPORTANT_COLOR, nodeLevelOrder, nodeLevelStyle } from "../../theme";
import { useLibraryStore } from "../../store/useLibraryStore";

/** 글 앞에 붙이는 마커 (우선순위 · 상태 표시) */
const MARKERS = ["⭐", "❗", "❓", "💡", "✅", "📌", "1️⃣", "2️⃣", "3️⃣"];

interface NodeStyleSheetProps {
  data: MindMapNodeData;
  isMemo: boolean;
  onChange: (patch: Partial<MindMapNodeData>) => void;
  /** 손으로 조절한 크기를 풀고 글에 맞춰 자동으로 */
  onAutoSize: () => void;
  onClose: () => void;
}

/** 꾸미기 — 색 · 크기 · 마커 · 사진 삭제 (바텀시트) */
export default function NodeStyleSheet({ data, isMemo, onChange, onAutoSize, onClose }: NodeStyleSheetProps) {
  // 중요 노드는 바탕이 형광색이라, 고른 색은 중요를 풀었을 때 돌아갈 색(prevColor)이다
  const baseColor = data.important ? data.prevColor : data.color;
  const bookmarkPalette = useLibraryStore((s) => s.bookmarkPalette);
  const memoPalette = useLibraryStore((s) => s.memoPalette);
  const reshuffleBookmark = useLibraryStore((s) => s.reshuffleBookmarkPalette);
  const reshuffleMemo = useLibraryStore((s) => s.reshuffleMemoPalette);
  const palette = isMemo ? memoPalette : bookmarkPalette;

  return (
    <div className="sheet-backdrop nodrag nopan nowheel fixed inset-0 z-[56] flex items-end justify-center bg-black/25" onClick={onClose}>
      <div
        className="sheet w-full max-w-lg rounded-t-3xl bg-white px-5 pt-3 text-stone-800 shadow-2xl"
        style={{ paddingBottom: "calc(18px + env(safe-area-inset-bottom, 0px))" }}
        onClick={(e) => e.stopPropagation()}
      >
        <div className="mx-auto mb-3 h-1 w-10 rounded-full bg-stone-300" />
        <div className="mb-3 flex items-center justify-between">
          <h2 className="text-base font-bold">꾸미기</h2>
          <button onClick={onClose} className="h-9 rounded-full bg-stone-100 px-4 text-sm text-stone-600">
            닫기
          </button>
        </div>

        {/* 중요 — 밝은 바탕 + 빨간 테두리. 해제하면 원래 색으로 */}
        <button
          onClick={() =>
            onChange(
              data.important
                ? { important: false, color: data.prevColor ?? data.color, prevColor: undefined }
                : { important: true, prevColor: data.color, color: IMPORTANT_COLOR }
            )
          }
          aria-pressed={!!data.important}
          className="mb-4 flex h-12 w-full items-center gap-3 rounded-xl px-4 text-left text-sm font-semibold"
          style={
            data.important
              ? { background: IMPORTANT_COLOR, border: `3px solid ${IMPORTANT_BORDER}`, color: "#7f1d1d" }
              : { background: "#f5f5f4", border: "3px solid transparent", color: "#44403c" }
          }
        >
          <span
            className="flex h-6 w-6 flex-none items-center justify-center rounded-full text-xs font-black text-white"
            style={{ background: IMPORTANT_BORDER }}
            aria-hidden="true"
          >
            !
          </span>
          <span className="flex-1">중요</span>
          <span className="text-xs font-medium opacity-70">{data.important ? "켜짐 · 누르면 해제" : "꺼짐"}</span>
        </button>

        <p className="mb-2 text-xs font-semibold text-stone-500">
          색{data.important ? " (중요를 해제하면 이 색으로)" : ""}
        </p>
        <div className="flex items-center gap-2.5">
          {palette.map((color) => (
            <button
              key={color}
              onClick={() => onChange(data.important ? { prevColor: color } : { color })}
              aria-label={`색 ${color}`}
              aria-pressed={baseColor === color}
              className={`h-10 w-10 rounded-full ring-2 ring-offset-2 ${
                baseColor === color ? "ring-stone-800" : "ring-transparent"
              }`}
              style={{ backgroundColor: color }}
            />
          ))}
          <button
            onClick={isMemo ? reshuffleMemo : reshuffleBookmark}
            className="flex h-10 w-10 items-center justify-center rounded-full bg-stone-100 text-lg text-stone-600"
            aria-label="다른 색 5가지 보기"
            title="다른 색 5가지 보기"
          >
            ↻
          </button>
        </div>

        {isMemo ? (
          <div className="mt-4 grid grid-cols-2 gap-4">
            <label className="flex flex-col gap-1.5 text-xs font-semibold text-stone-500">
              글자 크기 · {data.fontSize ?? 14}
              <input
                type="range"
                min={10}
                max={32}
                value={data.fontSize ?? 14}
                onChange={(e) => onChange({ fontSize: Number(e.target.value) })}
              />
            </label>
            <label className="flex flex-col gap-1.5 text-xs font-semibold text-stone-500">
              투명도 · {Math.round((data.opacity ?? 1) * 100)}%
              <input
                type="range"
                min={0.2}
                max={1}
                step={0.05}
                value={data.opacity ?? 1}
                onChange={(e) => onChange({ opacity: Number(e.target.value) })}
              />
            </label>
          </div>
        ) : (
          <>
            <p className="mb-2 mt-4 text-xs font-semibold text-stone-500">크기 (단계)</p>
            <div className="grid grid-cols-4 gap-2">
              {nodeLevelOrder.map((level: NodeLevel) => {
                const on = (data.level ?? "medium") === level;
                return (
                  <button
                    key={level}
                    onClick={() => onChange({ level })}
                    aria-pressed={on}
                    className={`h-11 rounded-xl text-sm ${
                      on ? "bg-emerald-700 font-semibold text-white" : "bg-stone-100 text-stone-600"
                    }`}
                  >
                    {nodeLevelStyle[level].label}
                  </button>
                );
              })}
            </div>

            <p className="mb-2 mt-4 text-xs font-semibold text-stone-500">마커</p>
            <div className="grid grid-cols-9 gap-1">
              {MARKERS.map((m) => (
                <button
                  key={m}
                  onClick={() => onChange({ marker: data.marker === m ? undefined : m })}
                  aria-pressed={data.marker === m}
                  aria-label={data.marker === m ? `마커 ${m} 지우기` : `마커 ${m} 붙이기`}
                  className={`flex h-10 items-center justify-center rounded-lg text-lg ${
                    data.marker === m ? "bg-emerald-100 ring-1 ring-emerald-600" : "active:bg-stone-100"
                  }`}
                >
                  {m}
                </button>
              ))}
            </div>
          </>
        )}

        {!isMemo && data.manualSize && (
          <button
            onClick={onAutoSize}
            className="mt-4 h-11 w-full rounded-xl bg-stone-100 text-sm font-semibold text-stone-700"
          >
            크기 자동 맞춤 (글에 맞게)
          </button>
        )}

        {data.photoUrl && (
          <button
            onClick={() => onChange({ photoUrl: undefined })}
            className="mt-4 h-11 w-full rounded-xl bg-red-50 text-sm font-semibold text-red-600"
          >
            사진 삭제
          </button>
        )}
      </div>
    </div>
  );
}
