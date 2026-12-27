import { Route, Routes } from "react-router-dom";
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

export default function App() {
  return (
    <ErrorBoundary>
      <Routes>
        <Route path="/" element={<LibraryPage />} />
        <Route path="/book/:bookId" element={<BookDetailPage />} />
        <Route path="/recover" element={<RecoverPage />} />
        <Route path="/wish" element={<WishPage />} />
      </Routes>
      <BottomTabBar />
      <ReadingTimer />
      <ExitGuard />
      <GoalWatcher />
      <UndoToast />
      <WishDoneCleaner />
      <SessionReward />
      <DataGuard />
    </ErrorBoundary>
  );
}
