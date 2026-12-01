export interface Bestseller {
  rank: number;
  title: string;
  author: string;
  coverUrl: string;
  link: string;
  isbn?: string;
  publisher?: string;
}

const CACHE_KEY = "chaekgalpi-bestsellers";
/** 순위는 자주 바뀌지 않으니 6시간 동안은 저장해 둔 목록을 바로 보여준다 */
const FRESH_MS = 6 * 60 * 60 * 1000;

interface Cached {
  at: number;
  items: Bestseller[];
}

export function loadCachedBestsellers(): Cached | null {
  try {
    const c = JSON.parse(localStorage.getItem(CACHE_KEY) ?? "null") as Cached | null;
    return c && Array.isArray(c.items) && c.items.length ? c : null;
  } catch {
    return null;
  }
}

export function isFresh(c: Cached | null): boolean {
  return !!c && Date.now() - c.at < FRESH_MS;
}

/** 종합 베스트셀러 10권. force=true 면 서버 캐시도 건너뛰고 새로 읽는다. */
export async function fetchBestsellers(force = false): Promise<Bestseller[]> {
  const res = await fetch(`/api/bestsellers${force ? `?r=${Date.now()}` : ""}`);
  let data: { items?: Bestseller[]; error?: string } = {};
  try {
    data = await res.json();
  } catch {
    /* 본문이 JSON이 아닐 때 */
  }
  if (!res.ok || !data.items?.length) throw new Error(data.error ?? `HTTP ${res.status}`);
  try {
    localStorage.setItem(CACHE_KEY, JSON.stringify({ at: Date.now(), items: data.items }));
  } catch {
    /* 저장 실패해도 이번에는 보여준다 */
  }
  return data.items;
}
