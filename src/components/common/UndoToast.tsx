import { useLocation } from "react-router-dom";
import { useUndoStore } from "../../store/useUndoStore";

const TAB_ROUTES = ["/", "/wish", "/recover"];

/** 화면 아래 '○○ 삭제됨 · 되돌리기' */
export default function UndoToast() {
  const item = useUndoStore((s) => s.item);
  const clear = useUndoStore((s) => s.clear);
  const { pathname } = useLocation();
  const bottom = TAB_ROUTES.includes(pathname) ? 150 : 24;
  return (
    <div
      role="status"
      className="pointer-events-none fixed inset-x-3 z-[75] flex justify-center"
      style={{ bottom: `calc(env(safe-area-inset-bottom) + ${bottom}px)` }}
    >
      <div
        key={item?.id}
        className="flex w-full max-w-md items-center justify-between gap-3 rounded-2xl bg-stone-900/95 min-h-[52px] py-2 pl-4 pr-2 text-[14px] text-white shadow-xl transition-[transform,opacity] duration-300 ease-[cubic-bezier(.3,1.3,.5,1)]"
        style={{ transform: item ? "none" : "translateY(140%)", opacity: item ? 1 : 0, pointerEvents: item ? "auto" : "none", visibility: item ? "visible" : "hidden", transitionProperty: "transform, opacity, visibility" }}
        aria-hidden={!item}
      >
        <span className="line-clamp-3 py-1 leading-snug">{item?.text}</span>
        {item?.undo && <button
          onClick={() => {
            item.undo?.();
            clear();
          }}
          className="h-9 flex-none rounded-xl px-3 font-bold text-amber-300 active:bg-white/10"
        >
          되돌리기
        </button>}
      </div>
    </div>
  );
}
