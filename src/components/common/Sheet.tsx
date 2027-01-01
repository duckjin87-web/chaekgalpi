import { useEffect, type ReactNode } from "react";

/** 아래에서 올라오는 창 — 책 추가 · 정보 수정처럼 입력이 많은 화면에 쓴다. 단추는 아래에 고정. */
export default function Sheet({
  title,
  sub,
  onClose,
  children,
  footer,
}: {
  title: string;
  sub?: string;
  onClose: () => void;
  children: ReactNode;
  footer?: ReactNode;
}) {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);
  return (
    <div className="sheet-backdrop fixed inset-0 z-[60] flex items-end justify-center bg-black/40">
      <div role="dialog" aria-modal="true" aria-label={title} className="sheet flex max-h-[92dvh] w-full max-w-md flex-col bg-white pt-3 text-stone-800 shadow-2xl">
        <div className="sheet-grip" />
        <div className="flex items-center gap-2 px-5 pb-2">
          <div className="min-w-0 flex-1">
            <h2 className="text-[18px] font-bold text-stone-900">{title}</h2>
            {sub && <p className="truncate text-[13px] text-stone-500">{sub}</p>}
          </div>
          <button onClick={onClose} aria-label="닫기" className="btn-icon -mr-2 text-lg">
            ✕
          </button>
        </div>
        <div className="min-h-0 flex-1 space-y-3.5 overflow-y-auto overscroll-contain px-5 pb-4 pt-1">{children}</div>
        {footer && (
          <div className="flex flex-none gap-2 border-t border-stone-200 px-5 pt-3" style={{ paddingBottom: "calc(12px + env(safe-area-inset-bottom, 0px))" }}>
            {footer}
          </div>
        )}
      </div>
    </div>
  );
}
