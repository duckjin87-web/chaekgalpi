/**
 * Vercel 서버리스 함수: 국립세종도서관(1순위) · 세종시립도서관(2순위) 대여 상태와 바로가기.
 *
 *   /api/library?mode=go&lib=nl&q=침묵의 봄     → 그 도서관 검색 결과 화면으로 (검색어 = 책 제목만)
 *   /api/library?mode=status&title=…&isbn=…      → { nl, city, ebook } 대여 상태
 *   /api/library?mode=status&title=…&debug=1     → 판정에 쓴 화면 조각까지
 *   /api/library?mode=probe                      → 두 도서관 · 전자도서관 화면 구조 점검
 *
 * 도서관 검색 주소는 바뀔 수 있어 고정하지 않는다. 홈 화면의 검색 양식(form)을 읽어 그대로 쓴다.
 * 화면 구조를 아직 다 확인하지 못했으므로, 판정이 애매하면 'unknown'(확인 불가)으로 돌려준다.
 * 로그인 · 예약 · 대출은 사용자가 도서관 사이트에서 직접 한다.
 */

type LibId = "nl" | "city";
type State = "available" | "loaned" | "noloan" | "none" | "unknown";

interface LibStatus {
  state: State;
  /** 예약 인원 */
  holds?: number;
  /** 반납 예정일 */
  due?: string;
  note?: string;
}

const LIBS: Record<LibId, { name: string; homes: string[] }> = {
  nl: { name: "국립세종도서관", homes: ["https://sejong.nl.go.kr/"] },
  city: {
    name: "세종시립도서관",
    homes: ["https://lib.sejong.go.kr/", "http://lib.sejong.go.kr/", "https://lib.sejong.go.kr/main/index.do"],
  },
};

/** 전자도서관 후보 — 점검(probe)으로 실제 주소를 확인한다 */
const EBOOK_CANDIDATES = [
  "https://ebook.sejong.go.kr/",
  "https://elib.sejong.go.kr/",
  "https://sejong.dkyobobook.co.kr/",
  "https://sjcitylib.yes24library.com/",
];

const UA =
  "Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.0 Mobile/15E148 Safari/604.1";

interface SearchForm {
  action: string;
  method: "get" | "post";
  queryField: string;
  hidden: Record<string, string>;
}

async function fetchPage(
  url: string,
  ms = 8000,
  post?: Record<string, string>
): Promise<{ status: number; url: string; html: string }> {
  const ctrl = new AbortController();
  const t = setTimeout(() => ctrl.abort(), ms);
  try {
    const r = await fetch(url, {
      signal: ctrl.signal,
      redirect: "follow",
      method: post ? "POST" : "GET",
      body: post ? new URLSearchParams(post).toString() : undefined,
      headers: {
        "User-Agent": UA,
        Accept: "text/html,*/*",
        "Accept-Language": "ko-KR,ko;q=0.9",
        ...(post ? { "Content-Type": "application/x-www-form-urlencoded; charset=UTF-8", Referer: url } : {}),
      },
    });
    return { status: r.status, url: r.url || url, html: await r.text() };
  } catch (err: any) {
    throw new Error(err?.name === "AbortError" ? `timeout ${ms}ms` : String(err?.cause?.code ?? err?.message ?? err));
  } finally {
    clearTimeout(t);
  }
}

function attr(tag: string, name: string): string | undefined {
  const m = tag.match(new RegExp(`\\b${name}\\s*=\\s*(?:"([^"]*)"|'([^']*)'|([^\\s>]+))`, "i"));
  return m ? (m[1] ?? m[2] ?? m[3]) : undefined;
}

const QUERY_NAME = /(kwd|keyword|query|search|srch|word|^q$|title)/i;

function findSearchForms(html: string, baseUrl: string): SearchForm[] {
  const forms: SearchForm[] = [];
  const re = /<form\b([^>]*)>([\s\S]*?)<\/form>/gi;
  let m: RegExpExecArray | null;
  while ((m = re.exec(html)) !== null) {
    const head = `<form ${m[1]}>`;
    const inputs = m[2].match(/<input\b[^>]*>/gi) ?? [];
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

const formCache = new Map<LibId, { at: number; home: string; form: SearchForm | null; error?: string }>();

async function discover(lib: LibId): Promise<{ home: string; form: SearchForm | null; error?: string }> {
  const cached = formCache.get(lib);
  if (cached && Date.now() - cached.at < 6 * 60 * 60 * 1000 && cached.form) return cached;
  // 후보 주소를 한꺼번에 시도한다 (하나씩 기다리면 응답 없는 사이트 때문에 제한 시간을 넘긴다)
  const homes = LIBS[lib].homes;
  const settled = await Promise.allSettled(homes.map((h) => fetchPage(h, 9000)));
  const errors: string[] = [];
  for (let i = 0; i < homes.length; i += 1) {
    const r = settled[i];
    if (r.status === "rejected") {
      errors.push(`${homes[i]} ${r.reason?.message ?? r.reason}`);
      continue;
    }
    if (r.value.status >= 400) {
      errors.push(`${homes[i]} HTTP ${r.value.status}`);
      continue;
    }
    const form = findSearchForms(r.value.html, r.value.url)[0] ?? null;
    const hit = { at: Date.now(), home: r.value.url, form };
    formCache.set(lib, hit);
    return hit;
  }
  return { home: homes[0], form: null, error: errors.join(" / ") };
}

/** 그 도서관 검색 양식으로 제목을 검색한 결과 화면 */
async function searchLib(lib: LibId, q: string): Promise<{ html: string; url: string }> {
  const { form, error } = await discover(lib);
  if (!form) throw new Error(error || "검색 양식을 찾지 못함");
  const fields = { ...form.hidden, [form.queryField]: q };
  if (form.method === "post") {
    const r = await fetchPage(form.action, 10000, fields);
    return { html: r.html, url: form.action };
  }
  const u = new URL(form.action);
  for (const [k, v] of Object.entries(fields)) u.searchParams.set(k, v);
  const r = await fetchPage(u.toString(), 10000);
  return { html: r.html, url: u.toString() };
}

function plainText(html: string): string {
  return html
    .replace(/<script[\s\S]*?<\/script>/gi, " ")
    .replace(/<style[\s\S]*?<\/style>/gi, " ")
    .replace(/<[^>]+>/g, " ")
    .replace(/&nbsp;/g, " ")
    .replace(/&amp;/g, "&")
    .replace(/\s+/g, " ");
}

const compact = (s: string) => s.replace(/[\s\p{P}\p{S}]/gu, "").toLowerCase();

/**
 * 검색 결과 화면에서 이 책의 대여 상태를 읽는다.
 * 제목이 나온 자리 뒤쪽의 글에서 '대출가능 / 대출중 / 예약 n / 반납예정' 같은 말을 찾는다.
 */
function classify(html: string, title: string): LibStatus & { snippet?: string } {
  const text = plainText(html);
  if (/검색\s*결과가\s*없|검색된\s*(자료|결과)가\s*없|자료가\s*없습니다|총\s*0\s*건|\b0\s*건\s*검색/.test(text)) {
    return { state: "none" };
  }
  const want = compact(title);
  const flat = compact(text);
  const i = want ? flat.indexOf(want) : -1;
  if (i < 0) {
    // 결과는 있는데 같은 제목이 안 보임 → 소장하지 않는 것으로 본다(비슷한 다른 책만 나온 경우)
    const hasResultList = /총\s*[\d,]+\s*건|검색\s*결과\s*[\d,]+|[\d,]+\s*건이\s*검색/.test(text);
    return { state: hasResultList ? "none" : "unknown", note: "같은 제목을 찾지 못함" };
  }
  const win = flat.slice(i, i + 900);
  const holds = Number(win.match(/예약(?:자|인원|건수)?(\d{1,3})/)?.[1] ?? 0) || undefined;
  const dueM = win.match(/반납예정일?(\d{4})(\d{2})(\d{2})/) ?? win.match(/반납예정일?(\d{4})(\d{1,2})(\d{1,2})/);
  const due = dueM ? `${dueM[1]}-${dueM[2].padStart(2, "0")}-${dueM[3].padStart(2, "0")}` : undefined;
  const snippet = win.slice(0, 300);
  if (/대출가능|비치중|이용가능|대출가|가능\(비치\)/.test(win)) return { state: "available", holds, snippet };
  if (/대출중|반납예정|대출불가\(대출중\)/.test(win)) return { state: "loaned", holds, due, snippet };
  if (/관외대출불가|대출불가|열람전용|관내열람/.test(win)) return { state: "noloan", snippet };
  return { state: "unknown", note: "상태 글자를 찾지 못함", snippet };
}

function esc(s: string) {
  return s.replace(/&/g, "&amp;").replace(/"/g, "&quot;").replace(/</g, "&lt;");
}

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
  const debug = req.query?.debug === "1";

  if (mode === "status") {
    const title = String(req.query?.title ?? "").trim().slice(0, 100);
    if (!title) {
      res.status(400).json({ error: "title 이 필요합니다." });
      return;
    }
    const run = async (lib: LibId) => {
      try {
        const { html } = await searchLib(lib, title);
        const r = classify(html, title);
        return debug ? r : { ...r, snippet: undefined };
      } catch (err: any) {
        return { state: "unknown" as State, note: `사이트 접속 안 됨 (${String(err?.message ?? err).slice(0, 80)})` };
      }
    };
    const [nl, city] = await Promise.all([run("nl"), run("city")]);
    const anyKnown = nl.state !== "unknown" || city.state !== "unknown";
    res.setHeader("Content-Type", "application/json; charset=utf-8");
    res.setHeader("Cache-Control", anyKnown ? "public, s-maxage=300" : "no-store");
    // 전자책은 전자도서관 주소를 아직 확인하지 못해 '확인 불가'로 둔다 (probe로 확인 후 연결)
    res.status(200).json({ nl, city, ebook: { has: null, note: "전자도서관 확인 전" } });
    return;
  }

  if (mode === "probe") {
    const out: Record<string, unknown> = { region: process.env.VERCEL_REGION ?? "unknown" };

    // 세 가지 점검을 동시에 — 하나씩 하면 응답 없는 사이트 때문에 제한 시간을 넘긴다
    const libProbe = async (lib: LibId) => {
      const d = await discover(lib);
      const entry: Record<string, unknown> = { home: d.home, form: d.form, error: d.error };
      if (d.form) {
        try {
          const { html, url } = await searchLib(lib, "침묵의 봄");
          const text = plainText(html);
          const words = ["대출가능", "대출중", "예약", "반납예정", "소장", "관외대출", "검색결과", "건"];
          const i = text.search(/침묵의\s*봄/);
          entry.testSearch = {
            url,
            length: html.length,
            counts: Object.fromEntries(words.map((w) => [w, text.split(w).length - 1])),
            classify: classify(html, "침묵의 봄"),
            around: i >= 0 ? text.slice(i, i + 700) : text.slice(0, 500),
            ajax: [...html.matchAll(/["'](\/[^"'\s]*(?:ajax|json|Storage|storage|holding|Holding|loan|Loan)[^"'\s]*)["']/g)]
              .map((m) => m[1])
              .filter((v, k, arr) => arr.indexOf(v) === k)
              .slice(0, 15),
          };
        } catch (err: any) {
          entry.testSearch = { error: String(err?.message ?? err) };
        }
      }
      return entry;
    };
    const ebookProbe = async () => {
      const results = await Promise.allSettled(EBOOK_CANDIDATES.map((u) => fetchPage(u, 6000)));
      return Object.fromEntries(
        EBOOK_CANDIDATES.map((u, i) => {
          const r = results[i];
          if (r.status === "rejected") return [u, { error: String(r.reason?.message ?? r.reason) }];
          return [
            u,
            {
              status: r.value.status,
              finalUrl: r.value.url,
              title: r.value.html.match(/<title>([^<]*)<\/title>/i)?.[1]?.trim(),
              forms: findSearchForms(r.value.html, r.value.url).slice(0, 2),
            },
          ];
        })
      );
    };
    const nlLinksProbe = async () => {
      try {
        const p = await fetchPage("https://sejong.nl.go.kr/html/c2/c221.jsp?menuId=O251&upperMenuId=O200", 8000);
        return [...p.html.matchAll(/<a\b[^>]*href=["']([^"'#]+)["'][^>]*>([\s\S]{0,60}?)<\/a>/gi)]
          .map((m) => ({ href: m[1], text: m[2].replace(/<[^>]+>/g, "").replace(/\s+/g, " ").trim() }))
          .filter((l) => /전자|ebook|e-book|오디오/i.test(`${l.href} ${l.text}`))
          .slice(0, 15);
      } catch (err: any) {
        return String(err?.message ?? err);
      }
    };
    const [nlR, cityR, ebookR, linksR] = await Promise.all([libProbe("nl"), libProbe("city"), ebookProbe(), nlLinksProbe()]);
    out[LIBS.nl.name] = nlR;
    out[LIBS.city.name] = cityR;
    out.ebook = ebookR;
    out.nlSearchPageLinks = linksR;

    res.setHeader("Cache-Control", "no-store");
    res.setHeader("Content-Type", "application/json; charset=utf-8");
    res.status(200).send(JSON.stringify(out, null, 2));
    return;
  }

  // mode=go — 도서관 검색 화면으로 (검색어는 책 제목만)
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
