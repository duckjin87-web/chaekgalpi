import { Component, type ErrorInfo, type ReactNode } from "react";
import { downloadJson, readRaw } from "../lib/backup";

interface Props {
  children: ReactNode;
  /** app: 앱 전체 · page: 화면 하나 · part: 떠 있는 부품 (잘못되면 그것만 숨긴다) */
  scope?: "app" | "page" | "part";
  /** 이 값이 바뀌면(다른 화면으로 가면) 다시 그려 본다 */
  resetKey?: string;
}
interface State {
  failed: boolean;
}

export default class ErrorBoundary extends Component<Props, State> {
  state: State = { failed: false };

  static getDerivedStateFromError(): State {
    return { failed: true };
  }

  componentDidCatch(error: Error, info: ErrorInfo) {
    console.error("책갈피 오류:", error, info);
  }

  componentDidUpdate(prev: Props) {
    if (this.state.failed && prev.resetKey !== this.props.resetKey) this.setState({ failed: false });
  }

  render() {
    if (!this.state.failed) return this.props.children;
    if (this.props.scope === "part") return null;
    return (
      <div className="paper-texture flex min-h-screen flex-col items-center justify-center gap-2 p-6 text-center">
        <h1 className="section-title">화면을 여는 중 문제가 생겼어요</h1>
        <p className="helper max-w-xs">저장된 기록은 그대로 있어요. 다시 불러와도 같으면 백업 파일을 먼저 받아 두세요.</p>
        <div className="mt-4 flex w-full max-w-xs flex-col gap-2">
          <button onClick={() => window.location.reload()} className="btn btn-primary">
            다시 불러오기
          </button>
          <button onClick={() => window.location.assign("/")} className="btn btn-secondary">
            서재로 가기
          </button>
          <button
            onClick={() => {
              const raw = readRaw();
              if (raw) downloadJson(raw);
            }}
            className="btn btn-text"
          >
            백업 파일 내려받기
          </button>
        </div>
      </div>
    );
  }
}
