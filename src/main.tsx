import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { BrowserRouter } from "react-router-dom";
import App from "./App";
import "./index.css";
import "./themes.css";
import { initTheme } from "./lib/appTheme";
import { autoBackupOnOpen } from "./lib/emailBackup";
import { countsOf, readRaw } from "./lib/backup";
import { initPortraitLock } from "./lib/portraitLock";

// 저장된 테마를 첫 화면이 그려지기 전에 적용 (깜빡임 방지)
initTheme();

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <BrowserRouter>
      <App />
    </BrowserRouter>
  </StrictMode>
);

// 화면 자동 회전 막기 — 세로 고정
initPortraitLock();

// 앱을 열 때 하루 한 번, 저장해 둔 메일 주소로 백업 파일 자동 발송 (화면이 다 뜬 뒤 조용히)
const runAutoBackup = () => void autoBackupOnOpen(readRaw, (raw) => countsOf(raw).books);
window.setTimeout(runAutoBackup, 4000);
// 설치 앱은 며칠씩 켜져 있으니, 다시 화면에 돌아올 때도 '오늘 아직 안 보냈으면' 보낸다
document.addEventListener("visibilitychange", () => {
  if (document.visibilityState === "visible") window.setTimeout(runAutoBackup, 2000);
});

// PWA: 서비스워커 등록(홈 화면 설치 + 오프라인 지원)
if ("serviceWorker" in navigator) {
  window.addEventListener("load", () => {
    navigator.serviceWorker.register("/sw.js").catch(() => {});
    // 저장해 둔 책등 이미지 · 데이터를 브라우저가 임의로 지우지 않도록 요청 (지원하는 곳만)
    void navigator.storage?.persist?.().catch(() => {});
  });
}
