import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { STORAGE_ERROR_EVENT, getStorageProblem, hadLibraryAtStart, type StorageErrorDetail } from "../lib/persistStorage";
import { listSnapshots, type SnapshotInfo } from "../lib/snapshots";

/** 저장이 안 되거나, 저장된 책이 사라졌을 때 조용히 넘기지 않고 알린다. */
export default function DataGuard() {
  const [problem, setProblem] = useState<StorageErrorDetail | null>(getStorageProblem);
  const [lost, setLost] = useState<SnapshotInfo | null>(null);

  useEffect(() => {
    const onError = (e: Event) => setProblem((e as CustomEvent<StorageErrorDetail>).detail ?? null);
    window.addEventListener(STORAGE_ERROR_EVENT, onError);
    // 저장된 서재 없이 열렸는데 기기 보관함에는 남아 있으면 되돌리기를 권한다
    if (!hadLibraryAtStart()) void listSnapshots().then((l) => setLost(l[0] ?? null));
    return () => window.removeEventListener(STORAGE_ERROR_EVENT, onError);
  }, []);

  if (!problem && !lost) return null;
  const [title, body] =
    problem?.kind === "unreadable"
      ? ["저장된 기록을 읽지 못했어요", "원본은 건드리지 않고 그대로 두었어요. 지금 바꾸는 내용은 저장되지 않으니 먼저 되돌리기를 해 주세요."]
      : problem
        ? ["저장 공간이 꽉 찼어요 — 방금 바꾼 내용이 저장되지 않았어요", "사진이 자리를 많이 차지해요. 백업 파일을 받아 두고 사진을 정리해 주세요."]
        : ["저장된 책이 보이지 않아요", `이 기기에 책 ${lost!.books}권이 보관돼 있어요. 백업 화면에서 되돌릴 수 있어요.`];

  const close = () => {
    setProblem(null);
    setLost(null);
  };
  return (
    <div
      className="fixed inset-x-3 z-[65] mx-auto flex max-w-md items-start gap-2 rounded-[var(--r-card)] bg-red-700 p-3.5 text-white shadow-2xl"
      style={{ bottom: "calc(env(safe-area-inset-bottom) + 84px)" }}
      role="alert"
    >
      <div className="min-w-0 flex-1">
        <p className="text-[14px] font-bold">{title}</p>
        <p className="mt-0.5 text-[13px] leading-relaxed opacity-90">{body}</p>
        <Link to="/recover" onClick={close} className="mt-2 inline-flex h-9 items-center rounded-full bg-white px-4 text-[13px] font-bold text-red-700">
          백업 화면 열기
        </Link>
      </div>
      <button onClick={close} className="grid h-9 w-9 flex-none place-items-center rounded-full text-xl leading-none opacity-80" aria-label="닫기">
        ×
      </button>
    </div>
  );
}
