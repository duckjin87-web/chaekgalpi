import { useEffect, useState } from "react";
import { useLocation } from "react-router-dom";

/**
 * 메인(서재) 화면에서 뒤로가기를 누르면 바로 꺼지지 않고
 * "종료하려면 한 번 더 누르세요"를 보여 준다. 2초 안에 한 번 더 누르면 종료.
 *
 * 방법: 서재 화면 위에 같은 주소의 '보호' 기록을 하나 쌓아 둔다.
 * 뒤로가기 → 보호 기록이 빠지며 안내 표시(아직 앱 안). 2초가 지나면 보호 기록을 다시 쌓는다.
 * 그 2초 안에 또 누르면 더 돌아갈 곳이 없어 앱이 닫힌다.
 */
export default function ExitGuard() {
  const { pathname } = useLocation();
  const [show, setShow] = useState(false);

  useEffect(() => {
    if (pathname !== "/") return;
    const arm = () => {
      if (!window.history.state?.exitGuard) window.history.pushState({ ...window.history.state, exitGuard: true }, "");
    };
    arm();
    let timer: number | undefined;
    const onPop = () => {
      // 보호 기록 위(다른 화면)에서 돌아온 경우는 그대로
      if (window.location.pathname !== "/" || window.history.state?.exitGuard) return;
      setShow(true);
      window.clearTimeout(timer);
      timer = window.setTimeout(() => {
        setShow(false);
        if (window.location.pathname === "/") arm();
      }, 2000);
    };
    window.addEventListener("popstate", onPop);
    return () => {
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
