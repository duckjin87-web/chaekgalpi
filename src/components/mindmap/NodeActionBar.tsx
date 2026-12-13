interface NodeActionBarProps {
  isMemo: boolean;
  hasPhoto: boolean;
  onAddChild: () => void;
  onAddSibling: () => void;
  onEdit: () => void;
  onStyle: () => void;
  onPhoto: () => void;
  onDelete: () => void;
}

const icon = {
  child: <path d="M5 5v6a3 3 0 0 0 3 3h5M13 10.5l3.5 3.5-3.5 3.5M19 14h0" />,
  // 같은 단계 = 바로 아래에 나란히 하나 더 → 아래 화살표
  sibling: <path d="M6 4.5h12M12 8v11.5M7 14.5l5 5 5-5" />,
  edit: <path d="M4 20h4L19 9l-4-4L4 16zM13.5 6.5l4 4" />,
  style: (
    <>
      <path d="M12 3a9 9 0 1 0 0 18c1.2 0 1.8-.9 1.8-1.8 0-1.4-1-1.7-1-2.7 0-.8.7-1.5 1.6-1.5H16a5 5 0 0 0 5-5c0-3.9-4-7-9-7z" />
      <circle cx="7.5" cy="11" r="1" />
      <circle cx="11" cy="7" r="1" />
    </>
  ),
  photo: (
    <>
      <rect x="3" y="6" width="18" height="14" rx="3" />
      <circle cx="12" cy="13" r="3.5" />
      <path d="M9 6l1.5-2h3L15 6" />
    </>
  ),
  delete: <path d="M5 7h14M10 7V4.5h4V7M7 7l1 13h8l1-13M10.5 11v5M13.5 11v5" />,
};

/**
 * 노드를 선택하면 화면 아래에 뜨는 큰 버튼 막대.
 * 노드 위의 작은 버튼을 없애 잘못 눌러 노드가 생기는 일을 막는다.
 */
export default function NodeActionBar(props: NodeActionBarProps) {
  const items: { key: keyof typeof icon; label: string; onClick: () => void }[] = [
    { key: "child", label: "하위 추가", onClick: props.onAddChild },
    ...(props.isMemo ? [] : [{ key: "sibling" as const, label: "같은 단계", onClick: props.onAddSibling }]),
    { key: "edit", label: "글 수정", onClick: props.onEdit },
    { key: "style", label: "꾸미기", onClick: props.onStyle },
    { key: "photo", label: props.hasPhoto ? "사진 변경" : "사진", onClick: props.onPhoto },
    { key: "delete", label: "삭제", onClick: props.onDelete },
  ];

  return (
    <div
      className="node-action-bar nodrag nopan fixed inset-x-2 z-[50] mx-auto flex max-w-lg rounded-2xl border border-stone-200 bg-white/95 p-1 shadow-[0_8px_30px_rgba(0,0,0,0.18)] backdrop-blur"
      style={{ bottom: "calc(10px + env(safe-area-inset-bottom, 0px))" }}
      role="toolbar"
      aria-label="선택한 노드"
      onPointerDown={(e) => e.stopPropagation()}
    >
      {items.map((it) => (
        <button
          key={it.key}
          type="button"
          onClick={it.onClick}
          className={`flex min-h-[52px] flex-1 flex-col items-center justify-center gap-0.5 rounded-xl text-[11px] font-medium active:bg-stone-100 ${
            it.key === "delete" ? "text-red-600" : it.key === "edit" ? "text-emerald-700" : "text-stone-700"
          }`}
        >
          <svg
            aria-hidden="true"
            width="22"
            height="22"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth="1.8"
            strokeLinecap="round"
            strokeLinejoin="round"
          >
            {icon[it.key]}
          </svg>
          {it.label}
        </button>
      ))}
    </div>
  );
}
