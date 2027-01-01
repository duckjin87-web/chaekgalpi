import type { PersistStorage, StorageValue } from "zustand/middleware";

export const LIBRARY_KEY = "chaekgalpi-library";

/** 저장에 문제가 생겼을 때 발생하는 이벤트 이름 */
export const STORAGE_ERROR_EVENT = "chaekgalpi:storage-error";

export interface StorageErrorDetail {
  /** full: 쓰기 실패(용량 초과 등) · unreadable: 저장된 내용을 읽지 못함 */
  kind: "full" | "unreadable";
  message: string;
}

let problem: StorageErrorDetail | null = null;
/** 화면이 뜨기 전에 생긴 문제도 나중에 확인할 수 있게 */
export const getStorageProblem = () => problem;

function report(detail: StorageErrorDetail) {
  problem = detail;
  window.dispatchEvent(new CustomEvent<StorageErrorDetail>(STORAGE_ERROR_EVENT, { detail }));
}

/**
 * 쓰기 잠금. 저장된 원본을 읽지 못했거나(덮어쓰면 영영 사라짐),
 * 백업으로 되돌린 직후 새로고침을 기다리는 동안에는 아무것도 쓰지 않는다.
 */
let frozen = false;
export function freezeWrites() {
  frozen = true;
}

/** 이 화면이 마지막으로 읽거나 쓴 내용 — 다른 창이 바꿨는지 비교용 */
let lastRaw: string | null = null;
/** 앱을 열 때 저장된 서재가 있었는지 */
let foundAtStart = false;
export const hadLibraryAtStart = () => foundAtStart;

/** 다른 창(설치 앱 · 브라우저 탭)이 저장 내용을 바꿨는지 */
export function changedElsewhere(): boolean {
  try {
    const now = localStorage.getItem(LIBRARY_KEY);
    return !frozen && now !== null && now !== lastRaw;
  } catch {
    return false;
  }
}

/**
 * zustand persist용 저장소.
 * - 읽기 실패: 원본을 그대로 두고 쓰기를 잠근다 (기본 데이터로 덮어쓰지 않게)
 * - 쓰기 실패: 조용히 넘기지 않고 알린다
 */
export function createLibraryStorage<S>(): PersistStorage<S> {
  return {
    getItem: (name) => {
      let raw: string | null;
      try {
        raw = localStorage.getItem(name);
      } catch (e) {
        frozen = true;
        report({ kind: "unreadable", message: String(e) });
        return null;
      }
      if (raw === null) return null;
      foundAtStart = true;
      try {
        const v = JSON.parse(raw) as StorageValue<S>;
        if (!v?.state || !Array.isArray((v.state as { books?: unknown }).books)) throw new Error("books 목록이 없음");
        lastRaw = raw;
        return v;
      } catch (e) {
        frozen = true;
        report({ kind: "unreadable", message: e instanceof Error ? e.message : String(e) });
        return null;
      }
    },
    setItem: (name, value) => {
      if (frozen) return;
      const raw = JSON.stringify(value);
      try {
        localStorage.setItem(name, raw);
        lastRaw = raw;
        if (problem?.kind === "full") problem = null;
      } catch (e) {
        report({ kind: "full", message: e instanceof Error ? e.message : String(e) });
      }
    },
    removeItem: (name) => {
      try {
        localStorage.removeItem(name);
      } catch {
        /* noop */
      }
    },
  };
}
