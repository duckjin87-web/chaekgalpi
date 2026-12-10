import { useEffect, useRef } from "react";

interface Props {
  value: number;
  max: number;
  onChange: (v: number) => void;
  /** 숫자 뒤 단위 (쪽 · %) */
  unit?: string;
}

const ITEM = 44;
const VISIBLE = 5;

/** 돌려서 맞추는 숫자 휠 (iOS 피커처럼 가운데 줄이 선택값) */
export default function PageWheel({ value, max, onChange, unit = "" }: Props) {
  const ref = useRef<HTMLDivElement>(null);
  const settle = useRef<number>();
  const count = Math.max(1, max + 1);

  // 처음 열 때 현재 값 위치로
  useEffect(() => {
    if (ref.current) ref.current.scrollTop = value * ITEM;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  function onScroll() {
    const el = ref.current;
    if (!el) return;
    const v = Math.max(0, Math.min(max, Math.round(el.scrollTop / ITEM)));
    if (v !== valueRef.current) {
      valueRef.current = v;
      onChange(v);
      navigator.vibrate?.(5);
    }
    window.clearTimeout(settle.current);
    settle.current = window.setTimeout(() => {
      el.scrollTo({ top: v * ITEM, behavior: "smooth" });
    }, 120);
  }

  // 버튼으로 옮길 때는 바로 이동 (부드러운 스크롤 중간값이 끼어들지 않게)
  const valueRef = useRef(value);
  valueRef.current = value;
  function jump(d: number) {
    const v = Math.max(0, Math.min(max, valueRef.current + d));
    valueRef.current = v;
    onChange(v);
    if (ref.current) ref.current.scrollTop = v * ITEM;
  }

  // 화면에 보이는 근처만 그려서 수천 쪽이어도 가볍게
  const start = Math.max(0, value - 30);
  const end = Math.min(count, value + 31);

  return (
    <div className="flex items-center gap-3">
      <div className="flex flex-col gap-1.5">
        {[-10, -1].map((d) => (
          <button key={d} onClick={() => jump(d)} className="h-9 w-12 rounded-lg border border-stone-300 text-[13px] font-semibold text-stone-600 active:bg-stone-200">
            {d}
          </button>
        ))}
      </div>
      <div className="relative flex-1" style={{ height: ITEM * VISIBLE }}>
        {/* 가운데 선택 줄 */}
        <div className="pointer-events-none absolute inset-x-0 rounded-xl bg-emerald-600/10 ring-1 ring-emerald-600/40" style={{ top: ITEM * 2, height: ITEM }} />
        <div
          ref={ref}
          onScroll={onScroll}
          className="relative h-full snap-y snap-mandatory overflow-y-scroll overscroll-contain [scrollbar-width:none] [&::-webkit-scrollbar]:hidden"
          style={{
            paddingBlock: ITEM * 2,
            maskImage: "linear-gradient(transparent, #000 30%, #000 70%, transparent)",
            WebkitMaskImage: "linear-gradient(transparent, #000 30%, #000 70%, transparent)",
          }}
          aria-label="쪽수 고르기"
          role="listbox"
        >
          <div style={{ height: start * ITEM }} />
          {Array.from({ length: end - start }, (_, i) => {
            const v = start + i;
            const d = Math.abs(v - value);
            return (
              <div
                key={v}
                role="option"
                aria-selected={v === value}
                onClick={() => jump(v - value)}
                className="flex snap-center items-center justify-center whitespace-nowrap tabular-nums text-ink"
                style={{ height: ITEM, fontSize: d === 0 ? 26 : 20, fontWeight: d === 0 ? 800 : 500, opacity: d === 0 ? 1 : d === 1 ? 0.55 : 0.3 }}
              >
                {v}
                {d === 0 && unit ? <span className="ml-1 text-[14px] font-semibold text-stone-500">{unit}</span> : null}
              </div>
            );
          })}
          <div style={{ height: (count - end) * ITEM }} />
        </div>
      </div>
      <div className="flex flex-col gap-1.5">
        {[10, 1].map((d) => (
          <button key={d} onClick={() => jump(d)} className="h-9 w-12 rounded-lg border border-stone-300 text-[13px] font-semibold text-stone-600 active:bg-stone-200">
            +{d}
          </button>
        ))}
      </div>
    </div>
  );
}
