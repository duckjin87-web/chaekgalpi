/**
 * 화면 자동 회전 막기.
 * 1) 지원되면 screen.orientation.lock("portrait") — 설치 앱에서 기기 회전 자체를 막음 (첫 터치 · 앱 복귀 때 다시 시도)
 * 2) 그래도 가로로 돌아가면 앱 전체를 반대로 돌려 세로 화면 그대로 보이게 한다 (휴대폰 터치 화면만)
 */
import { isDeviceLandscape } from "./orientation";

type Lockable = ScreenOrientation & { lock?: (o: string) => Promise<void> };

function tryLock() {
  try {
    void (screen.orientation as Lockable)?.lock?.("portrait")?.catch(() => {});
  } catch {
    /* 지원 안 함 */
  }
}

function apply() {
  const root = document.documentElement;
  const w = window.innerWidth;
  const h = window.innerHeight;
  const phone = window.matchMedia("(pointer: coarse)").matches && Math.min(w, h) < 600;
  const landscape = w > h && isDeviceLandscape();
  root.classList.remove("rot-cw", "rot-ccw");
  if (!phone || !landscape) return;
  const angle = screen.orientation?.angle ?? (window as unknown as { orientation?: number }).orientation ?? 90;
  // 기기를 왼쪽으로 눕히면(90) 화면을 반시계로, 오른쪽으로 눕히면(270 / -90) 시계로 되돌린다
  root.classList.add(angle === 270 || angle === -90 ? "rot-cw" : "rot-ccw");
  root.style.setProperty("--pw", `${w}px`);
  root.style.setProperty("--ph", `${h}px`);
}

export function initPortraitLock() {
  tryLock();
  apply();
  window.addEventListener("resize", apply);
  screen.orientation?.addEventListener?.("change", apply);
  window.addEventListener("orientationchange", apply);
  const again = () => tryLock();
  window.addEventListener("pointerup", again, { once: true });
  document.addEventListener("visibilitychange", () => document.visibilityState === "visible" && tryLock());
}
