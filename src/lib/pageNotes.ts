/**
 * 쪽수 노드 도우미 — "P45 행동하면…" 처럼 쪽수로 시작하는 노드를 읽고, 장(章)별로 묶는다.
 */
import type { Tree } from "./mindmapLayout";

/** 노드 글 맨 앞의 쪽수 (P45 / p.45 / 45쪽 / 45p) */
export function pageOf(text: string | undefined): number | null {
  if (!text) return null;
  const t = text.trim();
  const m = t.match(/^[Pp]\s*\.?\s*(\d{1,4})(?!\d)/) ?? t.match(/^(\d{1,4})\s*(?:쪽|p\b|P\b)/);
  return m ? Number(m[1]) : null;
}

/** 장 · 부 같은 큰 단위 제목인지 */
export function isChapterText(text: string | undefined): boolean {
  if (!text) return false;
  const t = text.trim();
  return (
    /^(제\s*)?\d+\s*(장|부|편|강|막|챕터)(?=[\s.:·)\]]|$)/.test(t) ||
    /^(chapter|part|ch\.?)\s*\d+/i.test(t) ||
    /^(프롤로그|에필로그|서문|머리말|들어가며|들어가는 글|나오며|맺음말|추천사|부록)/.test(t) ||
    /^p\.\s*\d+\s*[–~-]\s*\d+/i.test(t)
  );
}

/**
 * 빠른 기록 줄 입력 해석.
 * "45 행동하면…" / "p45 …" / "P.45 …" → 쪽수 + 내용. 숫자가 없으면 지난 쪽수를 이어 쓴다.
 */
export function parseQuick(input: string, lastPage: number | null): { page: number | null; text: string; auto: boolean } | null {
  const v = input.trim();
  if (!v) return null;
  const m = v.match(/^[Pp]?\s*\.?\s*(\d{1,4})\s*(?:쪽|[.)\-:])?\s+([\s\S]+)/);
  if (m) return { page: Number(m[1]), text: m[2].trim(), auto: false };
  return { page: lastPage, text: v, auto: lastPage != null };
}

export function noteText(page: number | null, text: string): string {
  return page != null ? `P${page} ${text}` : text;
}

type N = { id: string; text: string; level?: string; type?: string };

export type Chapter = { id: string; text: string; start: number | null };

/** 장 노드들과 각 장의 시작 쪽(제목에 쪽이 있으면 그것, 없으면 그 아래 쪽수 노드 중 가장 작은 쪽) */
export function findChapters(nodes: N[], tree: Tree, titleId: string | null): Chapter[] {
  const byId = new Map(nodes.map((n) => [n.id, n]));
  const isCh = (n: N) => n.id !== titleId && n.type !== "memo" && (isChapterText(n.text) || n.level === "major");
  const out: Chapter[] = [];
  const walk = (id: string) => {
    const n = byId.get(id);
    if (!n) return;
    if (isCh(n)) {
      const own = n.text.match(/p\.\s*(\d+)/i);
      let start: number | null = own ? Number(own[1]) : null;
      if (start == null) {
        const stack = [...(tree.children.get(id) ?? [])];
        while (stack.length) {
          const k = stack.pop()!;
          const kn = byId.get(k);
          if (kn && !isCh(kn)) {
            const p = pageOf(kn.text);
            if (p != null) start = start == null ? p : Math.min(start, p);
            stack.push(...(tree.children.get(k) ?? []));
          }
        }
      }
      out.push({ id, text: n.text, start });
    }
    for (const k of tree.children.get(id) ?? []) walk(k);
  };
  for (const r of tree.roots) walk(r);
  return out;
}

/** 이 쪽수가 들어갈 장 — 시작 쪽이 p 이하인 장 중 가장 뒤 */
export function chapterForPage(chapters: Chapter[], page: number): Chapter | null {
  const ranged = chapters.filter((c) => c.start != null).sort((a, b) => a.start! - b.start!);
  if (!ranged.length) return null;
  let pick = ranged[0];
  for (const c of ranged) if (c.start! <= page) pick = c;
  return pick;
}

/** 제목(뿌리) 노드: 뿌리가 하나면 그것, 아니면 level=title 인 뿌리 */
export function findTitle(nodes: N[], tree: Tree): string | null {
  const byId = new Map(nodes.map((n) => [n.id, n]));
  const titled = tree.roots.find((r) => byId.get(r)?.level === "title");
  if (titled) return titled;
  const real = tree.roots.filter((r) => byId.get(r)?.type !== "memo");
  return real.length === 1 ? real[0] : null;
}

/** 노드가 속한 장 (조상 중 장 노드) */
export function chapterAncestor(id: string, tree: Tree, chapterIds: Set<string>): string | null {
  for (let p = tree.parent.get(id); p; p = tree.parent.get(p)) if (chapterIds.has(p)) return p;
  return null;
}

/** 장 이름을 짧게: "2장 인재의 조건" 그대로, 너무 길면 줄임 */
export function shortLabel(text: string, max = 14): string {
  const t = text.replace(/\s+/g, " ").trim();
  return t.length > max ? `${t.slice(0, max)}…` : t;
}

/** 쪽수 표시를 뺀 본문 */
export function bodyOf(text: string): string {
  return text
    .trim()
    .replace(/^[Pp]\s*\.?\s*\d{1,4}(?!\d)\s*/, "")
    .replace(/^\d{1,4}\s*(?:쪽|p\b|P\b)\s*/, "");
}

export type Note = { id: string; page: number | null; ownPage: boolean; text: string; body: string; important: boolean };
export type NoteGroup = { id: string | null; label: string; start: number | null; notes: Note[] };

/**
 * 리스트 보기 · 한눈에 보기용 모델: 제목 → 장(또는 큰 가지) → 쪽 순서 노드
 */
export function buildNoteModel(
  nodes: (N & { important?: boolean; marker?: string })[],
  tree: Tree,
  bookTitle: string
): { title: string; groups: NoteGroup[] } {
  const byId = new Map(nodes.map((n) => [n.id, n]));
  const titleId = findTitle(nodes, tree);
  const chapters = findChapters(nodes, tree, titleId);
  const chIds = new Set(chapters.map((c) => c.id));
  // 장이 없으면 제목 바로 아래의 '쪽수 없는' 가지를 묶음으로 쓴다
  const topics = new Set(
    (titleId ? tree.children.get(titleId) ?? [] : tree.roots).filter((id) => {
      const n = byId.get(id);
      return n && n.type !== "memo" && pageOf(n.text) == null && (tree.children.get(id)?.length ?? 0) > 0;
    })
  );
  const groupOf = (id: string): string | null => {
    const ch = chapterAncestor(id, tree, chIds);
    if (ch) return ch;
    for (let p = tree.parent.get(id); p; p = tree.parent.get(p)) if (topics.has(p)) return p;
    return null;
  };
  const inherited = (id: string): number | null => {
    for (let p = tree.parent.get(id); p; p = tree.parent.get(p)) {
      if (chIds.has(p) || topics.has(p) || p === titleId) return null;
      const pg = pageOf(byId.get(p)?.text);
      if (pg != null) return pg;
    }
    return null;
  };
  // 트리 순서
  const order: string[] = [];
  const seen = new Set<string>();
  const walk = (id: string) => {
    if (seen.has(id)) return;
    seen.add(id);
    order.push(id);
    for (const k of tree.children.get(id) ?? []) walk(k);
  };
  for (const r of tree.roots) walk(r);
  for (const n of nodes) walk(n.id);

  const groups = new Map<string, NoteGroup>();
  const key = (g: string | null) => g ?? "__etc";
  for (const id of order) {
    const n = byId.get(id);
    if (!n || id === titleId || chIds.has(id) || topics.has(id) || !n.text.trim()) continue;
    const own = pageOf(n.text);
    const g = groupOf(id);
    const k = key(g);
    if (!groups.has(k)) {
      const gn = g ? byId.get(g) : null;
      groups.set(k, { id: g, label: gn ? gn.text.trim() : "기타 기록", start: null, notes: [] });
    }
    const page = own ?? inherited(id);
    groups.get(k)!.notes.push({
      id,
      page,
      ownPage: own != null,
      text: n.text.trim(),
      body: own != null ? bodyOf(n.text) : n.text.trim(),
      important: !!n.important || n.marker === "⭐",
    });
  }
  // 노드가 없는 장도 보여 준다
  for (const c of chapters) if (!groups.has(c.id)) groups.set(c.id, { id: c.id, label: c.text.trim(), start: c.start, notes: [] });
  const list = [...groups.values()];
  for (const g of list) {
    g.notes = g.notes
      .map((x, i) => ({ x, i }))
      .sort((a, b) => (a.x.page ?? 1e9) - (b.x.page ?? 1e9) || a.i - b.i)
      .map((v) => v.x);
    const first = g.notes.find((x) => x.page != null)?.page ?? null;
    g.start = g.start ?? first;
  }
  const treeIdx = new Map(order.map((id, i) => [id, i]));
  list.sort((a, b) => {
    if (a.id === null) return 1;
    if (b.id === null) return -1;
    return (a.start ?? 1e9) - (b.start ?? 1e9) || (treeIdx.get(a.id) ?? 0) - (treeIdx.get(b.id) ?? 0);
  });
  const title = (titleId && byId.get(titleId)?.text.trim()) || bookTitle;
  return { title, groups: list };
}
