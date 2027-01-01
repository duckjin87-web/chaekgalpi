// 책갈피 서비스워커 — 설치형(PWA) 지원 + 앱셸 오프라인 캐시(네트워크 우선)
const CACHE = "chaekgalpi-v101";
// 책등 이미지 전용 — 바뀌지 않는 자료라 앱 업데이트 때도 지우지 않는다
const SPINE_CACHE = "chaekgalpi-spines-v1";
const APP_SHELL = ["/", "/index.html", "/manifest.webmanifest"];

self.addEventListener("install", (e) => {
  self.skipWaiting();
  e.waitUntil(caches.open(CACHE).then((c) => c.addAll(APP_SHELL)).catch(() => {}));
});

self.addEventListener("activate", (e) => {
  e.waitUntil(
    caches
      .keys()
      .then((keys) =>
        Promise.all(keys.filter((k) => k !== CACHE && k !== SPINE_CACHE).map((k) => caches.delete(k)))
      )
      .then(() => self.clients.claim())
  );
});

self.addEventListener("fetch", (e) => {
  const req = e.request;
  if (req.method !== "GET") return;
  const url = new URL(req.url);
  // 책등 이미지: 저장해 둔 것을 먼저 쓰고, 없을 때만 받아서 저장 (성공한 이미지만)
  if (url.pathname === "/api/spine-image") {
    e.respondWith(
      caches.open(SPINE_CACHE).then((c) =>
        c.match(req).then(
          (hit) =>
            hit ||
            fetch(req).then((res) => {
              if (res.ok && (res.headers.get("content-type") || "").startsWith("image/")) {
                c.put(req, res.clone()).catch(() => {});
              }
              return res;
            })
        )
      )
    );
    return;
  }
  // 그 밖의 API 요청은 항상 네트워크(캐시 금지)
  if (url.pathname.startsWith("/api/")) return;

  // 페이지 이동: 네트워크 우선, 실패 시 캐시(오프라인)
  if (req.mode === "navigate") {
    e.respondWith(
      fetch(req)
        .then((res) => {
          // 정상 화면만 저장 (오류 화면이 오프라인 화면으로 굳지 않게). 복사는 넘겨주기 전에 바로.
          if (res.ok) {
            const copy = res.clone();
            e.waitUntil(caches.open(CACHE).then((c) => c.put("/index.html", copy)).catch(() => {}));
          }
          return res;
        })
        .catch(() => caches.match("/index.html").then((r) => r || Response.error()))
    );
    return;
  }

  // 정적 자산: 캐시 우선, 없으면 네트워크 후 캐시에 저장
  e.respondWith(
    caches.match(req).then(
      (cached) =>
        cached ||
        fetch(req).then((res) => {
          const html = (res.headers.get("content-type") || "").includes("text/html");
          if (res.ok && !html && url.origin === self.location.origin) {
            const copy = res.clone();
            e.waitUntil(caches.open(CACHE).then((c) => c.put(req, copy)).catch(() => {}));
          }
          return res;
        })
    )
  );
});
