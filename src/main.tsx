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
import { takeSnapshot } from "./lib/snapshots";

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

// 기기 안 자동 보관: 열 때와 화면을 떠날 때 오늘 상태를 한 벌 남긴다 (최근 7벌, 백업 화면에서 되돌리기)
window.setTimeout(() => void takeSnapshot(readRaw()), 1500);
document.addEventListener("visibilitychange", () => {
  if (document.visibilityState === "hidden") void takeSnapshot(readRaw());
});

// 새 버전이 배포된 뒤 옛 화면에서 나눠 받는 파일(PDF · 가져오기)을 못 찾으면 한 번만 새로 연다
window.addEventListener("vite:preloadError", (e) => {
  const KEY = "chaekgalpi-reloaded-at";
  if (Date.now() - Number(sessionStorage.getItem(KEY) ?? 0) < 60_000) return;
  sessionStorage.setItem(KEY, String(Date.now()));
  e.preventDefault();
  window.location.reload();
});

// PWA: 서비스워커 등록(홈 화면 설치 + 오프라인 지원)
if ("serviceWorker" in navigator) {
  window.addEventListener("load", () => {
    navigator.serviceWorker.register("/sw.js").catch(() => {});
    // 저장해 둔 책등 이미지 · 데이터를 브라우저가 임의로 지우지 않도록 요청 (지원하는 곳만)
    void navigator.storage?.persist?.().catch(() => {});
  });
}
