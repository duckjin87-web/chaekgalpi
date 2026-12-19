/** 07 아이콘 변신 — ▶ 와 ❚❚ 가 갈아 끼워지지 않고 돌며 바뀐다 */
export default function PlayPauseIcon({ playing, size = 22 }: { playing: boolean; size?: number }) {
  const base = "absolute inset-0 transition-[transform,opacity] duration-300 ease-[cubic-bezier(.3,1.3,.5,1)]";
  return (
    <span className="relative inline-block" style={{ width: size, height: size }} aria-hidden="true">
      <svg viewBox="0 0 24 24" fill="currentColor" className={base} style={{ opacity: playing ? 1 : 0, transform: playing ? "none" : "rotate(-90deg) scale(.4)" }}>
        <rect x="6" y="5" width="4" height="14" rx="1" />
        <rect x="14" y="5" width="4" height="14" rx="1" />
      </svg>
      <svg viewBox="0 0 24 24" fill="currentColor" className={base} style={{ opacity: playing ? 0 : 1, transform: playing ? "rotate(90deg) scale(.4)" : "none" }}>
        <path d="M8 5v14l11-7z" />
      </svg>
    </span>
  );
}
