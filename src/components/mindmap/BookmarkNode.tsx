import { Handle, NodeResizeControl, Position, type Node, type NodeProps } from "@xyflow/react";
import type { MindMapNodeData } from "../../types";
import { IMPORTANT_BORDER, nodeLevelStyle, nodeMaxWidth } from "../../theme";
import { useMindMapActions } from "./MindMapContext";

type BookmarkFlowNode = Node<MindMapNodeData, "bookmark">;

const handleClass =
  "!h-4 !w-4 !border-2 !border-white !bg-emerald-700 !shadow hover:!bg-emerald-500";

/**
 * 마인드맵 노드 — 보여주기만 한다.
 * 추가 · 글쓰기 · 꾸미기 · 삭제는 노드를 선택하면 뜨는 하단 막대에서 한다(작은 버튼 잘못 누름 방지).
 */
export default function BookmarkNode({ id, data, selected }: NodeProps<BookmarkFlowNode>) {
  const level = data.level ?? "medium";
  const style = nodeLevelStyle[level];
  const { toggleCollapse, foldInfo, startEdit, editingId, editingText, nodeShapeClass, setNodeSize, saveUndo } =
    useMindMapActions();

  /**
   * 손을 떼면 크기를 글에 맞게 다듬는다. (처음 크기는 언제나 글에 딱 맞음)
   * 폭: 글이 한 줄로 다 들어가고도 남으면 → 자동 / 가장 긴 낱말도 안 들어가면 → 그 낱말 폭 / 그 사이면 그대로
   * 높이: 글이 다 안 보일 만큼 낮으면 → 글에 맞춤(자동) / 더 높게 키웠으면 → 그 높이 그대로(자유롭게)
   */
  function settleSize(width: number, height: number) {
    const box = document.querySelector<HTMLElement>(`.react-flow__node[data-id="${CSS.escape(id)}"] .mm-node`);
    const p = box?.querySelector<HTMLElement>("p");
    if (!box || !p) return setNodeSize(id, width, height);
    const chrome = box.offsetWidth - p.offsetWidth; // 안쪽 여백 + 테두리
    const saved = [p.style.width, p.style.overflowWrap, box.style.width, box.style.height, box.style.maxWidth];
    p.style.width = "max-content";
    const natural = p.offsetWidth;
    p.style.overflowWrap = "normal";
    p.style.width = "min-content";
    const longestWord = Math.min(p.offsetWidth, nodeMaxWidth[level]);
    p.style.width = saved[0];
    p.style.overflowWrap = saved[1];
    const content = width - chrome;
    const minContent = Math.max(longestWord, data.photoUrl ? 96 : 0);
    let w: number | undefined =
      content >= natural - 1 ? undefined : content < minContent ? minContent + chrome : width;
    // 정한 폭에서 글이 차지하는 높이
    box.style.maxWidth = "none";
    box.style.width = w === undefined ? "max-content" : `${w}px`;
    if (w === undefined) box.style.maxWidth = `${nodeMaxWidth[level]}px`;
    box.style.height = "auto";
    const needH = box.offsetHeight;
    const autoW = box.offsetWidth;
    [, , box.style.width, box.style.height, box.style.maxWidth] = saved;
    const h = height > needH + 6 ? height : undefined;
    if (h !== undefined && w === undefined) w = autoW; // 높이를 정했으면 폭도 고정
    setNodeSize(id, w, h);
  }

  const fold = foldInfo(id);
  const editing = editingId === id;
  const text = editing ? editingText : data.text;

  return (
    <div
      className={`mm-node relative text-stone-800 shadow-md transition-shadow ${
        data.manualSize ? "w-full" : ""
      } ${data.manualHeight ? "flex h-full flex-col justify-center" : ""
      } ${nodeShapeClass} ${
        selected ? "shadow-lg" : ""
      } ${editing ? "mm-node-editing" : ""}`}
      style={{
        backgroundColor: data.color,
        // 처음에는 글 크기에 딱 맞게 — 최대 폭을 넘으면 줄바꿈해서 아래로 늘어난다
        minWidth: 44,
        ...(data.manualSize ? null : { width: "max-content", maxWidth: nodeMaxWidth[level] }),
        padding: style.padding,
        // 테두리 굵기·색은 테마가 정한 값을 따른다 (src/themes.css 의 --mm-node-*). 중요 노드는 빨간 테두리
        borderWidth: data.important
          ? `max(3px, ${style.borderWidth}px)`
          : `max(${style.borderWidth}px, var(--mm-node-bw, 0px))`,
        borderStyle: "solid",
        borderColor: data.important
          ? IMPORTANT_BORDER
          : selected
            ? "var(--mm-node-selected, #292524)"
            : "var(--mm-node-border, transparent)",
        ...(data.important && selected ? { boxShadow: `0 0 0 3px ${IMPORTANT_BORDER}40` } : null),
      }}
      onDoubleClick={(e) => {
        e.stopPropagation();
        startEdit(id);
      }}
    >
      {/* 크기 조절 — 아래 양쪽 모서리 손잡이로 가로 · 세로 자유롭게. 놓으면 글에 맞게 보정 */}
      {selected && !editing &&
        (["bottom-left", "bottom-right"] as const).map((pos) => (
          <NodeResizeControl
            key={pos}
            position={pos}
            minWidth={44}
            minHeight={28}
            className="mm-width-grip"
            style={{ background: "transparent", border: 0, width: 28, height: 28 }}
            onResizeStart={() => saveUndo()}
            onResizeEnd={(_, p) => settleSize(p.width, p.height)}
          >
            <span
              className={`pointer-events-none absolute top-1/2 grid h-5 w-5 -translate-y-1/2 place-items-center rounded-full bg-emerald-600 text-white shadow ${
                pos === "bottom-left" ? "left-0" : "right-0"
              }`}
            >
              <svg width="11" height="11" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="3" strokeLinecap="round" aria-hidden="true">
                {pos === "bottom-left" ? <path d="M20 4L4 20M4 11v9h9" /> : <path d="M4 4l16 16M20 11v9h-9" />}
              </svg>
            </span>
          </NodeResizeControl>
        ))}
      <Handle type="target" position={Position.Left} className={handleClass} />

      {data.photoUrl && (
        <img src={data.photoUrl} alt="첨부 사진" className="mb-1 block max-h-40 w-full rounded-sm object-contain" />
      )}

      <p
        className={`whitespace-pre-wrap leading-snug ${text ? "" : "opacity-40"}`}
        style={{
          fontSize: style.fontSize,
          fontWeight: style.fontWeight,
          // 한글은 낱말 단위로 줄바꿈, 너무 긴 낱말만 쪼갠다
          wordBreak: "keep-all",
          overflowWrap: "anywhere",
        }}
      >
        {data.marker && <span className="mr-1">{data.marker}</span>}
        {text || "새 노드"}
      </p>

      <Handle type="source" position={Position.Right} className={handleClass} />

      {/* 가지 접기/펼치기 — 접히면 숨겨진 노드 수를 보여준다 */}
      {fold.children > 0 && (
        <button
          className={`nodrag absolute top-1/2 z-20 flex h-6 min-w-6 -translate-y-1/2 items-center justify-center rounded-full border px-1 text-[11px] font-bold leading-none shadow-sm ${
            data.collapsed
              ? "border-emerald-700 bg-emerald-700 text-white"
              : "border-stone-400 bg-white text-stone-500"
          }`}
          style={{ right: -36 }}
          onClick={(e) => {
            e.stopPropagation();
            toggleCollapse(id);
          }}
          onDoubleClick={(e) => e.stopPropagation()}
          onPointerDown={(e) => e.stopPropagation()}
          aria-label={data.collapsed ? "가지 펼치기" : "가지 접기"}
          title={data.collapsed ? "가지 펼치기" : "가지 접기"}
        >
          {data.collapsed ? fold.hidden : "−"}
        </button>
      )}
    </div>
  );
}
