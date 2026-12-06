/**
 * Vercel 서버리스 함수: 지금 종합(전체 분야) 베스트셀러 10권.
 *
 *   1) 알라딘 상품 리스트 API (QueryType=Bestseller) — ALADIN_TTB_KEY 가 있을 때. 가장 정확하다.
 *   2) YES24 종합 베스트셀러 화면 — 키 없이. 화면에서 상품번호 · 제목을 순서대로 읽는다.
 *
 * 사용: /api/bestsellers            → { source, items: [{ rank, title, author, coverUrl, link }] }
 *       /api/bestsellers?debug=1    → 어느 곳에서 몇 권을 읽었는지 함께
 */

interface Bestseller {
  rank: number;
  title: string;
  author: string;
  coverUrl: string;
  link: string;
  isbn?: string;
  publisher?: string;
}

const COUNT = 10;
const UA_MOBILE =
  "Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.0 Mobile/15E148 Safari/604.1";
const UA_DESKTOP =
  "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0 Safari/537.36";

async function fetchWithTimeout(url: string, ms: number, init: RequestInit = {}) {
  const ctrl = new AbortController();
  const t = setTimeout(() => ctrl.abort(), ms);
  try {
    return await fetch(url, { ...init, signal: ctrl.signal });
  } catch (err: any) {
    if (err?.name === "AbortError") throw new Error(`timeout ${ms}ms`);
    throw err;
  } finally {
    clearTimeout(t);
  }
}

function decode(s: string): string {
  return s
    .replace(/<[^>]+>/g, "")
    .replace(/&amp;/g, "&")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/&nbsp;/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

/* ── 1) 알라딘 ── */

async function fromAladin(ttbkey: string): Promise<Bestseller[]> {
  const url =
    `https://www.aladin.co.kr/ttb/api/ItemList.aspx?ttbkey=${encodeURIComponent(ttbkey)}` +
    `&QueryType=Bestseller&MaxResults=${COUNT}&start=1&SearchTarget=Book&output=js&Version=20131101&Cover=Big`;
  const r = await fetchWithTimeout(url, 6000);
  if (!r.ok) throw new Error(`Aladin HTTP ${r.status}`);
  const text = await r.text();
  let data: any;
  try {
    data = JSON.parse(text);
  } catch {
    data = JSON.parse(text.slice(text.indexOf("{"), text.lastIndexOf("}") + 1));
  }
  if (data?.errorCode) throw new Error(`Aladin error ${data.errorCode}: ${data.errorMessage}`);
  const items: any[] = Array.isArray(data?.item) ? data.item : [];
  return items.slice(0, COUNT).map((it, i) => ({
    rank: Number(it.bestRank) || i + 1,
    title: String(it.title ?? "").replace(/\s*-\s*.*$/, "").trim() || String(it.title ?? ""),
    author: String(it.author ?? "").replace(/\s*\(지은이\).*$/, "").trim(),
    coverUrl: String(it.cover ?? "").replace("http://", "https://"),
    link: String(it.link ?? "").replace("http://", "https://"),
    isbn: it.isbn13 || it.isbn || undefined,
    publisher: it.publisher || undefined,
  }));
}

/* ── 2) YES24 ── */

const YES24_PAGES: { url: string; ua: string }[] = [
  {
    url: "https://www.yes24.com/Product/Category/BestSeller?categoryNumber=001&pageNumber=1&pageSize=24",
    ua: UA_DESKTOP,
  },
  { url: "https://m.yes24.com/BestSeller/Index?CategoryNumber=001", ua: UA_MOBILE },
];

/** 화면에서 상품번호를 나온 순서대로 (중복 제거) — 순서가 곧 순위 */
function goodsInOrder(html: string): { no: string; title?: string }[] {
  // 목록 항목에 붙은 상품번호가 가장 믿을 만하다. 없으면 상품 링크로.
  const patterns = [/data-goods-no=["'](\d{4,12})["']/g, /\/Product\/Goods\/(\d{4,12})/g, /\/goods\/detail\/(\d{4,12})/g];
  for (const re of patterns) {
    const seen: string[] = [];
    let m: RegExpExecArray | null;
    while ((m = re.exec(html)) !== null) if (!seen.includes(m[1])) seen.push(m[1]);
    if (seen.length >= COUNT) {
      return seen.map((no) => ({ no, title: titleNear(html, no) }));
    }
  }
  return [];
}

/** 상품번호 옆의 제목 — 제목 링크(gd_name) 또는 표지 이미지의 alt */
function titleNear(html: string, no: string): string | undefined {
  const byName = html.match(
    new RegExp(`href=["'][^"']*${no}[^"']*["'][^>]*class=["'][^"']*gd_name[^"']*["'][^>]*>([^<]{1,120})<`, "i")
  )?.[1];
  if (byName) return decode(byName);
  const byNameRev = html.match(
    new RegExp(`class=["'][^"']*gd_name[^"']*["'][^>]*href=["'][^"']*${no}[^"']*["'][^>]*>([^<]{1,120})<`, "i")
  )?.[1];
  if (byNameRev) return decode(byNameRev);
  const byAlt = html.match(new RegExp(`<img[^>]+goods/${no}/[^>]*alt=["']([^"']{1,120})["']`, "i"))?.[1];
  return byAlt ? decode(byAlt) : undefined;
}

/** 제목을 못 읽은 상품은 상세 화면의 og:title 로 */
async function yes24Title(no: string): Promise<{ title?: string; author?: string }> {
  try {
    const r = await fetchWithTimeout(`https://m.yes24.com/goods/detail/${no}`, 4000, {
      headers: { "User-Agent": UA_MOBILE, Accept: "text/html", "Accept-Language": "ko-KR,ko;q=0.9" },
    });
    if (!r.ok) return {};
    const html = await r.text();
    const og = html.match(/<meta[^>]+property=["']og:title["'][^>]*content=["']([^"']*)["']/i)?.[1];
    const author = html.match(/<meta[^>]+name=["']author["'][^>]*content=["']([^"']*)["']/i)?.[1];
    return {
      title: og ? decode(og).replace(/\s*[-|:]\s*(예스24|YES24).*$/i, "").replace(/^\[[^\]]*\]\s*/, "").split(/\s*\|\s*/)[0] : undefined,
      author: author ? decode(author) : undefined,
    };
  } catch {
    return {};
  }
}

async function fromYes24(debug: Record<string, unknown>): Promise<Bestseller[]> {
  for (const page of YES24_PAGES) {
    try {
      const r = await fetchWithTimeout(page.url, 6000, {
        headers: { "User-Agent": page.ua, Accept: "text/html", "Accept-Language": "ko-KR,ko;q=0.9" },
      });
      if (!r.ok) {
        debug[page.url] = `HTTP ${r.status}`;
        continue;
      }
      const html = await r.text();
      const found = goodsInOrder(html).slice(0, COUNT);
      debug[page.url] = `${html.length}자 · ${found.length}권`;
      if (found.length < COUNT) continue;

      const filled = await Promise.all(
        found.map(async (g) => (g.title ? { title: g.title, author: "" } : await yes24Title(g.no)))
      );
      return found
        .map((g, i) => ({
          rank: i + 1,
          title: filled[i].title ?? "",
          author: filled[i].author ?? "",
          coverUrl: `https://image.yes24.com/goods/${g.no}/L`,
          link: `https://m.yes24.com/goods/detail/${g.no}`,
        }))
        .filter((b) => b.title);
    } catch (err: any) {
      debug[page.url] = String(err?.message ?? err);
    }
  }
  return [];
}

export default async function handler(req: any, res: any) {
  res.setHeader("Content-Type", "application/json; charset=utf-8");
  const debug: Record<string, unknown> = {};
  const ttbkey = process.env.ALADIN_TTB_KEY;
  debug.aladinKey = ttbkey ? "set" : "MISSING";

  let items: Bestseller[] = [];
  let source = "";

  if (ttbkey) {
    try {
      items = await fromAladin(ttbkey);
      if (items.length) source = "aladin";
      debug.aladin = `${items.length}권`;
    } catch (err: any) {
      debug.aladin = String(err?.message ?? err);
    }
  }
  if (items.length < COUNT) {
    const y = await fromYes24(debug);
    if (y.length > items.length) {
      items = y;
      source = "yes24";
    }
  }

  // 순위는 자주 바뀌지 않으니 6시간 캐시. 못 가져왔으면 캐시하지 않는다.
  res.setHeader(
    "Cache-Control",
    items.length >= 5 ? "public, s-maxage=21600, stale-while-revalidate=86400" : "no-store"
  );
  res.status(items.length ? 200 : 502).json({
    source,
    items,
    ...(items.length ? {} : { error: "베스트셀러를 가져오지 못했어요." }),
    ...(req.query?.debug === "1" ? { debug } : {}),
  });
}
