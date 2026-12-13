import { useEffect, useRef, useState } from "react";

interface Props {
  value: number;
  max: number;
  onChange: (v: number) => void;
  /** 큰 숫자 뒤 단위 (쪽 · %) */
  unit?: string;
  /** 큰 숫자 아래 작은 줄 — 종이책은 %, 전자책은 쪽 */
  sub?: (v: number) => string | undefined;
  /** 원형 진행 표시 (0~100). 없으면 원을 그리지 않음 */
  ringPct?: (v: number) => number | undefined;
  /** 원 가운데 글자 */
  ringLabel?: (v: number) => string;
}

const ITEM = 56;
const VISIBLE = 5;
const R = 30;
const C = 2 * Math.PI * R;

/**
 * 돌려서 맞추는 숫자 휠 — 원통처럼 위아래가 기울어 보이고,
 * 스크롤하는 동안 화면 위치를 그대로 따라 그려서 부드럽게 넘어간다.
 */
export default function PageWheel({ value, max, onChange, unit = "", sub, ringPct, ringLabel }: Props) {
  const ref = useRef<HTMLDivElement>(null);
  const valueRef = useRef(value);
  const frame = useRef(0);
  // 버튼으로 굴리는 중이면 목표 칸 — 그 사이 지나가는 값은 확정하지 않는다
  const targetRef = useRef<number | null>(null);
  // 지금 스크롤 위치(소수점 칸 단위) — 기울기 · 투명도 계산용
  const [pos, setPos] = useState(value);
  const count = Math.max(1, max + 1);

  useEffect(() => {
    if (ref.current) ref.current.scrollTop = value * ITEM;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  function onScroll() {
    cancelAnimationFrame(frame.current);
    frame.current = requestAnimationFrame(() => {
      const el = ref.current;
      if (!el) return;
      const p = el.scrollTop / ITEM;
      setPos(p);
      if (targetRef.current !== null) {
        if (Math.abs(p - targetRef.current) < 0.05) targetRef.current = null;
        return;
      }
      const v = Math.max(0, Math.min(max, Math.round(p)));
      if (v !== valueRef.current) {
        valueRef.current = v;
        onChange(v);
        navigator.vibrate?.(4);
      }
    });
  }

  // 버튼으로 옮길 때는 부드럽게 굴러가게 (값은 바로 확정)
  function jump(d: number) {
    const v = Math.max(0, Math.min(max, (targetRef.current ?? valueRef.current) + d));
    valueRef.current = v;
    targetRef.current = v;
    onChange(v);
    ref.current?.scrollTo({ top: v * ITEM, behavior: "smooth" });
    // 혹시 정확히 멈추지 않아도 잠시 뒤에는 다시 손 스크롤을 따른다
    window.setTimeout(() => {
      if (targetRef.current === v) targetRef.current = null;
    }, 900);
  }

  const center = Math.round(pos);
  const start = Math.max(0, Math.min(center, value) - 12);
  const end = Math.min(count, Math.max(center, value) + 13);
  const pct = ringPct?.(value);

  return (
    <div className="flex flex-col gap-3">
      <div className="flex items-center gap-3">
        {/* 돌아가는 원형 진행 표시 */}
        {pct !== undefined && (
          <div className="relative grid h-[76px] w-[76px] flex-none place-items-center" aria-hidden="true">
            <svg width="76" height="76" viewBox="0 0 76 76" className="-rotate-90">
              <circle cx="38" cy="38" r={R} fill="none" stroke="rgb(var(--accent-600) / 0.15)" strokeWidth="7" />
              <circle
                cx="38"
                cy="38"
                r={R}
                fill="none"
                stroke="rgb(var(--accent-600))"
                strokeWidth="7"
                strokeLinecap="round"
                strokeDasharray={C}
                strokeDashoffset={C * (1 - Math.min(100, Math.max(0, pct)) / 100)}
                style={{ transition: "stroke-dashoffset .35s cubic-bezier(.2,.8,.2,1)" }}
              />
            </svg>
            {/* 넘길 때마다 살짝 도는 점 */}
            <span
              className="absolute inset-0 rounded-full"
              style={{ transform: `rotate(${(Math.min(100, Math.max(0, pct)) / 100) * 360}deg)`, transition: "transform .35s cubic-bezier(.2,.8,.2,1)" }}
            >
              <span className="absolute left-1/2 top-[4px] h-[9px] w-[9px] -translate-x-1/2 rounded-full bg-white shadow ring-2 ring-emerald-600" />
            </span>
            <span className="absolute text-[13px] font-extrabold tabular-nums text-ink">{ringLabel?.(value) ?? `${Math.round(pct)}%`}</span>
          </div>
        )}

        {/* 원통 휠 */}
        <div className="relative flex-1" style={{ height: ITEM * VISIBLE, perspective: 600 }}>
          <div
            className="pointer-events-none absolute inset-x-0 rounded-xl bg-emerald-600/10 ring-1 ring-emerald-600/40"
            style={{ top: ITEM * 2, height: ITEM }}
          />
          <div
            ref={ref}
            onScroll={onScroll}
            // 손으로 잡으면 버튼 굴리기는 멈추고 손가락을 따른다
            onTouchStart={() => (targetRef.current = null)}
            onPointerDown={() => (targetRef.current = null)}
            className="relative h-full snap-y snap-mandatory overflow-y-scroll overscroll-contain [scrollbar-width:none] [&::-webkit-scrollbar]:hidden"
            style={{
              paddingBlock: ITEM * 2,
              maskImage: "linear-gradient(transparent, #000 28%, #000 72%, transparent)",
              WebkitMaskImage: "linear-gradient(transparent, #000 28%, #000 72%, transparent)",
            }}
            aria-label="쪽수 고르기"
            role="listbox"
          >
            <div style={{ height: start * ITEM }} />
            {Array.from({ length: end - start }, (_, i) => {
              const v = start + i;
              const d = v - pos; // 가운데에서 얼마나 떨어졌나 (소수)
              const ad = Math.min(3, Math.abs(d));
              const s = sub?.(v);
              const on = v === value;
              return (
                <div
                  key={v}
                  role="option"
                  aria-selected={on}
                  onClick={() => jump(v - valueRef.current)}
                  className="flex snap-center flex-col items-center justify-center whitespace-nowrap leading-none text-ink"
                  style={{
                    height: ITEM,
                    transform: `rotateX(${-d * 20}deg) scale(${1 - ad * 0.08})`,
                    opacity: 1 - ad * 0.28,
                    willChange: "transform",
                  }}
                >
                  <span className="tabular-nums" style={{ fontSize: on ? 26 : 21, fontWeight: on ? 800 : 500 }}>
                    {v}
                    {on && unit ? <span className="ml-1 text-[14px] font-semibold text-stone-500">{unit}</span> : null}
                  </span>
                  {s && <span className={`mt-1 tabular-nums ${on ? "text-[12px] font-semibold text-emerald-700" : "text-[10px] text-stone-400"}`}>{s}</span>}
                </div>
              );
            })}
            <div style={{ height: (count - end) * ITEM }} />
          </div>
        </div>
      </div>

      <div className="grid grid-cols-4 gap-2">
        {[-10, -1, 1, 10].map((d) => (
          <button
            key={d}
            onClick={() => jump(d)}
            className="h-9 rounded-lg border border-stone-300 text-[13px] font-semibold text-stone-600 active:bg-stone-200"
          >
            {d > 0 ? `+${d}` : d}
          </button>
        ))}
      </div>
    </div>
  );
}
