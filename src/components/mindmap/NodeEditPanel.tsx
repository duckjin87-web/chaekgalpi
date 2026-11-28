import { forwardRef, useEffect, useImperativeHandle, useRef, useState } from "react";

export interface NodeEditPanelHandle {
  /** 버튼을 누른 그 순간에 호출해야 휴대폰 키보드가 올라온다 (iOS는 터치 직후의 포커스만 허용) */
  focusNow: () => void;
  /** 지금 쓴 글로 마무리 (빈 곳을 눌렀을 때) */
  commit: () => void;
}

interface NodeEditPanelProps {
  open: boolean;
  /** 편집을 시작할 때의 글 */
  initialText: string;
  /** 바뀔 때마다 입력창을 initialText로 다시 채운다 */
  sessionKey: string | null;
  isMemo: boolean;
  onDone: (text: string) => void;
  /** 지금 글을 저장하고 같은 단계 노드를 바로 이어서 만든다 */
  onNext: (text: string) => void;
  onCancel: () => void;
  /** 입력할 때마다 — 노드에 바로 보여준다 */
  onDraft: (text: string) => void;
}

/**
 * 노드 글쓰기 창 — 키보드 바로 위에 붙는 넓은 입력창.
 * 노드 안의 작은 칸 대신 화면 폭 전체를 쓰고, 글씨도 크게(16px, iOS 확대 방지) 보여준다.
 * 키보드를 확실히 띄우려고 항상 그려 두고, 닫혀 있을 때는 화면 아래로 숨긴다.
 */
const NodeEditPanel = forwardRef<NodeEditPanelHandle, NodeEditPanelProps>(function NodeEditPanel(
  { open, initialText, sessionKey, isMemo, onDone, onNext, onCancel, onDraft },
  ref
) {
  const [draft, setDraft] = useState(initialText);
  const draftRef = useRef(draft);
  draftRef.current = draft;
  const [keyboard, setKeyboard] = useState(0);
  const taRef = useRef<HTMLTextAreaElement>(null);
  const panelRef = useRef<HTMLDivElement>(null);

  useImperativeHandle(ref, () => ({
    focusNow: () => taRef.current?.focus({ preventScroll: true }),
    commit: () => onDone(draftRef.current),
  }));

  useEffect(() => {
    if (!sessionKey) return;
    setDraft(initialText);
    requestAnimationFrame(() => {
      const ta = taRef.current;
      if (!ta) return;
      if (document.activeElement !== ta) ta.focus({ preventScroll: true });
      const end = ta.value.length;
      ta.setSelectionRange(end, end);
      fitHeight(ta);
      ta.scrollTop = 0;
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [sessionKey]);

  // 키보드 높이만큼 창을 올린다 (fixed 요소는 키보드 뒤에 가려지기 때문)
  useEffect(() => {
    const vv = window.visualViewport;
    if (!vv) return;
    const update = () => setKeyboard(Math.max(0, window.innerHeight - vv.height - vv.offsetTop));
    update();
    vv.addEventListener("resize", update);
    vv.addEventListener("scroll", update);
    return () => {
      vv.removeEventListener("resize", update);
      vv.removeEventListener("scroll", update);
    };
  }, []);

  function fitHeight(ta: HTMLTextAreaElement) {
    ta.style.height = "auto";
    ta.style.height = `${Math.min(ta.scrollHeight, window.innerHeight * 0.32)}px`;
  }

  function insertNewline() {
    const ta = taRef.current;
    if (!ta) return;
    const start = ta.selectionStart ?? draft.length;
    const end = ta.selectionEnd ?? draft.length;
    const next = draft.slice(0, start) + "\n" + draft.slice(end);
    setDraft(next);
    onDraft(next);
    requestAnimationFrame(() => {
      ta.focus({ preventScroll: true });
      ta.selectionStart = ta.selectionEnd = start + 1;
      fitHeight(ta);
    });
  }

  // 버튼을 눌러도 입력창 포커스(=키보드)가 유지되도록
  const keepFocus = (e: React.PointerEvent | React.MouseEvent) => e.preventDefault();

  return (
    <div
      ref={panelRef}
      className="node-edit-panel nodrag nopan nowheel fixed inset-x-0 z-[55] border-t border-stone-200 bg-white px-3 pt-2.5 shadow-[0_-8px_24px_rgba(0,0,0,0.12)] transition-transform duration-200"
      style={{
        bottom: keyboard,
        paddingBottom: keyboard > 0 ? 8 : "calc(10px + env(safe-area-inset-bottom, 0px))",
        transform: open ? "translateY(0)" : "translateY(140%)",
        pointerEvents: open ? "auto" : "none",
      }}
      aria-hidden={!open}
    >
      <label htmlFor="node-edit-text" className="sr-only">
        {isMemo ? "메모 내용" : "노드 내용"}
      </label>
      <textarea
        id="node-edit-text"
        ref={taRef}
        rows={2}
        value={draft}
        tabIndex={open ? 0 : -1}
        placeholder={isMemo ? "메모를 입력하세요" : "생각을 적어 보세요"}
        className="block w-full resize-none rounded-xl border-0 bg-stone-100 px-3 py-2.5 text-base leading-snug text-stone-900 outline-none"
        onChange={(e) => {
          setDraft(e.target.value);
          onDraft(e.target.value);
          fitHeight(e.target);
        }}
        onBlur={(e) => {
          if (!open) return;
          // 창 안의 버튼으로 옮겨간 경우는 그대로 둔다
          const next = e.relatedTarget as HTMLElement | null;
          if (next && panelRef.current?.contains(next)) return;
          onDone(draft);
        }}
        onKeyDown={(e) => {
          if (e.key === "Enter" && (e.metaKey || e.ctrlKey)) {
            e.preventDefault();
            onDone(draft);
          } else if (e.key === "Escape") {
            e.preventDefault();
            onCancel();
          }
        }}
      />
      <div className="mt-2 flex items-center gap-2">
        <button
          type="button"
          tabIndex={open ? 0 : -1}
          onPointerDown={keepFocus}
          onMouseDown={keepFocus}
          onClick={insertNewline}
          className="h-11 rounded-xl px-3 text-sm font-medium text-stone-600 active:bg-stone-100"
        >
          ↵ 줄바꿈
        </button>
        <span className="flex-1" />
        {!isMemo && (
          <button
            type="button"
            tabIndex={open ? 0 : -1}
            onPointerDown={keepFocus}
            onMouseDown={keepFocus}
            onClick={() => onNext(draft)}
            className="h-11 rounded-xl border border-stone-300 px-3.5 text-sm font-semibold text-stone-700 active:bg-stone-100"
          >
            다음 노드
          </button>
        )}
        <button
          type="button"
          tabIndex={open ? 0 : -1}
          onPointerDown={keepFocus}
          onMouseDown={keepFocus}
          onClick={() => onDone(draft)}
          className="h-11 rounded-xl bg-emerald-700 px-5 text-sm font-semibold text-white active:opacity-80"
        >
          완료
        </button>
      </div>
    </div>
  );
});

export default NodeEditPanel;
