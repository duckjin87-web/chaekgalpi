import type { ReactNode } from "react";
import { Route, Routes, useLocation } from "react-router-dom";
import LibraryPage from "./pages/LibraryPage";
import BookDetailPage from "./pages/BookDetailPage";
import RecoverPage from "./pages/RecoverPage";
import WishPage from "./pages/WishPage";
import ErrorBoundary from "./components/ErrorBoundary";
import DataGuard from "./components/DataGuard";
import BottomTabBar from "./components/common/BottomTabBar";
import ReadingTimer from "./components/timer/ReadingTimer";
import ExitGuard from "./components/common/ExitGuard";
import GoalWatcher from "./components/timer/GoalWatcher";
import SessionReward from "./components/timer/SessionReward";
import WishDoneCleaner from "./components/wish/WishDoneCleaner";
import UndoToast from "./components/common/UndoToast";
import DialogHost from "./components/common/DialogHost";

/** 화면 하나가 잘못돼도 나머지(하단 메뉴 · 타이머)는 살아 있게 — 다른 화면으로 가면 저절로 풀린다 */
function Page({ children }: { children: ReactNode }) {
  const { pathname } = useLocation();
  return (
    <ErrorBoundary scope="page" resetKey={pathname}>
      {children}
    </ErrorBoundary>
  );
}
/** 떠 있는 부품 하나가 잘못되면 그것만 조용히 뺀다 */
const part = (el: ReactNode) => <ErrorBoundary scope="part">{el}</ErrorBoundary>;

export default function App() {
  return (
    <ErrorBoundary scope="app">
      <Page>
        <Routes>
          <Route path="/" element={<LibraryPage />} />
          <Route path="/book/:bookId" element={<BookDetailPage />} />
          <Route path="/recover" element={<RecoverPage />} />
          <Route path="/wish" element={<WishPage />} />
          <Route path="*" element={<LibraryPage />} />
        </Routes>
      </Page>
      {part(<BottomTabBar />)}
      {part(<ReadingTimer />)}
      {part(<ExitGuard />)}
      {part(<GoalWatcher />)}
      {part(<UndoToast />)}
      {part(<WishDoneCleaner />)}
      {part(<SessionReward />)}
      {part(<DataGuard />)}
      {part(<DialogHost />)}
    </ErrorBoundary>
  );
}
