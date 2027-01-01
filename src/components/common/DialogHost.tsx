import { useEffect, useRef, useState } from "react";
import { useDialogStore } from "../../store/useDialogStore";

/** 앱 어디서나 같은 모양으로 뜨는 물음 창 (confirmDialog · promptNumber) */
export default function DialogHost() {
  const item = useDialogStore((s) => s.item);
  const answer = useDialogStore((s) => s.answer);
  const [value, setValue] = useState("");
  const okRef = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    if (!item) return;
    setValue(item.input?.value ?? "");
    if (!item.input) okRef.current?.focus({ preventScroll: true });
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && answer(null);
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [item, answer]);

  if (!item) return null;
  return (
    <div className="sheet-backdrop fixed inset-0 z-[95] grid place-items-center bg-black/40 px-8" onClick={() => answer(null)}>
      <form
        role="alertdialog"
        aria-modal="true"
        aria-labelledby="dialog-title"
        className="dialog w-full max-w-xs p-5 text-center"
        onClick={(e) => e.stopPropagation()}
        onSubmit={(e) => {
          e.preventDefault();
          answer(value);
        }}
      >
        <h2 id="dialog-title" className="text-[17px] font-bold text-stone-900">
          {item.title}
        </h2>
        {item.body && <p className="mt-1.5 whitespace-pre-line text-[13px] leading-relaxed text-stone-500">{item.body}</p>}
        {item.input && (
          <label className="mt-3 flex items-center justify-center gap-2 text-[15px] text-stone-600">
            <input
              autoFocus
              inputMode="numeric"
              aria-label={item.title}
              value={value}
              onChange={(e) => setValue(e.target.value.replace(/\D/g, ""))}
              className="field w-24 text-center text-[17px] font-bold"
            />
            {item.input.unit}
          </label>
        )}
        <div className="mt-4 flex gap-2">
          <button type="button" onClick={() => answer(null)} className="btn btn-secondary flex-1">
            {item.cancel ?? "취소"}
          </button>
          <button ref={okRef} type="submit" className={`btn flex-1 ${item.danger ? "btn-danger" : "btn-primary"}`}>
            {item.ok ?? "확인"}
          </button>
        </div>
      </form>
    </div>
  );
}
