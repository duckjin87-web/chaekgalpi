import { useEffect, useRef, useState } from "react";

interface Props {
  value: number;
  max: number;
  onChange: (v: number) => void;
  /** 원통에 적힐 글 — 예: "80 p (20%)" */
  label: (v: number) => string;
  /** 원형 진행 표시 (0~100). 없으면 원을 그리지 않음 */
  ringPct?: (v: number) => number | undefined;
  /** 원 가운데 글자 */
  ringLabel?: (v: number) => string;
}

const ITEM = 36; // 한 칸 높이(px)
const STEP = 20; // 칸 사이 각도(도)
const RADIUS = Math.round(ITEM / 2 / Math.tan(((STEP / 2) * Math.PI) / 180)); // 원통 반지름
const HEIGHT = 196;
const R = 30;
const C = 2 * Math.PI * R;

/**
 * 작은 원통(드럼)에 쪽수가 둘러 적혀 있고, 손가락으로 위아래로 밀면 원통이 돌아간다.
 * 투명한 스크롤 층이 손가락을 받고, 그 위치만큼 원통을 3D 로 회전시켜 그린다.
 */
export default function PageWheel({ value, max, onChange, label, ringPct, ringLabel }: Props) {
  const ref = useRef<HTMLDivElement>(null);
  const valueRef = useRef(value);
  const frame = useRef(0);
  const settle = useRef<number>();
  const targetRef = useRef<number | null>(null);
  const [pos, setPos] = useState(value);

  useEffect(() => {
    if (ref.current) ref.current.scrollTop = value * ITEM;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  function onScroll() {
    cancelAnimationFrame(frame.current);
    frame.current = requestAnimationFrame(() => {
      const el = ref.current;
      if (!el) return;
      const p = Math.max(0, Math.min(max, el.scrollTop / ITEM));
      setPos(p);
      if (targetRef.current !== null) {
        if (Math.abs(p - targetRef.current) < 0.05) targetRef.current = null;
        return;
      }
      const v = Math.round(p);
      if (v !== valueRef.current) {
        valueRef.current = v;
        onChange(v);
        navigator.vibrate?.(3);
      }
      // 손을 떼고 멈추면 가장 가까운 칸에 딱 맞춘다
      window.clearTimeout(settle.current);
      settle.current = window.setTimeout(() => {
        if (targetRef.current === null && Math.abs(el.scrollTop - v * ITEM) > 0.5) {
          el.scrollTo({ top: v * ITEM, behavior: "smooth" });
        }
      }, 110);
    });
  }

  function jump(d: number) {
    const v = Math.max(0, Math.min(max, (targetRef.current ?? valueRef.current) + d));
    valueRef.current = v;
    targetRef.current = v;
    onChange(v);
    ref.current?.scrollTo({ top: v * ITEM, behavior: "smooth" });
    window.setTimeout(() => {
      if (targetRef.current === v) targetRef.current = null;
    }, 900);
  }

  // 앞면에서 보이는 칸만 그린다 (뒤로 돌아간 칸은 생략)
  const span = Math.floor(80 / STEP);
  const from = Math.max(0, Math.floor(pos) - span);
  const to = Math.min(max, Math.ceil(pos) + span);
  const pct = ringPct?.(value);

  return (
    <div className="flex flex-col gap-3">
      <div className="flex items-center gap-4">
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
            <span
              className="absolute inset-0 rounded-full"
              style={{ transform: `rotate(${(Math.min(100, Math.max(0, pct)) / 100) * 360}deg)`, transition: "transform .35s cubic-bezier(.2,.8,.2,1)" }}
            >
              <span className="absolute left-1/2 top-[4px] h-[9px] w-[9px] -translate-x-1/2 rounded-full bg-white shadow ring-2 ring-emerald-600" />
            </span>
            <span className="absolute text-[13px] font-extrabold tabular-nums text-ink">{ringLabel?.(value) ?? `${Math.round(pct)}%`}</span>
          </div>
        )}

        {/* 원통 */}
        <div
          className="relative flex-1 overflow-hidden rounded-2xl"
          style={{
            height: HEIGHT,
            perspective: 700,
            background: "linear-gradient(rgba(0,0,0,.10), rgba(0,0,0,0) 30%, rgba(0,0,0,0) 70%, rgba(0,0,0,.10))",
          }}
        >
          {/* 가운데 선택 띠 */}
          <div
            className="pointer-events-none absolute inset-x-2 z-10 rounded-lg border-y-2 border-emerald-600/60 bg-emerald-600/10"
            style={{ top: HEIGHT / 2 - ITEM / 2, height: ITEM }}
          />
          <div className="pointer-events-none absolute inset-0" style={{ transformStyle: "preserve-3d" }}>
            <div
              className="absolute left-0 right-0"
              style={{
                top: HEIGHT / 2,
                transformStyle: "preserve-3d",
                transform: `translateZ(${-RADIUS}px) rotateX(${pos * STEP}deg)`,
              }}
            >
              {Array.from({ length: Math.max(0, to - from + 1) }, (_, i) => {
                const v = from + i;
                const near = Math.abs(v - pos) < 0.5;
                return (
                  <div
                    key={v}
                    className="absolute inset-x-0 flex items-center justify-center whitespace-nowrap tabular-nums text-ink"
                    style={{
                      height: ITEM,
                      marginTop: -ITEM / 2,
                      transform: `rotateX(${-v * STEP}deg) translateZ(${RADIUS}px)`,
                      backfaceVisibility: "hidden",
                      fontSize: near ? 20 : 17,
                      fontWeight: near ? 800 : 500,
                      opacity: Math.max(0.15, 1 - Math.abs(v - pos) * 0.22),
                    }}
                  >
                    {label(v)}
                  </div>
                );
              })}
            </div>
          </div>
          {/* 손가락을 받는 투명한 스크롤 층 */}
          <div
            ref={ref}
            onScroll={onScroll}
            onTouchStart={() => (targetRef.current = null)}
            onPointerDown={() => (targetRef.current = null)}
            className="absolute inset-0 z-20 overflow-y-scroll overscroll-contain [scrollbar-width:none] [&::-webkit-scrollbar]:hidden"
            aria-label="쪽수 고르기"
            role="slider"
            aria-valuemin={0}
            aria-valuemax={max}
            aria-valuenow={value}
            aria-valuetext={label(value)}
          >
            <div style={{ height: max * ITEM + HEIGHT }} />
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
