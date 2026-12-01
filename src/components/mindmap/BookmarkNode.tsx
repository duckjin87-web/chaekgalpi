import { Handle, NodeResizer, Position, type Node, type NodeProps } from "@xyflow/react";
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
  const { toggleCollapse, foldInfo, startEdit, editingId, editingText, nodeShapeClass, updateNodeData } =
    useMindMapActions();
  const fold = foldInfo(id);
  const editing = editingId === id;
  const text = editing ? editingText : data.text;

  return (
    <div
      className={`mm-node relative text-stone-800 shadow-md transition-shadow ${
        data.manualSize ? "h-full w-full" : ""
      } ${nodeShapeClass} ${
        selected ? "shadow-lg" : ""
      } ${editing ? "mm-node-editing" : ""}`}
      style={{
        backgroundColor: data.color,
        minWidth: style.minWidth,
        // 크기를 손으로 정하지 않았으면 글에 맞춰 커지고, 최대 폭을 넘으면 줄바꿈해서 아래로 늘어난다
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
      <NodeResizer
        isVisible={selected && !editing}
        minWidth={style.minWidth}
        minHeight={40}
        lineClassName="!border-emerald-500"
        handleClassName="!h-2.5 !w-2.5 !rounded-sm !border-white !bg-emerald-600"
        // 손으로 크기를 바꾸면 그때부터는 자동 크기 맞춤을 멈춘다
        onResizeStart={() => {
          if (!data.manualSize) updateNodeData(id, { manualSize: true });
        }}
      />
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
