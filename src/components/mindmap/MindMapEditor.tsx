import { useEffect, useMemo, useRef, useState, type MouseEvent } from "react";
import {
  ReactFlow,
  ReactFlowProvider,
  Background,
  Controls,
  MiniMap,
  useNodesState,
  useEdgesState,
  addEdge,
  useReactFlow,
  type Connection,
  type Edge,
  type Node,
  type NodeChange,
} from "@xyflow/react";
import "@xyflow/react/dist/style.css";
import { useLibraryStore } from "../../store/useLibraryStore";
import type { MindMap, MindMapNodeData, MindNodeKind, NodeLevel } from "../../types";
import BookmarkNode from "./BookmarkNode";
import MemoNode from "./MemoNode";
import TapeEdge from "./TapeEdge";
import SketchEdge from "./SketchEdge";
import { MindMapContext, type MindMapActions } from "./MindMapContext";
import { getPreset, mindMapPresets, type LayoutDirection } from "../../lib/mindmapPresets";
import { branchColorMap, buildTree, descendantsOf, layoutTree, pushOverlaps } from "../../lib/mindmapLayout";
import OutlinePanel, { type OutlineRow } from "./OutlinePanel";
import NodeActionBar from "./NodeActionBar";
import NodeEditPanel, { type NodeEditPanelHandle } from "./NodeEditPanel";
import NodeStyleSheet from "./NodeStyleSheet";
import { fileToCompressedDataUrl } from "../../lib/compressImage";
import { IMPORTANT_COLOR } from "../../theme";
import {
  buildNoteModel,
  chapterAncestor,
  chapterForPage,
  findChapters,
  findTitle,
  noteText,
  pageOf,
  shortLabel,
} from "../../lib/pageNotes";
import QuickCaptureBar from "./QuickCaptureBar";
import NoteListView from "./NoteListView";
import GlanceView from "./GlanceView";

type FlowNode = Node<MindMapNodeData, MindNodeKind>;
type Snapshot = { nodes: FlowNode[]; edges: Edge[] };

const nodeTypes = { bookmark: BookmarkNode, memo: MemoNode };
const edgeTypes = { tape: TapeEdge, sketch: SketchEdge };
const HISTORY_LIMIT = 50;

interface MindMapEditorProps {
  bookId: string;
}

function makeNode(
  kind: MindNodeKind,
  position: { x: number; y: number },
  bookmarkColor: string,
  memoColor: string,
  level: NodeLevel = "medium"
): FlowNode {
  if (kind === "memo") {
    return {
      id: crypto.randomUUID(),
      type: "memo",
      position,
      width: 200,
      height: 140,
      data: { text: "", color: memoColor, memo: "", attachments: [], fontSize: 14, opacity: 1 },
    };
  }
  return {
    id: crypto.randomUUID(),
    type: "bookmark",
    position,
    // 내용은 비워 두고 '새 노드'는 플레이스홀더로만 보여준다.
    // (기본값을 넣어두면 입력 전에 지워야 해서 번거롭다)
    data: { text: "", color: bookmarkColor, memo: "", attachments: [], level },
  };
}

type Stored = Pick<MindMap, "nodes" | "edges">;

/** 저장된 마인드맵 → 화면의 노드와 선 */
function fromStored(m?: MindMap): Snapshot {
  const nodes = (m?.nodes ?? []).map((n) => ({
    id: n.id,
    type: (n.type ?? "bookmark") as MindNodeKind,
    position: n.position,
    // 일반 노드는 글에 맞춰 자동 크기 — 손으로 조절한 노드와 메모만 저장된 크기를 쓴다
    ...(keepsSize(n) && n.width ? { width: n.width } : {}),
    ...(keepsHeight(n) && n.height ? { height: n.height } : {}),
    data: n.data,
  }));
  const memo = new Set(nodes.filter((n) => n.type === "memo").map((n) => n.id));
  const edges = (m?.edges ?? []).map((e) => ({
    id: e.id,
    source: e.source,
    target: e.target,
    type: memo.has(e.source) || memo.has(e.target) ? "tape" : undefined,
  }));
  return { nodes, edges };
}

/** 저장할 내용이 같은지 (고르기 · 화면 크기 재기 같은 변화는 무시) */
function sameStored(a: Stored, b: Stored): boolean {
  return (
    a.nodes.length === b.nodes.length &&
    a.edges.length === b.edges.length &&
    a.nodes.every((n, i) => {
      const m = b.nodes[i];
      return (
        n.id === m.id &&
        n.type === m.type &&
        n.data === m.data &&
        n.position.x === m.position.x &&
        n.position.y === m.position.y &&
        n.width === m.width &&
        n.height === m.height
      );
    }) &&
    a.edges.every((e, i) => e.id === b.edges[i].id && e.source === b.edges[i].source && e.target === b.edges[i].target)
  );
}

/** 크기를 저장해 두는 노드: 메모(포스트잇)와 손으로 크기를 조절한 노드 */
function keepsSize(n: { type?: string; data: MindMapNodeData }): boolean {
  return n.type === "memo" || !!n.data.manualSize;
}
/** 높이도 저장하는 노드 — 메모만. 일반 노드는 폭만 정하고 높이는 글에 맞춘다 */
function keepsHeight(n: { type?: string; data: MindMapNodeData }): boolean {
  return n.type === "memo" || !!n.data.manualHeight;
}

function randomFrom(arr: string[]): string {
  return arr[Math.floor(Math.random() * arr.length)];
}

/** 새 노드는 부모(+버튼) 바로 근처에 스폰. 후보 위치 중 다른 노드와 겹치지 않는 첫 자리를 선택 */
function getChildPosition(
  direction: LayoutDirection,
  parent: FlowNode,
  _childCount: number,
  parentWidth: number,
  parentHeight: number,
  allNodes: FlowNode[]
): { x: number; y: number } {
  const px = parent.position.x;
  const py = parent.position.y;
  const CW = 160; // 새 노드 예상 폭
  const CH = 60; // 새 노드 예상 높이
  const GAP = 30;

  // + 버튼은 부모 카드의 오른쪽·아래 모서리에 있으므로 그 근처에서 시도
  let candidates: Array<{ x: number; y: number }>;
  if (direction === "down") {
    // 아래로 뻗는 배치: 바로 아래에서 시작해 좌우로 확장
    candidates = [
      { x: px + parentWidth / 2 - CW / 2, y: py + parentHeight + GAP },
      { x: px + parentWidth + GAP, y: py + parentHeight + GAP },
      { x: px - CW - GAP, y: py + parentHeight + GAP },
      { x: px + parentWidth / 2 - CW / 2, y: py + parentHeight + GAP + CH + 20 },
    ];
  } else if (direction === "radial") {
    const radius = Math.max(parentWidth, parentHeight) * 0.9 + GAP;
    candidates = Array.from({ length: 8 }, (_, i) => {
      const a = (i * (2 * Math.PI)) / 8;
      return {
        x: px + parentWidth / 2 - CW / 2 + Math.cos(a) * radius,
        y: py + parentHeight / 2 - CH / 2 + Math.sin(a) * radius,
      };
    });
  } else {
    // 기본(오른쪽으로): +버튼 오른쪽에서 시작, 위·아래로 시프트하며 자리 찾기
    candidates = [
      { x: px + parentWidth + GAP, y: py + parentHeight / 2 - CH / 2 },
      { x: px + parentWidth + GAP, y: py + parentHeight + 20 },
      { x: px + parentWidth + GAP, y: py - CH - 20 },
      { x: px + parentWidth + GAP, y: py + parentHeight + CH + 30 },
      { x: px + parentWidth + GAP, y: py - CH - CH - 30 },
    ];
  }

  const overlaps = (p: { x: number; y: number }): boolean =>
    allNodes.some((n) => {
      if (n.id === parent.id) return false;
      const nw = n.measured?.width ?? n.width ?? 160;
      const nh = n.measured?.height ?? n.height ?? 60;
      return !(
        p.x + CW + 10 < n.position.x ||
        n.position.x + nw + 10 < p.x ||
        p.y + CH + 10 < n.position.y ||
        n.position.y + nh + 10 < p.y
      );
    });

  for (const c of candidates) if (!overlaps(c)) return c;

  // 모두 겹치면 첫 후보에서 살짝 아래로 밀어 배치 (부모 근처 유지)
  return { x: candidates[0].x, y: candidates[0].y + CH + GAP };
}

// 엣지 목록에서 source→target 관계를 따라 특정 노드의 모든 하위(자손) id 수집
function getDescendantIds(rootId: string, edges: Edge[]): string[] {
  const childrenByParent = new Map<string, string[]>();
  edges.forEach((e) => {
    childrenByParent.set(e.source, [...(childrenByParent.get(e.source) ?? []), e.target]);
  });
  const result: string[] = [];
  const queue = [...(childrenByParent.get(rootId) ?? [])];
  const seen = new Set<string>();
  while (queue.length) {
    const next = queue.shift()!;
    if (seen.has(next)) continue;
    seen.add(next);
    result.push(next);
    queue.push(...(childrenByParent.get(next) ?? []));
  }
  return result;
}

function MindMapCanvas({ bookId }: MindMapEditorProps) {
  const mindMap = useLibraryStore((s) => s.getMindMap(bookId));
  const updateMindMap = useLibraryStore((s) => s.updateMindMap);
  const bookmarkPalette = useLibraryStore((s) => s.bookmarkPalette);
  const memoPalette = useLibraryStore((s) => s.memoPalette);
  const { screenToFlowPosition, fitView, setCenter, getZoom } = useReactFlow();
  const preset = getPreset(mindMap?.layoutPreset);

  const [{ nodes: initialNodes, edges: initialEdges }] = useState(() => fromStored(mindMap));

  const [nodes, setNodes, onNodesChangeBase] = useNodesState<FlowNode>(initialNodes);
  const [edges, setEdges, onEdgesChange] = useEdgesState<Edge>(initialEdges);

  const historyRef = useRef<Snapshot[]>([]);
  const redoRef = useRef<Snapshot[]>([]);
  const dragSnapshotRef = useRef<Snapshot | null>(null);
  const pendingEditSnapshotRef = useRef<Snapshot | null>(null);
  const pendingEditTimerRef = useRef<number | null>(null);

  // 드래그 시 함께 움직일 하위 노드 추적
  const dragDescendantsRef = useRef<string[]>([]);
  const dragInitialPositionsRef = useRef<Map<string, { x: number; y: number }>>(new Map());
  // 드래그 시작할 때 임시로 떼어낸 부모→노드 엣지 (드롭 시 근처에 놓이면 새 부모로 재부착)
  const detachedEdgeRef = useRef<Edge | null>(null);
  const [hoverAttachId, setHoverAttachId] = useState<string | null>(null);
  const [isDraggingNode, setIsDraggingNode] = useState(false);
  const [overTrash, setOverTrash] = useState(false);
  const trashRef = useRef<HTMLDivElement>(null);

  // 2초 이상 눌렀을 때만 '분리 모드' 활성화 — 짧게 누르고 움직이면 트리 유지
  const DETACH_HOLD_MS = 1500;
  const detachArmRef = useRef<{ nodeId: string | null; timer: number | null }>({
    nodeId: null,
    timer: null,
  });
  const [armedDetachId, setArmedDetachId] = useState<string | null>(null);

  // 마지막으로 사용한 노드 레벨(제목/대/중/소)을 기억해 다음 노드 생성 시 그대로 유지
  const lastLevelRef = useRef<NodeLevel>("medium");

  const [showOutline, setShowOutline] = useState(false);

  // ── 글쓰기 · 하단 막대 ──
  const editPanelRef = useRef<NodeEditPanelHandle>(null);
  const canvasRef = useRef<HTMLDivElement>(null);
  const [editingId, setEditingId] = useState<string | null>(null);
  const editingRef = useRef<string | null>(null);
  const [editSession, setEditSession] = useState<string | null>(null);
  // 입력 중인 글 — 노드에 바로 보여준다
  const [editingText, setEditingText] = useState("");
  // 방금 만든 노드 → 만들 때의 실행취소 기록 길이 (빈 채로 끝나면 기록째 지운다)
  const newNodesRef = useRef<Map<string, number>>(new Map());
  const [styleOpen, setStyleOpen] = useState(false);
  const [toast, setToast] = useState<{ text: string; undo: boolean; key: number } | null>(null);
  const toastTimerRef = useRef<number | null>(null);
  const photoInputRef = useRef<HTMLInputElement>(null);
  const photoTargetRef = useRef<string | null>(null);
  const [showHelp, setShowHelp] = useState(false);
  const [zen, setZen] = useState(false);
  // 리스트 보기 · 한눈에 보기 · 장별 메뉴
  const [view, setView] = useState<"map" | "list">("map");
  const [glance, setGlance] = useState(false);
  const [chapterMenu, setChapterMenu] = useState(false);
  const book = useLibraryStore((s) => s.books.find((b) => b.id === bookId));
  const lastChapterRef = useRef<string | null>(null);
  const toolbarRef = useRef<HTMLDivElement>(null);
  const [toolH, setToolH] = useState(80);
  useEffect(() => {
    const el = toolbarRef.current;
    if (!el) return;
    const ro = new ResizeObserver(() => setToolH(el.offsetHeight));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
  const [lastPage, setLastPage] = useState<number | null>(() => {
    const pages = (mindMap?.nodes ?? []).map((n) => pageOf(n.data.text)).filter((p): p is number => p != null);
    return book?.currentPage || (pages.length ? Math.max(...pages) : null);
  });

  // 트리 해석은 연결선과 노드 구성이 바뀔 때만 다시 한다 (드래그 중 매 프레임 계산 방지)
  const nodeIdsKey = nodes.map((n) => n.id).join(",");
  const tree = useMemo(
    () =>
      buildTree(
        nodes.map((n) => ({ id: n.id, x: n.position.x, y: n.position.y })),
        edges,
        preset.direction
      ),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [edges, nodeIdsKey, preset.direction]
  );
  const collapsedKey = nodes
    .filter((n) => n.data.collapsed)
    .map((n) => n.id)
    .join(",");
  const hiddenIds = useMemo(() => {
    const hidden = new Set<string>();
    if (!collapsedKey) return hidden;
    for (const id of collapsedKey.split(",")) {
      for (const d of descendantsOf(id, tree.children)) hidden.add(d);
    }
    return hidden;
  }, [collapsedKey, tree]);
  // 노드 크기 변화 처리(밀어내기)에서 최신 트리를 쓰기 위한 참조
  const sizeRef = useRef<Map<string, { width: number; height: number }>>(new Map());
  const treeRef = useRef(tree);
  treeRef.current = tree;
  const hiddenIdsRef = useRef(hiddenIds);
  hiddenIdsRef.current = hiddenIds;
  const presetDirRef = useRef(preset.direction);
  presetDirRef.current = preset.direction;

  const branchColors = useMemo(
    () => (preset.rainbow ? branchColorMap(tree) : null),
    [preset.rainbow, tree]
  );

  // 쪽수 노드 · 장 구조 — 글이나 연결이 바뀔 때만 다시 계산
  const textKey = nodes.map((n) => `${n.id}\u0001${n.data.text}\u0001${n.data.level ?? ""}\u0001${n.data.important ? 1 : 0}`).join("\u0002");
  const simpleNodes = useMemo(
    () => nodes.map((n) => ({ id: n.id, text: n.data.text ?? "", level: n.data.level, type: n.type, important: n.data.important, marker: n.data.marker })),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [textKey]
  );
  const titleId = useMemo(() => findTitle(simpleNodes, tree), [simpleNodes, tree]);
  const chapters = useMemo(() => findChapters(simpleNodes, tree, titleId), [simpleNodes, tree, titleId]);
  const noteModel = useMemo(
    () => (view === "list" || glance ? buildNoteModel(simpleNodes, tree, book?.title ?? "") : null),
    [view, glance, simpleNodes, tree, book?.title]
  );

  function pushHistory(snapshot: Snapshot) {
    historyRef.current.push(snapshot);
    if (historyRef.current.length > HISTORY_LIMIT) historyRef.current.shift();
    redoRef.current = [];
  }

  function snapshotNow(): Snapshot {
    return { nodes, edges };
  }

  function undo() {
    const previous = historyRef.current.pop();
    if (!previous) return;
    redoRef.current.push(snapshotNow());
    if (redoRef.current.length > HISTORY_LIMIT) redoRef.current.shift();
    setNodes(previous.nodes);
    setEdges(previous.edges);
  }

  function redo() {
    const next = redoRef.current.pop();
    if (!next) return;
    historyRef.current.push(snapshotNow());
    setNodes(next.nodes);
    setEdges(next.edges);
  }

  useEffect(() => {
    function handleKeyDown(e: KeyboardEvent) {
      const target = e.target as HTMLElement;
      const typing = ["INPUT", "TEXTAREA"].includes(target.tagName) || target.isContentEditable;
      if (typing) return;
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "z") {
        e.preventDefault();
        if (e.shiftKey) redo();
        else undo();
        return;
      }
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "y") {
        e.preventDefault();
        redo();
        return;
      }
      // XMind 방식: Tab = 하위 노드, Enter = 형제 노드
      if (e.key === "Tab" || e.key === "Enter") {
        const selected = nodes.filter((n) => n.selected);
        if (selected.length !== 1) return;
        e.preventDefault();
        if (e.key === "Tab") addChild(selected[0].id);
        else addSibling(selected[0].id);
        return;
      }
      if (e.key === "Delete" || e.key === "Backspace") {
        const selected = nodes.filter((n) => n.selected);
        if (selected.length === 0) return;
        e.preventDefault();
        pushHistory(snapshotNow());
        const selectedIds = new Set(selected.map((n) => n.id));
        setNodes((nds) => nds.filter((n) => !selectedIds.has(n.id)));
        setEdges((eds) => eds.filter((ed) => !selectedIds.has(ed.source) && !selectedIds.has(ed.target)));
      }
    }
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [nodes, edges, tree]);

  // 저장 로직: 매 변경마다 전체 스토어를 localStorage에 직렬화하면
  // 드래그/연속 편집 중 프리즈(먹통)가 나므로 디바운스로 묶는다.
  const saveTimerRef = useRef<number | null>(null);
  const latestRef = useRef<{ nodes: FlowNode[]; edges: Edge[] }>({ nodes, edges });
  latestRef.current = { nodes, edges };

  /** 화면의 노드 → 저장 모양 */
  function toStored(s: Snapshot): Stored {
    return {
      nodes: s.nodes.map((n) => ({
        id: n.id,
        type: (n.type ?? "bookmark") as MindNodeKind,
        position: n.position,
        width: keepsSize(n) ? n.width ?? n.measured?.width : undefined,
        height: keepsHeight(n) ? n.height ?? n.measured?.height : undefined,
        data: n.data,
      })),
      edges: s.edges.map((e) => ({ id: e.id, source: e.source, target: e.target })),
    };
  }
  // 마지막으로 저장(또는 불러)한 내용. 바뀐 게 없으면 저장하지 않는다 —
  // 구경만 하고 나가도 저장하면, 다른 화면(타이머 위 마인드맵)에서 고친 내용을 옛 내용으로 덮어쓴다.
  const savedRef = useRef<Stored>();
  savedRef.current ??= toStored({ nodes: initialNodes, edges: initialEdges });
  const storeNodesRef = useRef(mindMap?.nodes);

  /** withDraft: 글쓰기 창을 연 채 화면을 떠나면 쓰던 글까지 저장한다 */
  function persistIfChanged(withDraft = false) {
    const s = latestRef.current;
    const id = editingRef.current;
    const draft = withDraft && id && editingText.trim() ? editingText : null;
    const next = toStored(
      draft !== null && s.nodes.some((n) => n.id === id && n.data.text !== draft)
        ? { ...s, nodes: s.nodes.map((n) => (n.id === id ? { ...n, data: { ...n.data, text: draft } } : n)) }
        : s
    );
    if (sameStored(savedRef.current!, next)) return;
    savedRef.current = next;
    storeNodesRef.current = next.nodes;
    updateMindMap(bookId, next);
  }
  const persistRef = useRef(persistIfChanged);
  persistRef.current = persistIfChanged;

  useEffect(() => {
    if (saveTimerRef.current) window.clearTimeout(saveTimerRef.current);
    saveTimerRef.current = window.setTimeout(() => persistRef.current(), 600);
    return () => {
      if (saveTimerRef.current) window.clearTimeout(saveTimerRef.current);
    };
  }, [nodes, edges]);

  // 화면을 떠나거나 앱을 내릴 때 기다리던 저장을 바로 끝낸다
  useEffect(() => {
    const flush = () => persistRef.current(true);
    const onHide = () => document.visibilityState === "hidden" && flush();
    window.addEventListener("pagehide", flush);
    document.addEventListener("visibilitychange", onHide);
    const arm = detachArmRef.current;
    return () => {
      window.removeEventListener("pagehide", flush);
      document.removeEventListener("visibilitychange", onHide);
      for (const t of [arm.timer, toastTimerRef.current, pendingEditTimerRef.current]) if (t) window.clearTimeout(t);
      flush();
    };
  }, []);

  // 다른 화면 · 다른 창에서 이 마인드맵을 고쳤으면 다시 불러온다 (여기서 고치던 게 있으면 그쪽이 먼저 저장된다)
  useEffect(() => {
    if (mindMap?.nodes === storeNodesRef.current) return;
    storeNodesRef.current = mindMap?.nodes;
    if (!mindMap || !sameStored(savedRef.current!, toStored(latestRef.current))) return;
    const fresh = fromStored(mindMap);
    savedRef.current = toStored(fresh);
    historyRef.current = [];
    redoRef.current = [];
    setNodes(fresh.nodes);
    setEdges(fresh.edges);
  }, [mindMap, setNodes, setEdges]);

  function onNodesChange(changes: NodeChange<FlowNode>[]) {
    const isDragStart = changes.some(
      (c) => c.type === "position" && c.dragging === true && !dragSnapshotRef.current
    );
    if (isDragStart) dragSnapshotRef.current = snapshotNow();
    const isDragEnd = changes.some((c) => c.type === "position" && c.dragging === false);
    if (isDragEnd && dragSnapshotRef.current) {
      pushHistory(dragSnapshotRef.current);
      dragSnapshotRef.current = null;
    }
    if (changes.some((c) => c.type === "remove")) pushHistory(snapshotNow());
    onNodesChangeBase(changes);

    // 글이 늘어 노드가 커지면 겹치는 이웃 노드를 밀어낸다.
    // 처음 그려질 때의 크기는 기록만 하고(열자마자 배치가 바뀌지 않게), 그 뒤 커질 때만 민다.
    const grown: string[] = [];
    for (const c of changes) {
      if (c.type !== "dimensions" || !c.dimensions) continue;
      const prev = sizeRef.current.get(c.id);
      sizeRef.current.set(c.id, c.dimensions);
      if (prev && (c.dimensions.width > prev.width + 1 || c.dimensions.height > prev.height + 1)) grown.push(c.id);
    }
    if (grown.length && !isDraggingNode) {
      requestAnimationFrame(() => {
        setNodes((nds) => {
          const moved = pushOverlaps(
            nds.map((n) => ({
              id: n.id,
              x: n.position.x,
              y: n.position.y,
              w: n.measured?.width ?? n.width ?? 160,
              h: n.measured?.height ?? n.height ?? 60,
              hidden: hiddenIdsRef.current.has(n.id),
            })),
            grown,
            treeRef.current,
            presetDirRef.current
          );
          return moved.size ? nds.map((n) => (moved.has(n.id) ? { ...n, position: moved.get(n.id)! } : n)) : nds;
        });
      });
    }
  }

  function selectNode(id: string) {
    setNodes((nds) => nds.map((n) => ({ ...n, selected: n.id === id })));
  }

  function clearSelection() {
    setNodes((nds) => nds.map((n) => (n.selected ? { ...n, selected: false } : n)));
  }

  function nodeKindOf(id: string): MindNodeKind {
    return nodes.find((n) => n.id === id)?.type ?? "bookmark";
  }

  function edgeTypeForPair(aKind: MindNodeKind, bId: string): "tape" | undefined {
    return aKind === "memo" || nodeKindOf(bId) === "memo" ? "tape" : undefined;
  }

  // 선택된 프리셋의 배치 방향대로 부모와 연결된 자식 노드 생성
  function addChild(parentId: string, kind: MindNodeKind = "bookmark") {
    const parent = nodes.find((n) => n.id === parentId);
    if (!parent) return;
    pushHistory(snapshotNow());
    const childCount = edges.filter((e) => e.source === parentId).length;
    const parentWidth = parent.measured?.width ?? parent.width ?? 160;
    const parentHeight = parent.measured?.height ?? parent.height ?? 60;
    const pos = getChildPosition(
      preset.direction,
      parent,
      childCount,
      parentWidth,
      parentHeight,
      nodes
    );
    const child = makeNode(kind, pos, randomFrom(bookmarkPalette), randomFrom(memoPalette), lastLevelRef.current);
    setNodes((nds) => [...nds.map((n) => ({ ...n, selected: false })), { ...child, selected: true }]);
    setEdges((eds) =>
      addEdge(
        { id: crypto.randomUUID(), source: parentId, target: child.id, type: edgeTypeForPair(kind, parentId) },
        eds
      )
    );
    beginEdit(child, true);
    showToast("노드를 추가했어요");
  }

  function addStandalone(kind: MindNodeKind, position: { x: number; y: number }) {
    pushHistory(snapshotNow());
    const node = makeNode(kind, position, randomFrom(bookmarkPalette), randomFrom(memoPalette), lastLevelRef.current);
    setNodes((nds) => [...nds.map((n) => ({ ...n, selected: false })), { ...node, selected: true }]);
    beginEdit(node, true);
    showToast("노드를 추가했어요");
  }

  // 형제 노드: 같은 부모 아래, 지금 노드 바로 옆(아래)에 만든다
  function addSibling(id: string) {
    const node = nodes.find((n) => n.id === id);
    if (!node) return;
    const parentId = tree.parent.get(id);
    if (!parentId) {
      addChild(id);
      return;
    }
    pushHistory(snapshotNow());
    const w = node.measured?.width ?? node.width ?? 160;
    const h = node.measured?.height ?? node.height ?? 60;
    const down = preset.direction === "down";
    const pos = { x: node.position.x + (down ? w + 24 : 0), y: node.position.y + (down ? 0 : h + 16) };
    const hits = (p: { x: number; y: number }) =>
      nodes.some((n) => {
        if (hiddenIds.has(n.id)) return false;
        const nw = n.measured?.width ?? n.width ?? 160;
        const nh = n.measured?.height ?? n.height ?? 60;
        return !(
          p.x + 150 < n.position.x ||
          n.position.x + nw < p.x ||
          p.y + 44 < n.position.y ||
          n.position.y + nh < p.y
        );
      });
    for (let i = 0; i < 12 && hits(pos); i += 1) {
      if (down) pos.x += 60;
      else pos.y += 30;
    }
    const kind = (node.type ?? "bookmark") as MindNodeKind;
    const sibling = makeNode(kind, pos, node.data.color, node.data.color, node.data.level ?? lastLevelRef.current);
    setNodes((nds) => [...nds.map((n) => ({ ...n, selected: false })), { ...sibling, selected: true }]);
    setEdges((eds) =>
      addEdge(
        { id: crypto.randomUUID(), source: parentId, target: sibling.id, type: edgeTypeForPair(kind, parentId) },
        eds
      )
    );
    beginEdit(sibling, true);
    showToast("노드를 추가했어요");
  }

  function toggleCollapse(id: string) {
    pushHistory(snapshotNow());
    setNodes((nds) =>
      nds.map((n) => (n.id === id ? { ...n, data: { ...n.data, collapsed: !n.data.collapsed } } : n))
    );
  }

  function foldInfo(id: string): { children: number; hidden: number } {
    const children = tree.children.get(id)?.length ?? 0;
    const collapsed = nodes.find((n) => n.id === id)?.data.collapsed;
    return { children, hidden: collapsed ? descendantsOf(id, tree.children).length : 0 };
  }

  // 자동 정렬: 뿌리는 제자리에 두고 가지를 프리셋 방향대로 가지런히 다시 놓는다
  function tidy(nodesArg: FlowNode[] = nodes, edgesArg: Edge[] = edges, record = true) {
    const positions = layoutTree(
      nodesArg.map((n) => ({
        id: n.id,
        x: n.position.x,
        y: n.position.y,
        w: n.measured?.width ?? n.width ?? 160,
        h: n.measured?.height ?? n.height ?? 60,
        collapsed: n.data.collapsed,
      })),
      edgesArg,
      preset.direction
    );
    if (!positions.size) return;
    if (record) pushHistory(snapshotNow());
    setNodes((nds) => nds.map((n) => (positions.has(n.id) ? { ...n, position: positions.get(n.id)! } : n)));
    window.setTimeout(() => void fitView({ duration: 400, padding: 0.2 }), 60);
  }

  // ── 빠른 기록 줄: 쪽수에 맞는 장 아래로 바로 넣는다 ──
  function quickTarget(page: number | null): string | null {
    const ch = page != null ? chapterForPage(chapters, page) : null;
    if (ch) return shortLabel(ch.text, 12);
    const last = lastChapterRef.current && nodes.some((n) => n.id === lastChapterRef.current) ? lastChapterRef.current : null;
    if (last) return shortLabel(nodes.find((n) => n.id === last)!.data.text, 12);
    return titleId ? "제목 아래" : null;
  }
  function quickAdd(page: number | null, body: string, important: boolean) {
    const ch = page != null ? chapterForPage(chapters, page) : null;
    const last = lastChapterRef.current && nodes.some((n) => n.id === lastChapterRef.current) ? lastChapterRef.current : null;
    const parentId = ch?.id ?? last ?? titleId;
    const parent = parentId ? nodes.find((n) => n.id === parentId) : undefined;
    pushHistory(snapshotNow());
    let pos: { x: number; y: number };
    const down = preset.direction === "down";
    if (parent) {
      const kids = (tree.children.get(parent.id) ?? []).map((id) => nodes.find((n) => n.id === id)).filter((n): n is FlowNode => !!n);
      const paged = kids.map((k) => ({ k, p: pageOf(k.data.text) })).filter((x) => x.p != null && page != null && x.p <= page);
      const prev = paged.sort((a, b) => b.p! - a.p!)[0]?.k;
      if (prev) {
        const w = prev.measured?.width ?? prev.width ?? 160;
        const h = prev.measured?.height ?? prev.height ?? 60;
        pos = down ? { x: prev.position.x + w + 20, y: prev.position.y } : { x: prev.position.x, y: prev.position.y + h + 12 };
      } else {
        pos = getChildPosition(preset.direction, parent, kids.length, parent.measured?.width ?? 160, parent.measured?.height ?? 60, nodes);
      }
    } else {
      const maxY = nodes.reduce((m, n) => Math.max(m, n.position.y + (n.measured?.height ?? 60)), 0);
      pos = { x: nodes[0]?.position.x ?? 0, y: maxY + 40 };
    }
    const baseColor = parent && parent.id !== titleId ? parent.data.color : randomFrom(bookmarkPalette);
    const node = makeNode("bookmark", pos, baseColor, randomFrom(memoPalette), "medium");
    node.data.text = noteText(page, body);
    if (important) {
      node.data.important = true;
      node.data.prevColor = node.data.color;
      node.data.color = IMPORTANT_COLOR;
    }
    setNodes((nds) => [
      ...nds.map((n) => (n.id === parentId && n.data.collapsed ? { ...n, data: { ...n.data, collapsed: false } } : n)),
      node,
    ]);
    if (parentId) setEdges((eds) => addEdge({ id: crypto.randomUUID(), source: parentId, target: node.id }, eds));
    if (page != null) setLastPage(page);
    lastChapterRef.current = ch?.id ?? last;
    showToast(`${page != null ? `P${page} ` : ""}추가 → ${parent ? shortLabel(parent.data.text, 10) : "새 가지"}`);
    // 새 노드가 그려진 뒤 겹치는 아래 노드를 밀어낸다
    window.setTimeout(() => {
      setNodes((nds) => {
        const moved = pushOverlaps(
          nds.map((n) => ({
            id: n.id,
            x: n.position.x,
            y: n.position.y,
            w: n.measured?.width ?? n.width ?? 160,
            h: n.measured?.height ?? n.height ?? 60,
            hidden: hiddenIdsRef.current.has(n.id),
          })),
          [node.id],
          treeRef.current,
          presetDirRef.current
        );
        return moved.size ? nds.map((n) => (moved.has(n.id) ? { ...n, position: moved.get(n.id)! } : n)) : nds;
      });
    }, 160);
  }

  // ── 장별 자동 묶음: 제목 바로 아래 흩어진 쪽수 노드를 쪽 범위에 맞는 장 아래로 옮긴다 ──
  function groupByChapter() {
    setChapterMenu(false);
    if (!titleId) {
      showToast("제목 노드가 없어 묶을 수 없어요", false);
      return;
    }
    const chIds = new Set(chapters.map((c) => c.id));
    const loose = nodes.filter((n) => {
      if (n.id === titleId || chIds.has(n.id) || n.type === "memo") return false;
      if (pageOf(n.data.text) == null) return false;
      const par = tree.parent.get(n.id);
      return (par === titleId || !par) && !chapterAncestor(n.id, tree, chIds);
    });
    if (!loose.length) {
      showToast(chapters.length ? "이미 장별로 묶여 있어요" : "묶을 쪽수 노드가 없어요", false);
      return;
    }
    const before = snapshotNow();
    let nextNodes = nodes;
    let nextEdges = edges;
    let ranged = chapters.filter((c) => c.start != null);
    if (!ranged.length) {
      // 장 노드가 없으면 30쪽 단위로 묶음을 만든다
      const title = nodes.find((n) => n.id === titleId)!;
      const buckets = [...new Set(loose.map((n) => Math.floor((pageOf(n.data.text)! - 1) / 30)))].sort((a, b) => a - b);
      const made = buckets.map((b, i) => {
        const c = makeNode("bookmark", { x: title.position.x + 220, y: title.position.y + i * 70 }, randomFrom(bookmarkPalette), randomFrom(memoPalette), "major");
        c.data.text = `p.${b * 30 + 1}–${b * 30 + 30}`;
        return c;
      });
      nextNodes = [...nodes, ...made];
      nextEdges = [...edges, ...made.map((c) => ({ id: crypto.randomUUID(), source: titleId, target: c.id }))];
      ranged = made.map((c, i) => ({ id: c.id, text: c.data.text, start: buckets[i] * 30 + 1 }));
    }
    const moveIds = new Set(loose.map((n) => n.id));
    const target = new Map(loose.map((n) => [n.id, chapterForPage(ranged, pageOf(n.data.text)!)!.id]));
    nextEdges = [
      ...nextEdges.filter((e) => !(moveIds.has(e.target) && (e.source === titleId))),
      ...loose.map((n) => ({ id: crypto.randomUUID(), source: target.get(n.id)!, target: n.id })),
    ];
    pushHistory(before);
    setNodes(nextNodes);
    setEdges(nextEdges);
    showToast(`노드 ${loose.length}개를 장별로 묶었어요`);
    window.setTimeout(() => tidy(latestRef.current.nodes, latestRef.current.edges, false), 120);
  }

  function foldChapters(collapse: boolean) {
    setChapterMenu(false);
    const ids = new Set(chapters.filter((c) => (tree.children.get(c.id)?.length ?? 0) > 0).map((c) => c.id));
    if (!ids.size) {
      showToast("접을 장이 없어요 · 먼저 '장별로 묶기'를 해 보세요", false);
      return;
    }
    pushHistory(snapshotNow());
    setNodes((nds) => nds.map((n) => (ids.has(n.id) ? { ...n, data: { ...n.data, collapsed: collapse } } : n)));
    window.setTimeout(() => void fitView({ duration: 400, padding: 0.2 }), 80);
  }

  function jumpTo(id: string) {
    setView("map");
    setGlance(false);
    window.setTimeout(() => focusNode(id), 60);
  }

  // 목차(아웃라인): 트리를 들여쓴 목록으로
  function outlineRows(): OutlineRow[] {
    const byId = new Map(nodes.map((n) => [n.id, n]));
    const rows: OutlineRow[] = [];
    const walk = (id: string, depth: number) => {
      const n = byId.get(id);
      if (!n) return;
      rows.push({
        id,
        depth,
        text: n.data.text,
        marker: n.data.marker,
        memo: n.type === "memo",
        children: tree.children.get(id)?.length ?? 0,
      });
      for (const k of tree.children.get(id) ?? []) walk(k, depth + 1);
    };
    for (const r of tree.roots) walk(r, 0);
    // 순환 연결처럼 뿌리에서 닿지 않는 노드도 빠뜨리지 않는다
    const listed = new Set(rows.map((r) => r.id));
    for (const n of nodes) if (!listed.has(n.id)) walk(n.id, 0);
    return rows;
  }

  function focusNode(id: string) {
    // 접힌 가지 안에 있으면 조상들을 펼친다
    const ancestors = new Set<string>();
    for (let p = tree.parent.get(id); p; p = tree.parent.get(p)) ancestors.add(p);
    setNodes((nds) =>
      nds.map((n) => ({
        ...n,
        selected: n.id === id,
        data: ancestors.has(n.id) && n.data.collapsed ? { ...n.data, collapsed: false } : n.data,
      }))
    );
    const target = nodes.find((n) => n.id === id);
    if (target) {
      const c = nodeCenter(target);
      void setCenter(c.x, c.y, { zoom: 1, duration: 400 });
    }
    setShowOutline(false);
  }

  function toggleZen() {
    setZen((v) => !v);
    window.setTimeout(() => void fitView({ duration: 300, padding: 0.2 }), 120);
  }

  function showToast(text: string, undo = true) {
    if (toastTimerRef.current) window.clearTimeout(toastTimerRef.current);
    setToast({ text, undo, key: Date.now() });
    toastTimerRef.current = window.setTimeout(() => setToast(null), 3000);
  }

  /** 글쓰는 노드가 키보드 위, 화면 위쪽에 보이도록 옮긴다 */
  function panToEdit(node: FlowNode) {
    const w = node.measured?.width ?? node.width ?? 160;
    const h = node.measured?.height ?? node.height ?? 60;
    const zoom = Math.max(getZoom(), 0.9);
    const wrapH = canvasRef.current?.clientHeight ?? 600;
    void setCenter(node.position.x + w / 2, node.position.y + h / 2 + (wrapH * 0.2) / zoom, {
      zoom,
      duration: 300,
    });
    const r = canvasRef.current?.getBoundingClientRect();
    if (!zen && r && (r.top > 120 || r.bottom < 200)) {
      canvasRef.current?.scrollIntoView({ block: "start", behavior: "smooth" });
    }
  }

  /** 하단 글쓰기 창 열기 — 버튼을 누른 그 순간에 포커스해야 휴대폰 키보드가 올라온다 */
  function beginEdit(node: FlowNode, isNew = false) {
    editPanelRef.current?.focusNow();
    if (isNew) newNodesRef.current.set(node.id, historyRef.current.length);
    editingRef.current = node.id;
    setEditingId(node.id);
    setEditingText(node.data.text);
    setEditSession(`${node.id}:${Date.now()}`);
    setStyleOpen(false);
    panToEdit(node);
  }

  function startEdit(id: string) {
    const node = nodes.find((n) => n.id === id);
    if (node) beginEdit(node);
  }

  function closeEditor(keepKeyboard = false) {
    editingRef.current = null;
    setEditingId(null);
    setEditSession(null);
    if (!keepKeyboard) (document.activeElement as HTMLElement | null)?.blur?.();
  }

  /** 기록 없이 노드를 지운다 (빈 채로 끝난 새 노드) — 만들 때 남긴 실행취소 기록도 함께 뺀다 */
  function discardNewNode(id: string) {
    const historyLen = newNodesRef.current.get(id);
    newNodesRef.current.delete(id);
    if (historyLen !== undefined && historyRef.current.length === historyLen) historyRef.current.pop();
    setNodes((nds) => nds.filter((n) => n.id !== id));
    setEdges((eds) => eds.filter((e) => e.source !== id && e.target !== id));
  }

  /** 글쓰기 끝. 글을 하나도 안 쓴 새 노드는 지운다. 반환값: 노드가 남았는지 */
  function finishEdit(text: string, keepKeyboard = false): boolean {
    const id = editingRef.current;
    if (!id) return false;
    closeEditor(keepKeyboard);
    const isNew = newNodesRef.current.has(id);
    if (isNew && !text.trim()) {
      discardNewNode(id);
      showToast("빈 노드는 지웠어요", false);
      return false;
    }
    newNodesRef.current.delete(id);
    const node = latestRef.current.nodes.find((n) => n.id === id);
    if (node && node.data.text !== text) updateNodeData(id, { text });
    return true;
  }

  function cancelEdit() {
    const id = editingRef.current;
    if (!id) return;
    closeEditor();
    if (newNodesRef.current.has(id)) discardNewNode(id);
  }

  /** 지금 글을 저장하고 같은 단계 노드를 이어서 만든다 (키보드는 그대로) */
  function editNext(text: string) {
    const id = editingRef.current;
    if (!id) return;
    if (finishEdit(text, true)) addSibling(id);
    else closeEditor();
  }

  function undoFromToast() {
    if (editingRef.current) {
      newNodesRef.current.delete(editingRef.current);
      closeEditor();
    }
    setToast(null);
    undo();
  }

  function pickPhoto(id: string) {
    photoTargetRef.current = id;
    photoInputRef.current?.click();
  }

  async function handlePhoto(file: File) {
    const id = photoTargetRef.current;
    if (!id) return;
    try {
      updateNodeData(id, { photoUrl: await fileToCompressedDataUrl(file) });
    } catch {
      showToast("사진을 불러오지 못했어요", false);
    }
  }

  // 상단 버튼: 선택된 노드가 있으면 연결 생성, 없으면 단독 생성
  function handleAddClick(kind: MindNodeKind) {
    const selected = nodes.find((n) => n.selected);
    if (selected) addChild(selected.id, kind);
    else addStandalone(kind, { x: 120 + Math.random() * 120, y: 100 + Math.random() * 120 });
  }

  function handlePaneDoubleClick(event: MouseEvent) {
    const target = event.target as HTMLElement;
    const isPane =
      target.classList.contains("react-flow__pane") ||
      target.classList.contains("react-flow__background");
    if (!isPane) return;
    addStandalone("bookmark", screenToFlowPosition({ x: event.clientX, y: event.clientY }));
  }

  /** 크기 정하기: 숫자면 그 크기, undefined 면 그 방향은 글에 맞춰 자동 */
  function setNodeSize(id: string, width?: number, height?: number) {
    setNodes((nds) =>
      nds.map((n) =>
        n.id === id
          ? {
              ...n,
              width: width === undefined ? undefined : Math.round(width),
              height: height === undefined ? undefined : Math.round(height),
              data: { ...n.data, manualSize: width !== undefined, manualHeight: height !== undefined },
            }
          : n
      )
    );
  }

  function updateNodeData(id: string, patch: Partial<MindMapNodeData>) {
    if (patch.level) lastLevelRef.current = patch.level;
    if (!pendingEditSnapshotRef.current) pendingEditSnapshotRef.current = snapshotNow();
    if (pendingEditTimerRef.current) window.clearTimeout(pendingEditTimerRef.current);
    pendingEditTimerRef.current = window.setTimeout(() => {
      if (pendingEditSnapshotRef.current) {
        pushHistory(pendingEditSnapshotRef.current);
        pendingEditSnapshotRef.current = null;
      }
    }, 600);
    setNodes((nds) => nds.map((n) => (n.id === id ? { ...n, data: { ...n.data, ...patch } } : n)));
  }

  function deleteNode(id: string) {
    pushHistory(snapshotNow());
    setNodes((nds) => nds.filter((n) => n.id !== id));
    setEdges((eds) => eds.filter((e) => e.source !== id && e.target !== id));
  }

  function deleteEdge(id: string) {
    pushHistory(snapshotNow());
    setEdges((eds) => eds.filter((e) => e.id !== id));
    showToast("연결선을 지웠어요");
  }

  // 기능 2: 연결선 클릭 시 삭제
  function handleEdgeClick(_: MouseEvent, edge: Edge) {
    deleteEdge(edge.id);
  }

  function pointerOverTrash(clientX: number, clientY: number): boolean {
    const rect = trashRef.current?.getBoundingClientRect();
    if (!rect) return false;
    return (
      clientX >= rect.left && clientX <= rect.right && clientY >= rect.top && clientY <= rect.bottom
    );
  }

  function clientPointFromEvent(event: globalThis.MouseEvent | TouchEvent): { x: number; y: number } {
    if ("touches" in event) {
      const touch = event.touches[0] ?? event.changedTouches[0];
      return { x: touch?.clientX ?? 0, y: touch?.clientY ?? 0 };
    }
    return { x: event.clientX, y: event.clientY };
  }

  // 드롭 시 근처 노드에 재부착할 때의 거리 임계값(플로우 좌표계)
  const ATTACH_THRESHOLD = 220;

  function nodeCenter(n: FlowNode): { x: number; y: number } {
    const w = n.measured?.width ?? n.width ?? 160;
    const h = n.measured?.height ?? n.height ?? 60;
    return { x: n.position.x + w / 2, y: n.position.y + h / 2 };
  }

  function findNearestAttachTarget(
    dragged: FlowNode,
    all: FlowNode[],
    exclude: Set<string>
  ): { node: FlowNode; dist: number } | null {
    const c1 = nodeCenter(dragged);
    let best: { node: FlowNode; dist: number } | null = null;
    for (const n of all) {
      if (n.id === dragged.id || exclude.has(n.id)) continue;
      const c2 = nodeCenter(n);
      const d = Math.hypot(c1.x - c2.x, c1.y - c2.y);
      if (d <= ATTACH_THRESHOLD && (!best || d < best.dist)) best = { node: n, dist: d };
    }
    return best;
  }

  // 기능 1+2: 꾹 눌러 드래그 시작 → 하단 쓰레기통 + 하위 트리 동반 이동
  // 2초 이상 홀드 후 이동해야만 부모 트리와 분리(detachArmRef.current.nodeId === node.id)
  function handleNodeDragStart(_event: globalThis.MouseEvent | TouchEvent, node: FlowNode) {
    // 진행 중이던 홀드 타이머 정리
    if (detachArmRef.current.timer) {
      window.clearTimeout(detachArmRef.current.timer);
      detachArmRef.current.timer = null;
    }
    dragDescendantsRef.current = getDescendantIds(node.id, edges);
    const positions = new Map<string, { x: number; y: number }>();
    positions.set(node.id, node.position);
    dragDescendantsRef.current.forEach((id) => {
      const n = nodes.find((nd) => nd.id === id);
      if (n) positions.set(id, n.position);
    });
    dragInitialPositionsRef.current = positions;

    // '분리 모드'가 준비된 노드일 때만 부모 엣지를 임시로 떼어낸다.
    // 그 외(짧게 눌러 바로 드래그)에는 트리 구조 유지한 채 이동만 함.
    if (detachArmRef.current.nodeId === node.id) {
      const incoming = edges.find((e) => e.target === node.id) ?? null;
      detachedEdgeRef.current = incoming;
      if (incoming) setEdges((eds) => eds.filter((e) => e.id !== incoming.id));
    } else {
      detachedEdgeRef.current = null;
    }

    setIsDraggingNode(true);
  }

  function handleNodeDrag(event: globalThis.MouseEvent | TouchEvent, node: FlowNode) {
    const start = dragInitialPositionsRef.current.get(node.id);
    if (start && dragDescendantsRef.current.length > 0) {
      const delta = { x: node.position.x - start.x, y: node.position.y - start.y };
      setNodes((nds) =>
        nds.map((n) => {
          if (!dragDescendantsRef.current.includes(n.id)) return n;
          const initial = dragInitialPositionsRef.current.get(n.id);
          if (!initial) return n;
          return { ...n, position: { x: initial.x + delta.x, y: initial.y + delta.y } };
        })
      );
    }
    const point = clientPointFromEvent(event);
    setOverTrash(pointerOverTrash(point.x, point.y));

    // 분리 모드일 때만 재부착 대상 미리보기(잉크 링) 표시
    if (detachedEdgeRef.current !== undefined && detachArmRef.current.nodeId === node.id) {
      const draggedNow = { ...node };
      const exclude = new Set([...dragDescendantsRef.current, node.id]);
      const nearest = findNearestAttachTarget(draggedNow, latestRef.current.nodes, exclude);
      setHoverAttachId(nearest?.node.id ?? null);
    } else if (hoverAttachId) {
      setHoverAttachId(null);
    }
  }

  function handleNodeDragStop(event: globalThis.MouseEvent | TouchEvent, node: FlowNode) {
    const point = clientPointFromEvent(event);
    const droppedOnTrash = pointerOverTrash(point.x, point.y);
    const wasDetached = detachedEdgeRef.current;
    const detachModeActive = detachArmRef.current.nodeId === node.id;
    const descendantsForCheck = [...dragDescendantsRef.current];

    setIsDraggingNode(false);
    setOverTrash(false);
    setHoverAttachId(null);
    dragDescendantsRef.current = [];
    dragInitialPositionsRef.current = new Map();
    detachedEdgeRef.current = null;
    // 이번 드래그에서 사용한 armed 플래그도 초기화
    detachArmRef.current.nodeId = null;
    if (detachArmRef.current.timer) {
      window.clearTimeout(detachArmRef.current.timer);
      detachArmRef.current.timer = null;
    }
    setArmedDetachId(null);

    if (droppedOnTrash) {
      if (dragSnapshotRef.current) {
        dragSnapshotRef.current = null;
      }
      deleteNode(node.id);
      return;
    }

    // 분리 모드가 아니었다면 트리 구조 유지된 채 이동만 완료 — 재부착 로직 스킵
    if (!detachModeActive) return;

    // 근처 노드가 있으면 그 노드에 자식으로 재부착 (원래 부모 자리로 돌아가도 자동 복원)
    const exclude = new Set([...descendantsForCheck, node.id]);
    const nearest = findNearestAttachTarget(node, latestRef.current.nodes, exclude);
    if (nearest) {
      // 원래 부모와 동일하면 원 엣지 그대로 복원, 아니면 새 엣지 생성
      if (wasDetached && wasDetached.source === nearest.node.id) {
        setEdges((eds) => (eds.some((e) => e.id === wasDetached.id) ? eds : [...eds, wasDetached]));
      } else {
        const kind = (nearest.node.type ?? "bookmark") as MindNodeKind;
        setEdges((eds) => [
          ...eds,
          {
            id: crypto.randomUUID(),
            source: nearest.node.id,
            target: node.id,
            type: edgeTypeForPair(kind, node.id),
          },
        ]);
      }
    }
    // 근처 노드가 없으면 부모와 완전히 분리된 상태로 남는다(orphan)
  }

  // 2초 이상 홀드 감지: 노드 위에서 pointerdown 되면 타이머 시작,
  // 2초 뒤에도 여전히 눌린 상태면 '분리 모드'로 arm.
  function handleMindmapPointerDown(e: React.PointerEvent) {
    const el = (e.target as HTMLElement).closest?.(".react-flow__node") as HTMLElement | null;
    if (!el) return;
    const id = el.getAttribute("data-id");
    if (!id) return;
    if (detachArmRef.current.timer) window.clearTimeout(detachArmRef.current.timer);
    detachArmRef.current.nodeId = null;
    setArmedDetachId(null);
    detachArmRef.current.timer = window.setTimeout(() => {
      detachArmRef.current.nodeId = id;
      setArmedDetachId(id);
    }, DETACH_HOLD_MS);
  }
  function cancelDetachArm() {
    if (detachArmRef.current.timer) {
      window.clearTimeout(detachArmRef.current.timer);
      detachArmRef.current.timer = null;
    }
    if (!isDraggingNode) {
      // 드래그 시작 전에 손을 뗀 경우에만 arm 초기화
      detachArmRef.current.nodeId = null;
      setArmedDetachId(null);
    }
  }

  const actions: MindMapActions = {
    updateNodeData,
    setNodeSize,
    saveUndo: () => pushHistory(snapshotNow()),
    startEdit,
    editingId,
    editingText,
    toggleCollapse,
    foldInfo,
    deleteNode,
    deleteEdge,
    clearSelection,
    nodeShapeClass: preset.nodeShapeClass,
  };

  const displayNodes =
    hoverAttachId || armedDetachId || hiddenIds.size
      ? nodes.map((n) => {
          if (hiddenIds.has(n.id)) return { ...n, hidden: true };
          if (n.id === hoverAttachId) return { ...n, className: "rf-attach-target" };
          if (n.id === armedDetachId) return { ...n, className: "rf-detach-armed" };
          return n;
        })
      : nodes;

  const displayEdges = useMemo(
    () =>
      edges.map((e) => {
        const hidden = hiddenIds.has(e.target) || hiddenIds.has(e.source);
        if (e.type === "tape") return hidden ? { ...e, hidden } : e;
        if (preset.handwritten) {
          return {
            ...e,
            hidden,
            type: "sketch",
            style: { strokeWidth: 2.6, stroke: "#3f3a33", ...(e.style ?? {}) },
          };
        }
        const color = branchColors?.get(e.target);
        if (color) return { ...e, hidden, style: { strokeWidth: 2.5, stroke: color } };
        return hidden ? { ...e, hidden } : e;
      }),
    [edges, hiddenIds, preset.handwritten, branchColors]
  );

  const selectedNodes = nodes.filter((n) => n.selected);
  const selectedNode = selectedNodes.length === 1 ? selectedNodes[0] : null;
  const editingNode = editingId ? nodes.find((n) => n.id === editingId) : undefined;
  const showActionBar =
    !!selectedNode && !editingId && !isDraggingNode && !styleOpen && !showOutline && !hiddenIds.has(selectedNode.id);

  const showQuick = view === "map" && !editingId && !showActionBar && !styleOpen && !isDraggingNode && !showOutline;
  const undoBottom = showActionBar && zen ? "bottom-24" : showQuick ? "bottom-[92px]" : "bottom-6";

  const toolBtn =
    "h-9 rounded-full border border-stone-300 bg-white/95 px-3 text-[13px] font-semibold text-stone-700 shadow-sm active:bg-stone-100";

  return (
    <MindMapContext.Provider value={actions}>
      <div
        className={`mm-canvas ${zen ? "fixed inset-0 z-[45]" : "relative h-full w-full overflow-hidden rounded-[var(--r-card)]"} border ${
          preset.handwritten
            ? "sketch-board sketch-theme border-stone-300"
            : "paper-texture border-stone-300"
        }`}
        ref={canvasRef}
        onPointerDown={handleMindmapPointerDown}
        onPointerUp={cancelDetachArm}
        onPointerLeave={cancelDetachArm}
        onPointerCancel={cancelDetachArm}
      >
        <div ref={toolbarRef} className="absolute left-4 right-14 top-4 z-[35] flex flex-col gap-1.5">
          <div className={`flex flex-wrap items-center gap-2 ${view === "list" ? "hidden" : ""}`}>
            <button
              onClick={() => handleAddClick("bookmark")}
              className="btn btn-sm btn-primary rounded-full"
            >
              + 노드 추가
            </button>
            <button
              onClick={() => handleAddClick("memo")}
              className="btn btn-sm rounded-full bg-amber-400 text-stone-900"
            >
              + 메모
            </button>
            <select
              value={preset.id}
              onChange={(e) => updateMindMap(bookId, { layoutPreset: e.target.value })}
              className="h-9 min-w-0 max-w-[150px] rounded-full border border-stone-300 bg-white/95 px-3 text-[13px] text-stone-700 shadow-sm"
              title="마인드맵 배치/모양 프리셋"
            >
              {mindMapPresets.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.label} · {p.description}
                </option>
              ))}
            </select>
          </div>
          <div className="flex flex-wrap items-center gap-1.5">
            <div className="seg bg-stone-200">
              {(
                [
                  ["map", "마인드맵"],
                  ["list", "리스트"],
                ] as const
              ).map(([k, l]) => (
                <button
                  key={k}
                  onClick={() => setView(k)}
                  aria-checked={view === k}
                  role="radio"
                >
                  {l}
                </button>
              ))}
            </div>
            <button onClick={() => setGlance(true)} className={toolBtn} title="책 전체를 한눈에">
              한눈에
            </button>
            <div className="relative">
              <button onClick={() => setChapterMenu((v) => !v)} className={toolBtn} title="장별로 묶고 접기">
                장별
              </button>
              {chapterMenu && (
                <div className="menu absolute right-0 top-10 z-40 w-52">
                  <button onClick={groupByChapter} className="!flex-col !items-start justify-center py-2">
                    장별로 묶기
                    <span className="block text-[11px] text-stone-400">흩어진 쪽수 노드를 장 아래로</span>
                  </button>
                  <button onClick={() => foldChapters(true)}>
                    모두 접기
                  </button>
                  <button onClick={() => foldChapters(false)}>
                    모두 펼치기
                  </button>
                </div>
              )}
            </div>
            <button onClick={() => tidy()} className={toolBtn} title="가지를 가지런히 자동 정렬">
              정렬
            </button>
            <button onClick={toggleZen} className={toolBtn} title="전체 화면으로 집중">
              {zen ? "닫기" : "전체화면"}
            </button>
            <button onClick={() => setShowHelp((v) => !v)} className={toolBtn} title="사용법">
              ?
            </button>
          </div>
          {showHelp && (
            <p className="note max-w-xs bg-white/95 text-stone-600 shadow-sm">
              노드를 누르면 아래에 <b>하위 추가 · 같은 단계 · 글 수정 · 꾸미기 · 사진 · 삭제</b>{" "}
              막대가 떠요 · 글은 키보드 위 넓은 창에서 쓰고, 아무것도 안 쓴 새 노드는 자동으로 지워져요 ·
              노드 옆 동그라미로 가지 접기 · 1.5초 꾹 눌렀다 끌면 가지에서 떼기 · 키보드: Tab=하위,
              Enter=같은 단계, Delete=삭제, Ctrl+Z=실행취소
            </p>
          )}
        </div>
        <ReactFlow
          nodes={displayNodes}
          edges={displayEdges}
          nodeTypes={nodeTypes}
          edgeTypes={edgeTypes}
          preventScrolling={false}
          defaultEdgeOptions={{
            type: preset.edgeType,
            style: preset.handwritten
              ? { strokeWidth: 2.6, stroke: "#3f3a33" }
              : { strokeWidth: "var(--mm-edge-width)", stroke: "var(--mm-edge)" },
          }}
          onNodesChange={onNodesChange}
          onEdgesChange={(changes) => {
            // 고르기만 해도 기록이 쌓이면 '실행취소'가 헛돌아서, 지울 때만 남긴다
            if (changes.some((c) => c.type === "remove")) pushHistory(snapshotNow());
            onEdgesChange(changes);
          }}
          onConnect={(connection: Connection) => {
            pushHistory(snapshotNow());
            setEdges((eds) =>
              addEdge(
                {
                  ...connection,
                  id: crypto.randomUUID(),
                  type: edgeTypeForPair(nodeKindOf(connection.source), connection.target),
                },
                eds
              )
            );
          }}
          onNodeClick={(_, node) => {
            if (editingRef.current && editingRef.current !== node.id) editPanelRef.current?.commit();
            selectNode(node.id);
          }}
          onPaneClick={() => {
            if (editingRef.current) editPanelRef.current?.commit();
          }}
          onNodeDragStart={handleNodeDragStart}
          onNodeDrag={handleNodeDrag}
          onNodeDragStop={handleNodeDragStop}
          onEdgeClick={handleEdgeClick}
          onDoubleClick={handlePaneDoubleClick}
          zoomOnDoubleClick={false}
          fitView
        >
          <Background />
          <Controls position="top-right" />
          <MiniMap style={showQuick ? { marginBottom: 92 } : undefined} />
        </ReactFlow>

        {view === "list" && noteModel && <NoteListView groups={noteModel.groups} onJump={jumpTo} topPad={toolH + 24} />}

        {showQuick && <QuickCaptureBar lastPage={lastPage} target={quickTarget} onAdd={quickAdd} />}

        {glance && noteModel && (
          <GlanceView title={noteModel.title} groups={noteModel.groups} onClose={() => setGlance(false)} onJump={jumpTo} />
        )}

        {showOutline && (
          <OutlinePanel rows={outlineRows()} onPick={focusNode} onClose={() => setShowOutline(false)} />
        )}

        {/* 좌측 하단: 실행취소/다시실행 물리 버튼 (Ctrl+Z / Ctrl+Shift+Z 보조) */}
        <button
          onClick={undo}
          className={`nodrag absolute ${undoBottom} left-6 z-20 flex h-12 w-12 items-center justify-center rounded-full border border-stone-400 bg-white text-xl text-stone-700 shadow-lg opacity-80 transition-opacity hover:opacity-100`}
          title="실행취소 (Ctrl+Z)"
        >
          ↩︎
        </button>
        <button
          onClick={redo}
          className={`nodrag absolute ${undoBottom} left-20 z-20 flex h-12 w-12 items-center justify-center rounded-full border border-stone-400 bg-white text-xl text-stone-700 shadow-lg opacity-80 transition-opacity hover:opacity-100`}
          title="다시실행 (Ctrl+Shift+Z)"
        >
          ↪︎
        </button>

        {/* 선택한 노드의 하단 막대 */}
        {showActionBar && selectedNode && (
          <NodeActionBar
            isMemo={selectedNode.type === "memo"}
            hasPhoto={!!selectedNode.data.photoUrl}
            onAddChild={() => addChild(selectedNode.id)}
            onAddSibling={() => addSibling(selectedNode.id)}
            onEdit={() => beginEdit(selectedNode)}
            onStyle={() => setStyleOpen(true)}
            onPhoto={() => pickPhoto(selectedNode.id)}
            onDelete={() => {
              deleteNode(selectedNode.id);
              showToast("노드를 삭제했어요");
            }}
          />
        )}

        {styleOpen && selectedNode && (
          <NodeStyleSheet
            data={selectedNode.data}
            isMemo={selectedNode.type === "memo"}
            onChange={(patch) => updateNodeData(selectedNode.id, patch)}
            onAutoSize={() => {
              pushHistory(snapshotNow());
              setNodes((nds) =>
                nds.map((n) =>
                  n.id === selectedNode.id
                    ? { ...n, width: undefined, height: undefined, data: { ...n.data, manualSize: false, manualHeight: false } }
                    : n
                )
              );
            }}
            onClose={() => setStyleOpen(false)}
          />
        )}

        {/* 키보드 위 글쓰기 창 — 키보드를 바로 띄우려고 항상 그려 둔다 */}
        <NodeEditPanel
          ref={editPanelRef}
          open={!!editingId}
          sessionKey={editSession}
          initialText={editingNode?.data.text ?? ""}
          isMemo={editingNode?.type === "memo"}
          onDone={(text) => finishEdit(text)}
          onNext={editNext}
          onDraft={setEditingText}
          onCancel={cancelEdit}
        />

        {/* 추가 · 삭제 직후 3초간 실행취소 */}
        {toast && (
          <div
            key={toast.key}
            role="status"
            className="mm-toast nodrag fixed left-1/2 z-[57] flex -translate-x-1/2 items-center gap-3 whitespace-nowrap rounded-full bg-stone-900/90 py-2 pl-4 pr-2 text-sm text-white shadow-lg"
            style={{ top: "calc(14px + env(safe-area-inset-top, 0px))" }}
          >
            <span>{toast.text}</span>
            {toast.undo ? (
              <button onClick={undoFromToast} className="h-8 rounded-full bg-white/15 px-3 font-semibold text-emerald-300">
                실행취소
              </button>
            ) : (
              <span className="w-2" />
            )}
          </div>
        )}

        <input
          ref={photoInputRef}
          type="file"
          accept="image/*"
          className="hidden"
          onChange={(e) => {
            const f = e.target.files?.[0];
            if (f) void handlePhoto(f);
            e.target.value = "";
          }}
        />

        {/* 하단 중앙 쓰레기통: 노드를 여기로 끌어다 놓으면 삭제 */}
        {isDraggingNode && (
          <div
            ref={trashRef}
            style={{
              position: "fixed",
              left: "50%",
              bottom: 28,
              transform: "translateX(-50%)",
            }}
            className={`pointer-events-none z-30 flex h-20 w-20 items-center justify-center rounded-full border-2 text-3xl shadow-xl transition-all ${
              overTrash
                ? "scale-110 border-red-600 bg-red-100 opacity-100"
                : "border-stone-400 bg-white/95 opacity-90"
            }`}
          >
            🗑
          </div>
        )}
      </div>
    </MindMapContext.Provider>
  );
}

export default function MindMapEditor(props: MindMapEditorProps) {
  return (
    <ReactFlowProvider>
      <MindMapCanvas {...props} />
    </ReactFlowProvider>
  );
}
