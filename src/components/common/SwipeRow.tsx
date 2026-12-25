import { Children, useEffect, useLayoutEffect, useRef, useState, type ReactNode } from "react";

/**
 * 좌우로 넘기는 카드 줄 — 한 번 넘길 때 한 장씩, 천천히 부드럽게 멈춘다.
 * (기본 가로 스크롤은 세게 밀면 여러 장이 휙 지나가서 직접 제어)
 * 세로 스크롤은 그대로 브라우저에 맡긴다 (touch-action: pan-y).
 */
export default function SwipeRow({ children, gap = 12, className = "" }: { children: ReactNode; gap?: number; className?: string }) {
  const items = Children.toArray(children);
  const n = items.length;
  const wrapRef = useRef<HTMLDivElement>(null);
  const trackRef = useRef<HTMLDivElement>(null);
  const [index, setIndex] = useState(0);
  const [drag, setDrag] = useState(0);
  const [dragging, setDragging] = useState(false);
  const [dims, setDims] = useState({ step: 312, max: 0 });
  const st = useRef<{ x: number; y: number; t: number; id: number; mode: "?" | "h" | "v"; lastX: number; lastT: number; v: number } | null>(null);
  const moved = useRef(false);

  // 카드 폭 · 끝까지 갈 수 있는 거리 재기
  useLayoutEffect(() => {
    const measure = () => {
      const wrap = wrapRef.current;
      const track = trackRef.current;
      const first = track?.firstElementChild as HTMLElement | null;
      if (!wrap || !track || !first) return;
      const pad = parseFloat(getComputedStyle(wrap).paddingLeft) || 0;
      setDims({ step: first.offsetWidth + gap, max: Math.max(0, track.scrollWidth - (wrap.clientWidth - pad * 2)) });
    };
    measure();
    const ro = new ResizeObserver(measure);
    if (wrapRef.current) ro.observe(wrapRef.current);
    if (trackRef.current) ro.observe(trackRef.current);
    return () => ro.disconnect();
  }, [gap, n]);

  useEffect(() => {
    if (index > n - 1) setIndex(Math.max(0, n - 1));
  }, [n, index]);

  const base = Math.min(index * dims.step, dims.max);
  let offset = -base + drag;
  // 양 끝에서는 고무줄처럼 덜 끌린다
  if (offset > 0) offset *= 0.35;
  if (offset < -dims.max) offset = -dims.max + (offset + dims.max) * 0.35;
  const lastIndex = dims.step ? Math.min(n - 1, Math.ceil(dims.max / dims.step - 0.01)) : n - 1;

  function onDown(e: React.PointerEvent) {
    if (e.pointerType === "mouse" && e.button !== 0) return;
    st.current = { x: e.clientX, y: e.clientY, t: performance.now(), id: e.pointerId, mode: "?", lastX: e.clientX, lastT: performance.now(), v: 0 };
    moved.current = false;
  }
  function onMove(e: React.PointerEvent) {
    const s = st.current;
    if (!s || s.id !== e.pointerId) return;
    const dx = e.clientX - s.x;
    const dy = e.clientY - s.y;
    if (s.mode === "?") {
      if (Math.abs(dx) < 8 && Math.abs(dy) < 8) return;
      s.mode = Math.abs(dx) > Math.abs(dy) ? "h" : "v";
      if (s.mode === "h") {
        (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
        setDragging(true);
      }
    }
    if (s.mode !== "h") return;
    moved.current = true;
    const now = performance.now();
    s.v = (e.clientX - s.lastX) / Math.max(1, now - s.lastT);
    s.lastX = e.clientX;
    s.lastT = now;
    setDrag(dx);
  }
  function onUp(e: React.PointerEvent) {
    const s = st.current;
    st.current = null;
    if (!s || s.mode !== "h") return;
    const dx = e.clientX - s.x;
    const fast = Math.abs(s.v) > 0.45;
    let next = index;
    // 한 번에 한 장만 — 세게 밀어도 다음 카드에서 멈춘다
    if (dx < -dims.step * 0.22 || (fast && s.v < 0 && dx < -20)) next = index + 1;
    else if (dx > dims.step * 0.22 || (fast && s.v > 0 && dx > 20)) next = index - 1;
    setIndex(Math.max(0, Math.min(lastIndex, next)));
    setDrag(0);
    setDragging(false);
  }

  return (
    <div className={className}>
      <div
        ref={wrapRef}
        className="-mx-5 overflow-hidden px-5 pb-3 pt-1"
        style={{ touchAction: "pan-y" }}
        onPointerDown={onDown}
        onPointerMove={onMove}
        onPointerUp={onUp}
        onPointerCancel={() => {
          st.current = null;
          setDrag(0);
          setDragging(false);
        }}
        // 링크 · 이미지의 기본 끌기(드래그 앤 드롭)가 넘기기를 끊지 않게
        onDragStart={(e) => e.preventDefault()}
        // 끌었다 놓은 경우엔 카드 안 버튼이 눌리지 않게
        onClickCapture={(e) => {
          if (moved.current) {
            e.preventDefault();
            e.stopPropagation();
            moved.current = false;
          }
        }}
      >
        <div
          ref={trackRef}
          className="flex"
          style={{
            gap,
            transform: `translate3d(${offset}px,0,0)`,
            transition: dragging ? "none" : "transform .55s cubic-bezier(.22,.8,.24,1)",
            willChange: "transform",
          }}
        >
          {items}
        </div>
      </div>
      {lastIndex > 0 && (
        <div className="flex justify-center gap-1.5" aria-hidden="true">
          {Array.from({ length: lastIndex + 1 }, (_, i) => (
            <button
              key={i}
              tabIndex={-1}
              onClick={() => setIndex(i)}
              className="h-1.5 rounded-full bg-stone-400 transition-all duration-300"
              style={{ width: i === index ? 16 : 6, opacity: i === index ? 0.9 : 0.35 }}
            />
          ))}
        </div>
      )}
    </div>
  );
}
