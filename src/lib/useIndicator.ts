import { useLayoutEffect, useRef, useState } from "react";

/** 02 탭 밑줄 — 고른 탭의 위치 · 폭을 재서 표시줄이 그 자리로 미끄러지게 */
export function useIndicator<T extends HTMLElement>(activeKey: string) {
  const ref = useRef<T>(null);
  const [style, setStyle] = useState<{ left: number; width: number } | null>(null);
  useLayoutEffect(() => {
    const measure = () => {
      const el = ref.current?.querySelector<HTMLElement>(`[data-tab="${activeKey}"]`);
      if (el) setStyle({ left: el.offsetLeft, width: el.offsetWidth });
    };
    measure();
    window.addEventListener("resize", measure);
    return () => window.removeEventListener("resize", measure);
  }, [activeKey]);
  return { ref, style };
}
