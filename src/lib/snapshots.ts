/**
 * 기기 안 자동 보관함 — 날마다 서재 전체를 한 벌씩 IndexedDB 에 남긴다 (최근 7벌).
 * localStorage 의 데이터가 사라지거나 깨져도 어제 상태로 되돌릴 수 있다.
 */
import { countsOf } from "./backup";
import { dayKey } from "./readingTime";

const DB = "chaekgalpi-snapshots";
const STORE = "days";
const KEEP = 7;

export interface SnapshotInfo {
  key: string;
  at: number;
  books: number;
  mindMaps: number;
  reviews: number;
}
type Row = SnapshotInfo & { raw: string };

function open(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(DB, 1);
    req.onupgradeneeded = () => req.result.createObjectStore(STORE, { keyPath: "key" });
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
    req.onblocked = () => reject(new Error("blocked"));
  });
}

async function run<T>(mode: IDBTransactionMode, work: (s: IDBObjectStore) => IDBRequest<T>): Promise<T> {
  const db = await open();
  try {
    return await new Promise<T>((resolve, reject) => {
      const tx = db.transaction(STORE, mode);
      const req = work(tx.objectStore(STORE));
      tx.oncomplete = () => resolve(req.result);
      tx.onerror = () => reject(tx.error);
      tx.onabort = () => reject(tx.error);
    });
  } finally {
    db.close();
  }
}

async function rows(): Promise<Row[]> {
  return ((await run("readonly", (s) => s.getAll())) as Row[]).sort((a, b) => b.at - a.at);
}

export async function listSnapshots(): Promise<SnapshotInfo[]> {
  try {
    return (await rows()).map(({ raw: _raw, ...info }) => info);
  } catch {
    return [];
  }
}

export async function loadSnapshot(key: string): Promise<string | null> {
  const r = (await run("readonly", (s) => s.get(key))) as Row | undefined;
  return r?.raw ?? null;
}

/** 오늘 상태를 보관. 책이 갑자기 절반 넘게 줄었으면 이전 것을 지우지 않고 따로 남긴다. */
export async function takeSnapshot(raw: string | null): Promise<void> {
  const c = countsOf(raw);
  if (!raw || !c.parsed || c.books === 0) return;
  try {
    const all = await rows();
    if (all[0]?.raw === raw) return;
    let key = dayKey(new Date());
    const today = all.find((r) => r.key.startsWith(key));
    if (today) key = c.books * 2 < today.books ? `${key}~${Date.now()}` : today.key;
    await run("readwrite", (s) => s.put({ key, at: Date.now(), books: c.books, mindMaps: c.mindMaps, reviews: c.reviews, raw } satisfies Row));
    for (const old of (await rows()).slice(KEEP)) await run("readwrite", (s) => s.delete(old.key));
  } catch {
    /* 보관 실패해도 앱 사용에는 지장 없음 */
  }
}
