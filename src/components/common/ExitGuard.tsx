import { useEffect, useRef, useState } from "react";
import { useLocation } from "react-router-dom";

/**
 * 메인(서재) 화면에서 뒤로가기를 누르면 바로 꺼지지 않고
 * "종료하려면 한 번 더 누르세요"를 보여 준다. 2초 안에 한 번 더 누르면 종료.
 *
 * 방법: 서재 화면 위에 같은 주소의 '보호' 기록을 하나 쌓아 둔다.
 * 뒤로가기 → 보호 기록이 빠지며 안내 표시(아직 앱 안). 그 2초 안에 또 누르면 돌아갈 곳이 없어 앱이 닫힌다.
 *
 * 주의: 안드로이드 크롬은 '사용자 동작'이 인정되기 전에 쌓은 기록을 뒤로가기에서 건너뛴다.
 * 터치는 손가락을 '뗄 때'(touchend/click) 비로소 사용자 동작으로 인정되므로,
 * 보호 기록은 터치를 뗀 뒤 · 클릭 · 키 입력 순간에 쌓는다. (pointerdown 은 터치에서 인정되지 않음)
 */
export default function ExitGuard() {
  const { pathname } = useLocation();
  const [show, setShow] = useState(false);
  const warningRef = useRef(false);

  useEffect(() => {
    if (pathname !== "/") return;
    const armed = () => !!window.history.state?.exitGuard;
    const arm = () => {
      if (warningRef.current || window.location.pathname !== "/" || armed()) return;
      window.history.pushState({ ...window.history.state, exitGuard: true }, "");
    };
    // 사용자의 손길이 있을 때 보호 기록을 쌓는다
    const onUser = () => arm();
    const EVENTS = ["touchend", "click", "keydown", "mouseup"] as const;
    for (const ev of EVENTS) window.addEventListener(ev, onUser, true);

    let timer: number | undefined;
    const onPop = () => {
      // 보호 기록 위(다른 화면)에서 돌아온 경우는 그대로
      if (window.location.pathname !== "/" || armed()) return;
      warningRef.current = true;
      setShow(true);
      window.clearTimeout(timer);
      timer = window.setTimeout(() => {
        warningRef.current = false;
        setShow(false);
      }, 2000);
    };
    window.addEventListener("popstate", onPop);
    return () => {
      for (const ev of EVENTS) window.removeEventListener(ev, onUser, true);
      window.removeEventListener("popstate", onPop);
      window.clearTimeout(timer);
    };
  }, [pathname]);

  if (!show) return null;
  return (
    <div
      role="status"
      className="pointer-events-none fixed inset-x-0 z-[70] flex justify-center"
      style={{ bottom: "calc(env(safe-area-inset-bottom) + 96px)" }}
    >
      <span className="rounded-full bg-stone-900/90 px-4 py-2.5 text-[14px] font-semibold text-white shadow-lg">
        종료하려면 한 번 더 누르세요
      </span>
    </div>
  );
}
