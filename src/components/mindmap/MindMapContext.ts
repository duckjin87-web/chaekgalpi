import { createContext, useContext } from "react";
import type { MindMapNodeData } from "../../types";

export interface MindMapActions {
  updateNodeData: (id: string, patch: Partial<MindMapNodeData>) => void;
  /** 노드 크기 정하기 — undefined 면 그 방향은 글에 맞춰 자동 */
  setNodeSize: (id: string, width?: number, height?: number) => void;
  /** 되돌리기 지점 저장 (크기 조절 시작 등) */
  saveUndo: () => void;
  /** 가지 접기/펼치기 */
  toggleCollapse: (id: string) => void;
  /** 자식 수와, 접혔을 때 숨겨진 자손 수 */
  foldInfo: (id: string) => { children: number; hidden: number };
  /** 하단 글쓰기 창을 열어 이 노드의 글을 편집 */
  startEdit: (id: string) => void;
  /** 지금 글을 쓰고 있는 노드 */
  editingId: string | null;
  /** 입력 중인 글 (노드에 미리 보여주기용) */
  editingText: string;
  deleteNode: (id: string) => void;
  deleteEdge: (id: string) => void;
  clearSelection: () => void;
  nodeShapeClass: string;
}

export const MindMapContext = createContext<MindMapActions | null>(null);

export function useMindMapActions(): MindMapActions {
  const ctx = useContext(MindMapContext);
  if (!ctx) throw new Error("MindMapContext provider missing");
  return ctx;
}
