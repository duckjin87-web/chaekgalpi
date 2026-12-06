/**
 * Vercel 서버리스 함수: 국립세종도서관 · 세종시립도서관 바로가기와 사이트 점검.
 *
 *   /api/library?mode=go&lib=nl&q=침묵의 봄     → 그 도서관 검색 결과 화면으로 보낸다
 *   /api/library?mode=go&lib=city&q=…
 *   /api/library?mode=probe                      → 두 도서관 화면 구조 점검 결과(JSON)
 *
 * 도서관 검색 주소는 바뀔 수 있어서 고정해 두지 않는다. 홈 화면의 검색 양식(form)을 읽어
 * 그 양식 그대로 검색어를 넣어 보낸다. 양식을 못 찾으면 홈 화면으로 보낸다.
 * (로그인 · 예약 · 대출은 사용자가 도서관 사이트에서 직접 한다)
 */

type LibId = "nl" | "city";

const LIBS: Record<LibId, { name: string; homes: string[] }> = {
  nl: { name: "국립세종도서관", homes: ["https://sejong.nl.go.kr/"] },
  city: { name: "세종시립도서관", homes: ["https://lib.sejong.go.kr/", "https://library.sejong.go.kr/"] },
};

const UA =
  "Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.0 Mobile/15E148 Safari/604.1";

interface SearchForm {
  action: string;
  method: "get" | "post";
  queryField: string;
  hidden: Record<string, string>;
}

async function fetchPage(url: string, ms = 7000): Promise<{ status: number; url: string; html: string }> {
  const ctrl = new AbortController();
  const t = setTimeout(() => ctrl.abort(), ms);
  try {
    const r = await fetch(url, {
      signal: ctrl.signal,
      redirect: "follow",
      headers: { "User-Agent": UA, Accept: "text/html,*/*", "Accept-Language": "ko-KR,ko;q=0.9" },
    });
    return { status: r.status, url: r.url || url, html: await r.text() };
  } catch (err: any) {
    throw new Error(err?.name === "AbortError" ? `timeout ${ms}ms` : String(err?.message ?? err));
  } finally {
    clearTimeout(t);
  }
}

function attr(tag: string, name: string): string | undefined {
  const m = tag.match(new RegExp(`\\b${name}\\s*=\\s*(?:"([^"]*)"|'([^']*)'|([^\\s>]+))`, "i"));
  return m ? (m[1] ?? m[2] ?? m[3]) : undefined;
}

const QUERY_NAME = /(kwd|keyword|query|search|srch|word|^q$|title)/i;

/** 화면의 양식 중 검색어 입력칸이 있는 것 */
function findSearchForms(html: string, baseUrl: string): SearchForm[] {
  const forms: SearchForm[] = [];
  const re = /<form\b([^>]*)>([\s\S]*?)<\/form>/gi;
  let m: RegExpExecArray | null;
  while ((m = re.exec(html)) !== null) {
    const head = `<form ${m[1]}>`;
    const body = m[2];
    const inputs = body.match(/<input\b[^>]*>/gi) ?? [];
    let queryField = "";
    const hidden: Record<string, string> = {};
    for (const tag of inputs) {
      const name = attr(tag, "name");
      if (!name) continue;
      const type = (attr(tag, "type") ?? "text").toLowerCase();
      if (type === "hidden") hidden[name] = attr(tag, "value") ?? "";
      else if ((type === "text" || type === "search") && !queryField && QUERY_NAME.test(name)) queryField = name;
    }
    if (!queryField) continue;
    let action = attr(head, "action") ?? "";
    if (!action || action.startsWith("javascript")) action = baseUrl;
    try {
      action = new URL(action, baseUrl).toString();
    } catch {
      continue;
    }
    const method = (attr(head, "method") ?? "get").toLowerCase() === "post" ? "post" : "get";
    forms.push({ action, method, queryField, hidden });
  }
  return forms;
}

const formCache = new Map<LibId, { at: number; home: string; form: SearchForm | null }>();

async function discover(lib: LibId): Promise<{ home: string; form: SearchForm | null }> {
  const cached = formCache.get(lib);
  if (cached && Date.now() - cached.at < 6 * 60 * 60 * 1000) return cached;
  for (const home of LIBS[lib].homes) {
    try {
      const page = await fetchPage(home);
      if (page.status >= 400) continue;
      const form = findSearchForms(page.html, page.url)[0] ?? null;
      const hit = { at: Date.now(), home: page.url, form };
      formCache.set(lib, hit);
      return hit;
    } catch {
      /* 다음 후보 주소 */
    }
  }
  return { home: LIBS[lib].homes[0], form: null };
}

function esc(s: string) {
  return s.replace(/&/g, "&amp;").replace(/"/g, "&quot;").replace(/</g, "&lt;");
}

/** 찾은 양식을 그대로 채워 자동 제출하는 작은 화면 (GET · POST 모두) */
function autoSubmitPage(libName: string, form: SearchForm, q: string): string {
  const fields = { ...form.hidden, [form.queryField]: q };
  const inputs = Object.entries(fields)
    .map(([k, v]) => `<input type="hidden" name="${esc(k)}" value="${esc(v)}">`)
    .join("");
  return `<!doctype html><html lang="ko"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${esc(libName)} 검색</title></head>
<body style="font-family:-apple-system,sans-serif;padding:32px;color:#333">
<p>${esc(libName)}에서 “${esc(q)}” 검색 중…</p>
<form id="f" method="${form.method}" action="${esc(form.action)}" accept-charset="utf-8">${inputs}<button type="submit">계속</button></form>
<script>document.getElementById("f").submit();</script></body></html>`;
}

export default async function handler(req: any, res: any) {
  const mode = String(req.query?.mode ?? "go");

  if (mode === "probe") {
    // 2단계 준비: 두 도서관 화면을 읽어 검색 양식 · 전자도서관 링크 · 검색 결과의 대출 표시를 점검
    const out: Record<string, unknown> = {};
    for (const lib of Object.keys(LIBS) as LibId[]) {
      const report: Record<string, unknown> = {};
      for (const home of LIBS[lib].homes) {
        try {
          const page = await fetchPage(home);
          const forms = findSearchForms(page.html, page.url);
          const links = [...page.html.matchAll(/<a\b[^>]*href=["']([^"'#]+)["'][^>]*>([\s\S]{0,80}?)<\/a>/gi)]
            .map((m) => ({ href: m[1], text: m[2].replace(/<[^>]+>/g, "").replace(/\s+/g, " ").trim() }))
            .filter((l) => /검색|전자|ebook|e-book|예약|대출|search/i.test(`${l.href} ${l.text}`))
            .slice(0, 25);
          const entry: Record<string, unknown> = {
            status: page.status,
            finalUrl: page.url,
            length: page.html.length,
            title: page.html.match(/<title>([^<]*)<\/title>/i)?.[1]?.trim(),
            forms,
            links,
          };
          // 첫 양식으로 시험 검색 — 대출 상태가 화면에 바로 들어 있는지 본다
          const form = forms[0];
          if (form && form.method === "get") {
            const u = new URL(form.action);
            for (const [k, v] of Object.entries(form.hidden)) u.searchParams.set(k, v);
            u.searchParams.set(form.queryField, "침묵의 봄");
            try {
              const r = await fetchPage(u.toString());
              const words = ["대출가능", "대출 가능", "대출중", "대출 중", "예약", "반납예정", "소장", "ISBN", "청구기호"];
              entry.testSearch = {
                url: u.toString(),
                status: r.status,
                length: r.html.length,
                counts: Object.fromEntries(words.map((w) => [w, r.html.split(w).length - 1])),
                snippet: (() => {
                  const i = r.html.search(/대출\s?가능|대출\s?중/);
                  return i >= 0 ? r.html.slice(Math.max(0, i - 400), i + 300).replace(/\s+/g, " ") : null;
                })(),
                scripts: [...r.html.matchAll(/["'](\/[^"']*(?:ajax|json|api|search|book)[^"']*)["']/gi)]
                  .map((m) => m[1])
                  .slice(0, 15),
              };
            } catch (err: any) {
              entry.testSearch = { url: u.toString(), error: String(err?.message ?? err) };
            }
          }
          report[home] = entry;
        } catch (err: any) {
          report[home] = { error: String(err?.message ?? err) };
        }
      }
      out[LIBS[lib].name] = report;
    }
    res.setHeader("Cache-Control", "no-store");
    res.setHeader("Content-Type", "application/json; charset=utf-8");
    res.status(200).send(JSON.stringify({ region: process.env.VERCEL_REGION ?? "unknown", ...out }, null, 2));
    return;
  }

  // mode=go — 도서관 검색 화면으로 보내기
  const lib: LibId = req.query?.lib === "city" ? "city" : "nl";
  const q = String(req.query?.q ?? "").trim().slice(0, 100);
  const { home, form } = await discover(lib);
  res.setHeader("Cache-Control", "no-store");
  if (!q || !form) {
    res.writeHead(302, { Location: home });
    res.end();
    return;
  }
  res.setHeader("Content-Type", "text/html; charset=utf-8");
  res.status(200).send(autoSubmitPage(LIBS[lib].name, form, q));
}
