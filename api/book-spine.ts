/**
 * Vercel 서버리스 함수: ISBN/제목 → YES24 책등(SIDE) 이미지 URL 조회.
 *
 * YES24 검색은 클라이언트에서 렌더링되지만, 목록을 만들어주는 JSON 엔드포인트가 있다:
 *   https://m.yes24.com/Search/SearchContentsJson?query=<검색어>
 *     → { listHtml: "...검색 결과 목록 HTML...", filterHtml: "..." }
 * 이 listHtml 안의 /goods/detail/{goodsNo} 링크에서 상품번호를 얻고,
 *   https://image.yes24.com/goods/{goodsNo}/SIDE/XL
 * 로 책등 이미지를 만든다. (모바일 User-Agent 필요)
 *
 * 사용:
 *   /api/book-spine?isbn=9791193937198
 *   /api/book-spine?isbn=...&title=...      (ISBN 실패 시 제목으로 재시도)
 *   /api/book-spine?...&debug=1
 * 응답: { spineUrl: string|null, goodsNo?: string, matchedBy?: string, reason?: string }
 */

const UA_MOBILE =
  "Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.0 Mobile/15E148 Safari/604.1";

/** 모바일 상품 링크에서 상품번호 추출 */
function extractGoodsNos(html: string, limit = 6): string[] {
  const out: string[] = [];
  const re = /\/goods\/detail\/(\d{4,12})/g;
  let m: RegExpExecArray | null;
  while ((m = re.exec(html)) !== null && out.length < limit) {
    if (!out.includes(m[1])) out.push(m[1]);
  }
  return out;
}

/**
 * YES24 검색 JSON 으로 상품번호 후보 얻기.
 * netError=true 는 통신 실패(재시도 대상), false 는 정상 응답(결과 0건일 수 있음).
 */
async function searchGoodsNos(
  query: string
): Promise<{ nos: string[]; status: number; len: number; netError: boolean }> {
  const url = `https://m.yes24.com/Search/SearchContentsJson?query=${encodeURIComponent(query)}`;
  const ctrl = new AbortController();
  const t = setTimeout(() => ctrl.abort(), 9000);
  try {
    const r = await fetch(url, {
      signal: ctrl.signal,
      headers: {
        "User-Agent": UA_MOBILE,
        Accept: "application/json, text/javascript, */*",
        "Accept-Language": "ko-KR,ko;q=0.9",
        "X-Requested-With": "XMLHttpRequest",
        Referer: "https://m.yes24.com/",
      },
    });
    if (!r.ok) return { nos: [], status: r.status, len: 0, netError: true };
    const text = await r.text();
    let listHtml = "";
    try {
      const data = JSON.parse(text) as { listHtml?: string };
      listHtml = data.listHtml ?? "";
    } catch {
      listHtml = text; // JSON 이 아니면 원문에서라도 시도
    }
    return {
      nos: extractGoodsNos(listHtml),
      status: r.status,
      len: text.length,
      netError: false,
    };
  } catch {
    // 타임아웃/네트워크 오류
    return { nos: [], status: 0, len: 0, netError: true };
  } finally {
    clearTimeout(t);
  }
}

/** 상품 상세에 해당 ISBN 이 있는지 확인 (제목 검색 결과 검증용) */
async function productHasIsbn(goodsNo: string, isbn: string): Promise<boolean> {
  const ctrl = new AbortController();
  const t = setTimeout(() => ctrl.abort(), 9000);
  try {
    const r = await fetch(`https://m.yes24.com/goods/detail/${goodsNo}`, {
      signal: ctrl.signal,
      headers: {
        "User-Agent": UA_MOBILE,
        Accept: "text/html",
        "Accept-Language": "ko-KR,ko;q=0.9",
      },
    });
    if (!r.ok) return false;
    const html = await r.text();
    if (html.includes(isbn)) return true;
    return html.replace(/[^0-9Xx]/g, "").includes(isbn);
  } catch {
    return false;
  } finally {
    clearTimeout(t);
  }
}

/** JPEG/PNG/GIF/WebP 머리에서 가로·세로 크기 읽기 (못 읽으면 null) */
function imageSize(b: Uint8Array): { w: number; h: number } | null {
  const u16 = (i: number) => (b[i] << 8) | b[i + 1];
  const le16 = (i: number) => b[i] | (b[i + 1] << 8);
  if (b[0] === 0x89 && b[1] === 0x50) return { w: (b[16] << 24) | (b[17] << 16) | u16(18), h: (b[20] << 24) | (b[21] << 16) | u16(22) };
  if (b[0] === 0x47 && b[1] === 0x49) return { w: le16(6), h: le16(8) };
  if (b[0] === 0x52 && b[8] === 0x57) {
    const tag = String.fromCharCode(b[12], b[13], b[14], b[15]);
    if (tag === "VP8X") return { w: 1 + (b[24] | (b[25] << 8) | (b[26] << 16)), h: 1 + (b[27] | (b[28] << 8) | (b[29] << 16)) };
    if (tag === "VP8 ") return { w: le16(26) & 0x3fff, h: le16(28) & 0x3fff };
    if (tag === "VP8L") {
      const n = b[21] | (b[22] << 8) | (b[23] << 16) | (b[24] << 24);
      return { w: (n & 0x3fff) + 1, h: ((n >> 14) & 0x3fff) + 1 };
    }
  }
  if (b[0] === 0xff && b[1] === 0xd8) {
    let i = 2;
    while (i + 9 < b.length) {
      if (b[i] !== 0xff) { i++; continue; }
      const m = b[i + 1];
      if (m >= 0xc0 && m <= 0xcf && m !== 0xc4 && m !== 0xc8 && m !== 0xcc) return { h: u16(i + 5), w: u16(i + 7) };
      i += 2 + u16(i + 2);
    }
  }
  return null;
}

/**
 * 책등 이미지가 실제로 존재하는지 확인.
 * netError=true 는 통신 실패(재시도 대상). 404/작은 플레이스홀더는 '정말 없음'.
 */
async function spineExists(
  url: string
): Promise<{ ok: boolean; bytes: number; netError: boolean }> {
  const ctrl = new AbortController();
  const t = setTimeout(() => ctrl.abort(), 8000);
  try {
    const r = await fetch(url, {
      signal: ctrl.signal,
      headers: { "User-Agent": UA_MOBILE, Accept: "image/*", Referer: "https://m.yes24.com/" },
    });
    // 404/410 = 이 책에 책등 이미지가 없음(확정). 5xx = 서버 문제(재시도)
    if (!r.ok) return { ok: false, bytes: 0, netError: r.status >= 500 };
    const ct = r.headers.get("content-type") ?? "";
    if (!ct.startsWith("image/")) return { ok: false, bytes: 0, netError: false };
    const buf = new Uint8Array(await r.arrayBuffer());
    const bytes = buf.byteLength;
    // YES24 는 책등이 없으면 '이미지 준비중' 그림(가로로 넓은 책 모양)을 정상 이미지처럼 준다.
    // 진짜 책등은 세로로 길쭉하므로 가로/세로 비율로 걸러낸다.
    const size = imageSize(buf);
    const narrow = size ? size.w / Math.max(1, size.h) < 0.4 : true;
    return { ok: bytes >= 1200 && narrow, bytes, netError: false };
  } catch {
    return { ok: false, bytes: 0, netError: true };
  } finally {
    clearTimeout(t);
  }
}

export default async function handler(req: any, res: any) {
  const isbn = (req.query?.isbn ?? "").toString().replace(/[^0-9Xx]/g, "");
  const title = (req.query?.title ?? "").toString().trim();
  const goodsNoParam = (req.query?.goodsNo ?? "").toString().replace(/[^0-9]/g, "");
  const debug = req.query?.debug === "1";

  if (!isbn && !title && !goodsNoParam) {
    res.status(400).json({ error: "isbn, title 또는 goodsNo 파라미터가 필요합니다." });
    return;
  }

  res.setHeader("Content-Type", "application/json; charset=utf-8");

  const dbg: Record<string, unknown> = {};
  let goodsNo = goodsNoParam;
  let matchedBy = goodsNoParam ? "param" : "";
  // 첫 후보에 책등이 없을 때 다른 판(같은 제목 검색 결과)에서 찾아본다
  const extra: { no: string; by: string }[] = [];

  /**
   * status 의미
   *  found     : 책등 이미지를 찾음
   *  no-spine  : 상품은 찾았지만 이 책에 책등 이미지가 없음 (확정 → 재조회 불필요)
   *  not-found : 검색 결과에 이 책이 없음 (확정 → 재조회 불필요)
   *  error     : 통신 실패/타임아웃 (일시적 → 다음에 재시도)
   */
  const reply = (
    status: "found" | "no-spine" | "not-found" | "error",
    body: Record<string, unknown>
  ) => {
    if (status === "error") {
      // 일시적 실패는 캐시하지 않는다 (엣지 캐시에 30일 남으면 영구 실패가 됨)
      res.setHeader("Cache-Control", "no-store");
    } else {
      res.setHeader("Cache-Control", "public, s-maxage=2592000, stale-while-revalidate=2592000");
    }
    res.status(200).json({ status, ...body, ...(debug ? { debug: dbg } : {}) });
  };

  try {
    let netError = false;

    // 1) ISBN 검색 — ISBN 은 고유하므로 첫 결과를 신뢰
    if (!goodsNo && isbn) {
      const r = await searchGoodsNos(isbn);
      dbg.isbnSearch = { status: r.status, len: r.len, nos: r.nos, netError: r.netError };
      if (r.netError) netError = true;
      if (r.nos.length) {
        goodsNo = r.nos[0];
        matchedBy = "isbn";
      }
    }

    // 2) 제목 검색 — ISBN 이 있으면 상세 페이지로 검증, 없으면 첫 결과
    if (!goodsNo && title) {
      const r = await searchGoodsNos(title);
      dbg.titleSearch = { status: r.status, len: r.len, nos: r.nos, netError: r.netError };
      if (r.netError) netError = true;
      if (r.nos.length) {
        if (isbn) {
          for (const no of r.nos.slice(0, 3)) {
            if (await productHasIsbn(no, isbn)) {
              goodsNo = no;
              matchedBy = "title+isbn-verified";
              break;
            }
          }
        }
        if (!goodsNo) {
          goodsNo = r.nos[0];
          matchedBy = isbn ? "title-first(unverified)" : "title-first";
        }
      }
    }

    if (!goodsNo) {
      // 통신이 실패했으면 '없음'으로 단정하지 않는다
      if (netError) {
        reply("error", {
          spineUrl: null,
          reason: "YES24 연결에 실패했어요. 잠시 후 다시 시도합니다.",
        });
      } else {
        reply("not-found", {
          spineUrl: null,
          reason: "YES24 검색 결과에서 이 책을 찾지 못했어요.",
        });
      }
      return;
    }

    let spineUrl = `https://image.yes24.com/goods/${goodsNo}/SIDE/XL`;
    const check = await spineExists(spineUrl);
    dbg.spine = { bytes: check.bytes, netError: check.netError };

    // 책등이 없으면(직접 지정한 상품번호가 아닐 때) 같은 제목의 다른 판 2~3개에서 찾는다
    if (!check.ok && !check.netError && !goodsNoParam && title) {
      const r = await searchGoodsNos(title);
      for (const no of r.nos.filter((n) => n !== goodsNo).slice(0, 3)) extra.push({ no, by: "other-edition" });
      const checks = await Promise.all(
        extra.map((c) => spineExists(`https://image.yes24.com/goods/${c.no}/SIDE/XL`))
      );
      dbg.otherEditions = extra.map((c, i) => ({ no: c.no, ok: checks[i].ok, bytes: checks[i].bytes }));
      const i = checks.findIndex((c) => c.ok);
      if (i >= 0) {
        goodsNo = extra[i].no;
        matchedBy = `${matchedBy}→other-edition`;
        spineUrl = `https://image.yes24.com/goods/${goodsNo}/SIDE/XL`;
        reply("found", { spineUrl, goodsNo, matchedBy });
        return;
      }
    }

    if (check.ok) {
      reply("found", { spineUrl, goodsNo, matchedBy });
    } else if (check.netError) {
      reply("error", {
        spineUrl: null,
        goodsNo,
        matchedBy,
        reason: "책등 이미지 확인에 실패했어요. 잠시 후 다시 시도합니다.",
      });
    } else {
      reply("no-spine", {
        spineUrl: null,
        goodsNo,
        matchedBy,
        reason: "이 책은 책등 이미지가 제공되지 않아요.",
      });
    }
  } catch (err: any) {
    reply("error", { spineUrl: null, reason: String(err?.message ?? err) });
  }
}
