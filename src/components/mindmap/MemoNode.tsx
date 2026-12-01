import { Handle, Position, NodeResizer, type Node, type NodeProps } from "@xyflow/react";
import type { MindMapNodeData } from "../../types";
import { useMindMapActions } from "./MindMapContext";
import { IMPORTANT_BORDER } from "../../theme";

type MemoFlowNode = Node<MindMapNodeData, "memo">;

const handleClass =
  "!h-4 !w-4 !border-2 !border-white !bg-amber-600 !shadow hover:!bg-amber-400";

/** 포스트잇 메모 — 보여주기만 한다. 편집은 하단 막대 · 글쓰기 창에서. */
export default function MemoNode({ id, data, selected }: NodeProps<MemoFlowNode>) {
  const fontSize = data.fontSize ?? 14;
  const opacity = data.opacity ?? 1;
  const { startEdit, editingId, editingText } = useMindMapActions();
  const editing = editingId === id;
  const text = editing ? editingText : data.text;

  return (
    <div className="relative h-full w-full">
      <NodeResizer
        isVisible={selected && !editing}
        minWidth={120}
        minHeight={80}
        lineClassName="!border-amber-500"
        handleClassName="!h-2.5 !w-2.5 !rounded-sm !border-white !bg-amber-500"
      />
      <Handle type="target" position={Position.Left} className={handleClass} />
      <Handle type="source" position={Position.Right} className={handleClass} />

      <div
        className={`mm-memo h-full w-full overflow-hidden rounded-sm p-3 text-stone-800 ${editing ? "mm-node-editing" : ""}`}
        style={{
          backgroundColor: data.color,
          opacity,
          boxShadow: "2px 3px 6px rgba(0,0,0,0.18)",
          outline: data.important ? `3px solid ${IMPORTANT_BORDER}` : selected ? "2px solid #57534e" : "none",
        }}
        onDoubleClick={(e) => {
          e.stopPropagation();
          startEdit(id);
        }}
      >
        <div className="flex h-full w-full flex-col gap-1">
          {data.photoUrl && (
            <img src={data.photoUrl} alt="첨부 사진" className="max-h-[60%] w-full rounded-sm object-cover" />
          )}
          <p
            className={`whitespace-pre-wrap break-words leading-snug ${text ? "" : "opacity-40"}`}
            style={{ fontSize }}
          >
            {text || "메모를 입력하세요"}
          </p>
        </div>
      </div>
    </div>
  );
}
