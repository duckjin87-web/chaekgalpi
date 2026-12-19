import { useState } from "react";
import { useLocation } from "react-router-dom";
import { useTransitionNavigate } from "../../lib/useTransitionNavigate";
import ThemeSheet from "./ThemeSheet";
import { useLibraryStore } from "../../store/useLibraryStore";
import { startReading } from "../../store/useTimerStore";

const icons = {
  library: <path d="M4 5h4v15H4zM10 5h4v15h-4zM16.5 6.5l3.5-1 3 13.5-3.5 1z" />,
  add: <path d="M12 5v14M5 12h14" />,
  wish: <path d="M7 3.5h10a1 1 0 0 1 1 1V21l-6-4-6 4V4.5a1 1 0 0 1 1-1z" />,
  theme: (
    <>
      <path d="M12 3a9 9 0 1 0 0 18c1.2 0 1.8-.9 1.8-1.8 0-1.4-1-1.7-1-2.7 0-.8.7-1.5 1.6-1.5H16a5 5 0 0 0 5-5c0-3.9-4-7-9-7z" />
      <circle cx="7.5" cy="11" r="1" />
      <circle cx="10.5" cy="7.2" r="1" />
      <circle cx="15" cy="7.5" r="1" />
    </>
  ),
  backup: (
    <>
      <circle cx="12" cy="12" r="8.5" />
      <circle cx="12" cy="12" r="3.5" />
      <path d="M6 6l3.5 3.5M18 6l-3.5 3.5M6 18l3.5-3.5M18 18l-3.5-3.5" />
    </>
  ),
};

/**
 * 하단 탭 바 (서재 · 책 추가 · 테마 · 백업).
 * 움직임은 테마마다 다르다 — 종이: 슬라이딩 필 / 글래스: 익스팬딩 라벨 / 브루탈: 아이콘 필.
 * (스타일은 src/themes.css 의 .tabbar)
 */
export default function BottomTabBar() {
  const { pathname } = useLocation();
  const navigate = useTransitionNavigate();
  const [showTheme, setShowTheme] = useState(false);
  // 08 펼쳐지는 버튼: '＋'를 누르면 책 추가 · 읽고 싶은 책 담기 · 바로 읽기가 위로 펼쳐진다
  const [addOpen, setAddOpen] = useState(false);
  const recentReading = useLibraryStore((s) => {
    const last = (b: (typeof s.books)[number]) =>
      Math.max(new Date(b.sessions?.[b.sessions.length - 1]?.start ?? 0).getTime(), new Date(b.startDate ?? b.createdAt).getTime());
    return s.books.filter((b) => b.status === "읽는중").sort((a, b) => last(b) - last(a))[0];
  });

  // 서재 · 읽고 싶은 책 · 백업 화면에서만 보인다 (책 상세는 마인드맵 공간을 위해 숨김)
  if (pathname !== "/" && pathname !== "/recover" && pathname !== "/wish") return null;

  const active = showTheme ? 3 : pathname === "/recover" ? 4 : pathname === "/wish" ? 1 : 0;
  const tabs = [
    { label: "서재", icon: icons.library, onClick: () => pathname !== "/" && navigate("/", { back: true }) },
    { label: "읽고 싶은", icon: icons.wish, onClick: () => pathname !== "/wish" && navigate("/wish") },
    {
      label: "책 추가",
      icon: icons.add,
      onClick: () => setAddOpen((v) => !v),
    },
    { label: "테마", icon: icons.theme, onClick: () => setShowTheme(true) },
    { label: "백업", icon: icons.backup, onClick: () => pathname !== "/recover" && navigate("/recover") },
  ];

  return (
    <>
      <nav
        className="tabbar"
        style={{ ["--i" as string]: active, ["--n" as string]: tabs.length }}
        aria-label="주요 메뉴"
      >
        {tabs.map((t, i) => (
          <button
            key={t.label}
            className={`tab ${i === active ? "on" : ""}`}
            onClick={t.onClick}
            aria-current={i === active ? "page" : undefined}
            aria-expanded={t.label === "책 추가" ? addOpen : undefined}
          >
            <svg
              viewBox="0 0 24 24"
              aria-hidden="true"
              style={t.label === "책 추가" ? { transform: addOpen ? "rotate(45deg)" : "none", transition: "transform .3s cubic-bezier(.3,1.4,.5,1)" } : undefined}
            >
              {t.icon}
            </svg>
            <span>{t.label}</span>
          </button>
        ))}
      </nav>
      {showTheme && <ThemeSheet onClose={() => setShowTheme(false)} />}
      {addOpen && (
        <div className="fixed inset-0 z-[49]" onClick={() => setAddOpen(false)}>
          <div
            className="absolute left-1/2 flex -translate-x-1/2 flex-col items-center gap-2"
            style={{ bottom: "calc(env(safe-area-inset-bottom) + 84px)" }}
            onClick={(e) => e.stopPropagation()}
          >
            {[
              recentReading && {
                k: "read",
                label: `⏱ 바로 읽기 · ${recentReading.title.slice(0, 12)}${recentReading.title.length > 12 ? "…" : ""}`,
                run: () => startReading(recentReading.id),
              },
              { k: "wish", label: "🔖 읽고 싶은 책 담기", run: () => navigate("/wish", { state: { addWish: Date.now() }, back: false }) },
              { k: "add", label: "📚 책 추가", run: () => navigate("/", { state: { add: Date.now() }, back: pathname !== "/" }) },
            ]
              .filter((x): x is { k: string; label: string; run: () => void } => !!x)
              .map((o, i, arr) => (
                <button
                  key={o.k}
                  onClick={() => {
                    setAddOpen(false);
                    o.run();
                  }}
                  className="fab-opt whitespace-nowrap rounded-full border border-stone-200 bg-white px-4 py-2.5 text-[14px] font-bold text-stone-800 shadow-lg"
                  style={{ animationDelay: `${(arr.length - 1 - i) * 45}ms` }}
                >
                  {o.label}
                </button>
              ))}
          </div>
        </div>
      )}
    </>
  );
}
