import { useState, type ReactNode } from "react";

/** 04 카드 펼치기 — 툭 나타나지 않고 높이가 부드럽게 열리고 닫힌다 */
export function Smooth({ open, children }: { open: boolean; children: ReactNode }) {
  return (
    <div
      className="grid transition-[grid-template-rows,opacity,visibility] duration-300 ease-[cubic-bezier(.2,.8,.2,1)]"
      style={{ gridTemplateRows: open ? "1fr" : "0fr", opacity: open ? 1 : 0, visibility: open ? "visible" : "hidden" }}
      aria-hidden={!open}
    >
      <div className="min-h-0 overflow-hidden">{children}</div>
    </div>
  );
}

/** 제목을 눌러 여닫는 카드 (기존 <details> 대신) */
export default function Collapse({
  title,
  children,
  className = "",
  defaultOpen = false,
}: {
  title: ReactNode;
  children: ReactNode;
  className?: string;
  defaultOpen?: boolean;
}) {
  const [open, setOpen] = useState(defaultOpen);
  return (
    <div className={className}>
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        aria-expanded={open}
        className="card-title flex w-full items-center justify-between text-left"
      >
        {title}
        <span className={`transition-transform duration-300 ${open ? "rotate-180" : ""}`}>▾</span>
      </button>
      <Smooth open={open}>
        <div className="pt-2">{children}</div>
      </Smooth>
    </div>
  );
}
