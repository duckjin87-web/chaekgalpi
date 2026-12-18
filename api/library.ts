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
type State = "available" | "loaned" | "noloan" | "owned" | "none" | "unknown";

interface LibStatus {
  state: State;
  /** 예약 인원 */
  holds?: number;
  /** 반납 예정일 */
  due?: string;
  /** 소장 권수 · 그중 대출가능 권수 */
  copies?: number;
  availableCopies?: number;
  /** 대여가능 중 서고(온라인 신청 후 이용) 권수 */
  stackCopies?: number;
  /** 예약자 몫으로 묶여 있는 권수 */
  reservedCopies?: number;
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
  post?: Record<string, string>,
  extraHeaders: Record<string, string> = {}
): Promise<{ status: number; url: string; html: string; cookie: string }> {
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
        ...extraHeaders,
      },
    });
    // 같은 접속(세션)으로 이어서 부를 때 쓰려고 쿠키를 모아 둔다
    const setCookies: string[] = (r.headers as any).getSetCookie?.() ?? [];
    const cookie = setCookies.map((c) => c.split(";")[0]).join("; ");
    return { status: r.status, url: r.url || url, html: await r.text(), cookie };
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
async function searchLib(lib: LibId, q: string): Promise<{ html: string; url: string; cookie?: string }> {
  const { form, error } = await discover(lib);
  if (!form) throw new Error(error || "검색 양식을 찾지 못함");
  const fields = { ...form.hidden, [form.queryField]: q };
  if (form.method === "post") {
    const r = await fetchPage(form.action, 10000, fields);
    return { html: r.html, url: form.action, cookie: r.cookie };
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

interface NlItem {
  name: string;
  author?: string;
  kind: string;
  where?: string;
  supplier?: string;
  /** 이 책의 상세정보 · 자료상태 화면 주소 후보 */
  links: string[];
  /** 자료상태 미리보기에 쓰는 책 번호 (예: SH1_KMO201320480) */
  recKey?: string;
  part?: string;
}

/**
 * 국립세종 검색 결과를 책 단위로 나눈다.
 * 화면 글: "도서명[침묵의 봄], 저자[…] --> 일반도서 … ·자료있는곳: 일반자료실(2층) 상세정보 [자료상태 미리보기]"
 *         "도서명[침묵의 봄], 저자[…] --> 전자책 … ·공급사: YES24 …"
 * 대출 상태는 목록에 없고 '자료상태 미리보기'로 따로 불러온다 (그 주소는 probe2 로 확인 중).
 */
function parseNlItems(html: string): NlItem[] {
  // 책 구분 표시(도서명[…])가 HTML 주석 안에 있다. 원문을 책 단위로 잘라 각 조각에서 글과 링크를 읽는다.
  return html
    .split("도서명[")
    .slice(1)
    .map((raw) => {
      const chunk = plainText(raw.replace(/<!--|-->/g, " "));
      const name = chunk.slice(0, chunk.indexOf("]")).trim();
      // "도서명[…], 저자[…]" 바로 뒤에 오는 자료 종류 (일반도서 · 전자책 · 어린이자료 …)
      const afterAuthor = chunk.replace(/^[^\]]*\]\s*(?:,\s*저자\[[^\]]*\])?/, "").slice(0, 60);
      const kind = afterAuthor.match(/([가-힣A-Za-z]{1,8}(?:도서|자료|책))/)?.[1] ?? "";
      const where = chunk.match(/자료있는곳:\s*([^·]+?)\s*(?:상세정보|·|$)/)?.[1]?.trim();
      const supplier = chunk.match(/공급사:\s*([^\s·※]+)/)?.[1];
      // 상세정보 · 자료상태 미리보기 링크 (href 또는 onclick 안의 주소)
      const links: string[] = [];
      for (const m of raw.matchAll(/<a\b([^>]*)>([\s\S]{0,80}?)<\/a>/gi)) {
        const label = m[2].replace(/<[^>]+>/g, "");
        if (!/상세|자료상태|소장/.test(label)) continue;
        const href = m[1].match(/href=["']([^"'#]+)["']/i)?.[1];
        if (href && !href.startsWith("javascript")) links.push(href.replace(/&amp;/g, "&"));
        const inJs = `${m[1]}`.match(/["'](\/[^"'\s]+\.do\?[^"']+)["']/)?.[1];
        if (inJs) links.push(inJs.replace(/&amp;/g, "&"));
      }
      // 표지 링크: /search/searchDetail.do?rec_key=…  /  자료상태: fn_searchStorageDetail('ctrl','rec_key','part','n')
      const detailHref = raw.match(/href=["'](\/search\/searchDetail\.do\?[^"']+)["']/)?.[1];
      if (detailHref) links.unshift(detailHref.replace(/&amp;/g, "&"));
      const st = raw.match(/fn_searchStorageDetail\(\s*'([^']*)'\s*,\s*'([^']*)'\s*,\s*'([^']*)'/);
      const recKey = st?.[2] || raw.match(/rec_key=([A-Za-z0-9_]+)/)?.[1] || raw.match(/goDetail\(\s*'([^']+)'/)?.[1];
      const author = chunk.match(/저자\[([^\]]*)\]/)?.[1]?.trim();
      return { name, author, kind, where, supplier, links: [...new Set(links)], recKey, part: st?.[3] ?? "" };
    })
    .filter((it) => it.name);
}

/**
 * 제목 비교용 핵심 글자들. 도서관 제목은 모양이 제각각이라 몇 가지로 다듬어 본다.
 *  - "(옥스브리지의) 철학 수업 : 부제"  → 괄호만 지운 것 "옥스브리지의철학수업" / 괄호 머리말째 지운 것 "철학수업"
 *  - "눈물을 마시는 새 : … 上,下" · 우리 제목 "눈물을 마시는 새 1" → 권 번호를 뗀 "눈물을마시는새"
 */
function stripVolume(s: string): string {
  return s
    // 앞에 띄어쓰기나 괄호가 있을 때만 권 번호로 본다 ("1984" 같은 제목은 그대로)
    .replace(/(?:\s+|\s*[([]\s*)(?:\d{1,2}|[上中下]|[상중하]|제?\s*\d{1,2}\s*권)\s*[)\]]?\s*$/u, "")
    .replace(/\s+\d{1,2}\s*[-~]\s*\d{1,2}\s*$/u, "")
    .trim();
}
function titleKeys(raw: string): string[] {
  const main = raw.split(/\s[:：=/\-–—]\s|[:：=]/)[0]; // 부제 · 원제 · 저자 표시 앞까지 (" - 부제" 포함)
  const noTail = main.replace(/\s*[([][^)\]]*[)\]]\s*$/, ""); // 끝의 "(리커버)" 같은 꼬리
  const noParen = main.replace(/[()[\]]/g, " ");
  const noLead = main.replace(/^\s*[([][^)\]]*[)\]]\s*/, "");
  const keys = [main, noTail, noParen, noLead, stripVolume(main), stripVolume(noTail), stripVolume(noParen), stripVolume(noLead)]
    .map(compact)
    .filter((k) => k.length >= 2);
  return [...new Set(keys)];
}
/** 다시 검색할 때 쓰는 핵심 제목: 부제 · 꼬리 괄호 · 괄호 · 권 번호를 뗀 것 */
function coreTitle(raw: string): string {
  const main = raw.split(/\s[:：=/\-–—]\s|[:：=]/)[0];
  return stripVolume(main.replace(/\s*[([][^)\]]*[)\]]\s*$/, "").replace(/[()[\]]/g, " ").replace(/\s+/g, " ").trim());
}

/** 제목이 같은 책 전부 — 똑같은 제목, 또는 부제 · 판차 · 괄호 머리말 · 권 번호만 다른 책 ("침묵"이 "침묵의 봄"에 걸리지 않게) */
function matchItems(items: NlItem[], title: string, ebook: boolean): NlItem[] {
  const want = compact(title);
  const t = title.trim();
  const mine = titleKeys(t);
  return items
    .filter((it) => (ebook ? /전자/.test(it.kind) : !/전자|오디오|웹|온라인/.test(it.kind)))
    .filter((it) => {
      // ":" 부제, "(" 판차, "=" 원제(영문 등)가 붙은 같은 책
      if (compact(it.name) === want || (it.name.startsWith(t) && /^\s*[:：(\[\-–—,=]/.test(it.name.slice(t.length)))) return true;
      const theirs = titleKeys(it.name);
      return mine.some((k) => theirs.includes(k));
    });
}

/** 검색 결과 화면의 resultForm 값 (도서관 화면의 $('#resultForm').serialize() 와 같게) */
function resultFormFields(html: string): Record<string, string> {
  const m = html.match(/<form\b[^>]*(?:id|name)=["']resultForm["'][^>]*>([\s\S]*?)<\/form>/i);
  const fields: Record<string, string> = {};
  if (!m) return fields;
  for (const tag of m[1].match(/<input\b[^>]*>/gi) ?? []) {
    const name = attr(tag, "name");
    if (!name) continue;
    const type = (attr(tag, "type") ?? "text").toLowerCase();
    if ((type === "checkbox" || type === "radio") && !/\bchecked\b/i.test(tag)) continue;
    if (type === "button" || type === "submit" || type === "image") continue;
    if (!(name in fields)) fields[name] = attr(tag, "value") ?? "";
  }
  for (const sm of m[1].matchAll(/<select\b([^>]*)>([\s\S]*?)<\/select>/gi)) {
    const name = attr(`<select ${sm[1]}>`, "name");
    if (!name) continue;
    const opt = sm[2].match(/<option\b[^>]*\bselected\b[^>]*>/i)?.[0] ?? sm[2].match(/<option\b[^>]*>/i)?.[0];
    fields[name] = opt ? attr(opt, "value") ?? "" : "";
  }
  return fields;
}

/**
 * 자료상태 미리보기와 같은 방법으로 권별 상태를 받는다.
 * POST /search/searchStorageDetail.do (resultForm + rec_key, part) → { result: [ {청구기호, 자료있는곳, 자료상태, 반납예정일 …} ] }
 */
async function storageDetail(
  recKey: string,
  part: string,
  form: Record<string, string>,
  cookie?: string
): Promise<Copies | null> {
  const url = "https://sejong.nl.go.kr/search/searchStorageDetail.do";
  const r = await fetchPage(url, 8000, { ...form, rec_key: recKey, part }, {
    Accept: "application/json, text/javascript, */*; q=0.01",
    "X-Requested-With": "XMLHttpRequest",
    Referer: "https://sejong.nl.go.kr/search/searchStorage.do",
    ...(cookie ? { Cookie: cookie } : {}),
  });
  let data: any;
  try {
    data = JSON.parse(r.html);
  } catch {
    return null;
  }
  const rows: any[] = Array.isArray(data?.result) ? data.result : [];
  if (!rows.length) return null;
  // 권별 행 예: { shelv_STTUS_NM: "배가", opert_STTUS_NM: "배가완료", cnt_LON_RESVE: 0, shelf_CODE_NM: "일반자료실(2층)", … }
  //   배가(서가에 있음) = 대출 가능, 대출 · 대출중 = 대출 중, 그 밖(정리중 · 수리 · 분실 등) = 지금은 못 빌림
  let available = 0;
  let loaned = 0;
  let holds = 0;
  const dues: string[] = [];
  const brief: unknown[] = [];
  let shelf = "";
  let anyShelf = "";
  let stack = 0;
  let reservedFlag = 0;
  for (const row of rows) {
    const shelv = String(row?.shelv_STTUS_NM ?? "");
    const opert = String(row?.opert_STTUS_NM ?? "");
    const all = Object.values(row ?? {})
      .map((x) => String(x ?? ""))
      .join(" ");
    // 반납 예정일 칸에 날짜가 있으면 대출 중인 권
    const hasDue = Object.entries(row ?? {}).some(
      ([k, v]) => /rtur|retu|rtn|plan|expire|due/i.test(k) && /20\d{2}/.test(String(v ?? ""))
    );
    const where = String(row?.shelf_CODE_NM ?? "");
    if (/^대출/.test(shelv) || /대출\s*중/.test(all) || hasDue) loaned += 1;
    else if (/예약/.test(`${shelv} ${opert}`)) {
      // 예약자 몫으로 빼 둔 권
      reservedFlag += 1;
    }
    else if (/서고|신청\s*후/.test(`${all} ${where}`)) {
      // 서고 비치 — 온라인으로 신청하면 빌릴 수 있는 권
      available += 1;
      stack += 1;
      if (!shelf && where) shelf = where;
    } else if (/배가|비치|대출\s*가능|이용\s*가능/.test(shelv || all)) {
      available += 1;
      // 서가에 바로 있는 권의 자료실을 우선
      if (where && (!shelf || /서고/.test(shelf))) shelf = where;
    }
    if (!anyShelf && row?.shelf_CODE_NM) anyShelf = String(row.shelf_CODE_NM);
    // 예약 인원은 책(서지) 단위 값이 권마다 똑같이 반복돼 온다 → 더하지 않고 가장 큰 값
    holds = Math.max(holds, Number(row?.cnt_LON_RESVE ?? 0) || 0);
    // 반납 예정일: 이름에 return · rturn · plan · rtn 이 들어간 칸의 날짜
    for (const [k, v] of Object.entries(row ?? {})) {
      if (!/rtur|retu|rtn|plan|expire|due/i.test(k)) continue;
      const d = String(v ?? "").match(/(20\d{2})[.\-/]?(\d{2})[.\-/]?(\d{2})/);
      if (d) dues.push(`${d[1]}-${d[2]}-${d[3]}`);
    }
    // 진단용: 날짜처럼 보이는 칸 (반납 예정일 칸 이름 확인)
    const dates = Object.fromEntries(
      Object.entries(row ?? {}).filter(([, v]) => /^(20\d{2})[.\-/]?\d{2}[.\-/]?\d{2}/.test(String(v ?? "")))
    );
    brief.push({ shelv, opert, resv: row?.cnt_LON_RESVE, where: row?.shelf_CODE_NM, dates });
  }
  // 서가에 있는 권이라도 예약자가 기다리고 있으면 예약자 몫으로 빼 둔다 (도서관 화면의 '예약중').
  // 예약 인원(cnt_LON_RESVE)만큼 서가의 권을 예약 몫으로 돌리고, 남는 권만 대여가능.
  const waiting = Math.max(0, holds - reservedFlag);
  const heldFromShelf = Math.min(available, waiting);
  const freeNow = available - heldFromShelf;
  return {
    available: freeNow,
    loaned,
    reserved: reservedFlag + heldFromShelf,
    holds: holds || undefined,
    due: loaned && !freeNow ? dues.sort()[0] : undefined,
    total: rows.length,
    shelf: shelf || anyShelf || undefined,
    stack: Math.min(stack, freeNow),
    url,
    snippet: JSON.stringify(brief).slice(0, 600),
  };
}

interface Copies {
  /** 전체 권수 */
  total?: number;
  /** 그중 서고에 있어 온라인 신청 후 빌리는 권수 */
  stack?: number;
  /** 지금 서가에 있는 권이 놓인 자료실 */
  shelf?: string;
  available: number;
  loaned: number;
  /** 예약자 몫으로 묶여 있는 권 (도서관 화면의 '예약중') */
  reserved?: number;
  holds?: number;
  due?: string;
  url: string;
  snippet?: string;
}

/**
 * 상세정보 화면에서 권별 상태를 센다. 소장 정보 표가 있는 부분만 본다
 * (화면 다른 곳의 안내 문구 '대출가능'을 세지 않으려고).
 */
async function countCopies(link: string): Promise<Copies | null> {
  const url = new URL(link, "https://sejong.nl.go.kr/").toString();
  const page = await fetchPage(url, 8000);
  if (page.status >= 400) return null;
  const text = plainText(page.html.replace(/<!--|-->/g, " "));
  const start = text.search(/소장\s*정보|소장\s*사항|청구기호|등록번호|자료상태/);
  if (start < 0) return null;
  const area = text.slice(start, start + 4000);
  const available = (area.match(/대출\s*가능|비치\s*중/g) ?? []).length;
  const loaned = (area.match(/대출\s*중/g) ?? []).length;
  const holds = Number(area.match(/예약\s*(?:자|인원|건수)?\s*:?\s*(\d{1,3})\s*(?:명|건)/)?.[1] ?? 0) || undefined;
  const d = area.match(/반납\s*예정일?\s*:?\s*(\d{4})[.\-/](\d{1,2})[.\-/](\d{1,2})/);
  const due = d ? `${d[1]}-${d[2].padStart(2, "0")}-${d[3].padStart(2, "0")}` : undefined;
  if (!available && !loaned) return { available: 0, loaned: 0, url, snippet: area.slice(0, 400) };
  return { available, loaned, holds, due, url, snippet: area.slice(0, 400) };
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
    const author = String(req.query?.author ?? "").trim().slice(0, 60);
    const isbn = String(req.query?.isbn ?? "").replace(/[^0-9Xx]/g, "").slice(0, 13);
    if (!title) {
      res.status(400).json({ error: "title 이 필요합니다." });
      return;
    }
    let ebook: { has: boolean | null; where?: string; note?: string } = { has: null, note: "확인 불가" };

    // 전자책 여부만 — 검색 결과 한 번만 보고 끝 (권별 상세 조회를 건너뛰어 빠름)
    if (req.query?.only === "ebook") {
      try {
        const { html } = await searchLib("nl", title);
        const eb = matchItems(parseNlItems(html), title, true)[0];
        ebook = { has: !!eb, where: "국립세종" };
      } catch {
        /* 확인 불가 그대로 */
      }
      res.setHeader("Content-Type", "application/json; charset=utf-8");
      res.setHeader("Cache-Control", ebook.has === null ? "no-store" : "public, s-maxage=300");
      res.status(200).json({ ebook });
      return;
    }

    // 국립세종 — 책 단위로 나눠, 같은 제목의 종이책 · 전자책이 있는지 본다
    const runNl = async (): Promise<LibStatus & { items?: NlItem[]; copyPages?: unknown }> => {
      try {
        const firstAuthor = compact(
          author
            .split(/[,;·(/]/)[0]
            .replace(/지은이|옮긴이|지음|저자|글|그림|저|역|엮음|:/g, " ")
            .trim()
        );
        // 1) 제목으로  2) 못 찾으면 ISBN 으로  3) 그래도 없으면 괄호·권 번호를 뗀 제목으로 다시 검색
        const simple = coreTitle(title);
        const attempts: { q: string; by: "title" | "isbn" }[] = [{ q: title, by: "title" }];
        if (isbn.length >= 10) attempts.push({ q: isbn, by: "isbn" });
        if (simple && simple !== title) attempts.push({ q: simple, by: "title" });
        let html = "";
        let cookie: string | undefined;
        let items: NlItem[] = [];
        let prints: NlItem[] = [];
        let eb: NlItem | undefined;
        const tried: string[] = [];
        for (const a of attempts) {
          const r = await searchLib("nl", a.q);
          const its = parseNlItems(r.html);
          tried.push(`${a.by}:${a.q}→${its.length}`);
          if (!html) {
            html = r.html;
            cookie = r.cookie;
            items = its;
          }
          // 같은 제목의 다른 책이 섞이지 않게, 저자를 알면 그 저자의 책만 (못 찾으면 제목만으로)
          const titleMatches = a.by === "isbn" ? its.filter((it) => !/전자|오디오|웹|온라인/.test(it.kind)) : matchItems(its, title, false);
          const byAuthor = firstAuthor ? titleMatches.filter((it) => compact(it.author ?? "").includes(firstAuthor)) : [];
          eb = eb ?? matchItems(its, title, true)[0];
          if (titleMatches.length) {
            prints = byAuthor.length ? byAuthor : titleMatches;
            html = r.html;
            cookie = r.cookie;
            items = its;
            break;
          }
        }
        ebook = eb
          ? { has: true, where: "국립세종" }
          : { has: false, where: "국립세종" };
        if (!prints.length) {
          const base: LibStatus = { state: items.length || /검색/.test(html) ? "none" : "unknown" };
          return debug ? { ...base, items: items.slice(0, 8), tried } as never : base;
        }

        // 같은 제목 책들(최대 3종)의 상세정보에서 권별 상태를 센다 — 한 권이라도 대출가능이면 대여가능
        // 1) 자료상태 미리보기와 같은 경로, 2) 안 되면 상세정보 화면
        const form = resultFormFields(html);
        const targets = prints.slice(0, 3);
        const counted = (
          await Promise.allSettled(
            targets.map(async (p) => {
              if (p.recKey) {
                const viaAjax = await storageDetail(p.recKey, p.part ?? "", form, cookie).catch(() => null);
                if (viaAjax) return viaAjax;
              }
              return p.links[0] ? countCopies(p.links[0]) : null;
            })
          )
        )
          .map((r) => (r.status === "fulfilled" ? r.value : null))
          .filter((c): c is Copies => !!c);
        const available = counted.reduce((n, c) => n + c.available, 0);
        const loaned = counted.reduce((n, c) => n + c.loaned, 0);
        const total = counted.reduce((n, c) => n + (c.total ?? c.available + c.loaned), 0);
        const holds = counted.reduce((n, c) => n + (c.holds ?? 0), 0);
        const due = counted.map((c) => c.due).filter(Boolean).sort()[0];
        // 서가배치: 지금 빌릴 수 있는 권이 있는 자료실, 없으면 소장 자료실
        const where = counted.find((c) => c.available && c.shelf)?.shelf ?? counted[0]?.shelf ?? prints[0].where;
        const stack = counted.reduce((n, c) => n + (c.stack ?? 0), 0);
        const reserved = counted.reduce((n, c) => n + (c.reserved ?? 0), 0);
        const counts = {
          copies: total || undefined,
          availableCopies: available,
          stackCopies: stack || undefined,
          reservedCopies: reserved,
          holds,
          note: where,
        };
        let base: LibStatus;
        if (available > 0) base = { state: "available", ...counts };
        else if (loaned > 0 || reserved > 0) base = { state: "loaned", ...counts, due };
        else if (total > 0) base = { state: "noloan", ...counts }; // 정리중 · 수리 등으로 지금은 못 빌림
        else base = { state: "owned", note: where }; // 소장은 확인, 대출 상태는 못 읽음
        if (!debug) return base;
        // 진단: 첫 번째 같은 제목 책의 원래 화면 조각과, 그 안 버튼이 부르는 스크립트 함수 정의
        const rawChunk =
          html
            .split("도서명[")
            .slice(1)
            .find((r) => r.startsWith(prints[0].name)) ?? "";
        const raw = rawChunk.slice(0, 3500).replace(/\s+/g, " ");
        const fnNames = [
          ...new Set([...rawChunk.matchAll(/(?:onclick|href)\s*=\s*["'](?:javascript:)?\s*([A-Za-z_$][\w$.]*)\s*\(/gi)].map((m) => m[1])),
        ].slice(0, 6);
        const defs: { fn: string; src: string; def: string }[] = [];
        const findDef = (code: string, src: string) => {
          for (const fn of fnNames) {
            const name = fn.split(".").pop()!;
            const i = code.search(new RegExp(`function\\s+${name}\\s*\\(|${name}\\s*[:=]\\s*function`));
            if (i >= 0) defs.push({ fn, src, def: code.slice(i, i + 1500).replace(/\s+/g, " ") });
          }
        };
        findDef(html, "검색 결과 화면");
        const srcs = [...html.matchAll(/<script[^>]+src=["']([^"']+)["']/gi)]
          .map((m) => new URL(m[1], "https://sejong.nl.go.kr/").toString())
          .filter((u) => u.includes("sejong.nl.go.kr") && !/jquery|swiper|slick|bootstrap/i.test(u))
          .slice(0, 12);
        await Promise.all(
          srcs.map(async (u) => {
            try {
              findDef((await fetchPage(u, 6000)).html, u);
            } catch {
              /* 다음 파일 */
            }
          })
        );
        return { ...base, items: prints, copyPages: counted, raw, fnNames, fnDefs: defs.slice(0, 6) } as never;
      } catch (err: any) {
        return { state: "unknown", note: `사이트 접속 안 됨 (${String(err?.message ?? err).slice(0, 80)})` };
      }
    };
    const runCity = async (): Promise<LibStatus & { snippet?: string }> => {
      try {
        const { html } = await searchLib("city", title);
        const r = classify(html, title);
        return debug ? r : { ...r, snippet: undefined };
      } catch {
        return { state: "unknown", note: "도서관 사이트가 외부 조회를 막고 있어요" };
      }
    };
    // 지금은 국립세종만 보여준다 (세종시립은 외부 조회를 막고 있음). city=1 이면 세종시립도 시도
    const [nl, city] = await Promise.all([
      runNl(),
      req.query?.city === "1" ? runCity() : Promise.resolve<LibStatus>({ state: "unknown", note: "조회 안 함" }),
    ]);
    const anyKnown = nl.state !== "unknown" || city.state !== "unknown";
    res.setHeader("Content-Type", "application/json; charset=utf-8");
    res.setHeader("Cache-Control", anyKnown ? "public, s-maxage=300" : "no-store");
    res.status(200).json({ nl, city, ebook });
    return;
  }

  if (mode === "probe2") {
    // '자료상태 미리보기'가 어디서 대출 상태를 불러오는지, 세종시립 접속, 세종 전자도서관 검색 방식을 점검
    const out: Record<string, unknown> = { region: process.env.VERCEL_REGION ?? "unknown" };
    const nlProbe = async () => {
      const r: Record<string, unknown> = {};
      try {
        const { html } = await searchLib("nl", "침묵의 봄");
        const at = html.indexOf("자료상태");
        r.rawAround = at >= 0 ? html.slice(Math.max(0, at - 1800), at + 600).replace(/\s+/g, " ") : null;
        const fnNames = [...(r.rawAround as string ?? "").matchAll(/(?:onclick|href)=["'](?:javascript:)?\s*([A-Za-z_$][\w$]*)\s*\(/gi)].map((m) => m[1]);
        r.fnNames = [...new Set(fnNames)];
        // 같은 화면 안의 함수 정의
        r.inlineDefs = (r.fnNames as string[]).map((fn) => {
          const i = html.search(new RegExp(`function\\s+${fn}\\s*\\(|${fn}\\s*=\\s*function`));
          return { fn, def: i >= 0 ? html.slice(i, i + 1200).replace(/\s+/g, " ") : null };
        });
        // 외부 스크립트 안의 함수 정의
        const srcs = [...html.matchAll(/<script[^>]+src=["']([^"']+)["']/gi)]
          .map((m) => new URL(m[1], "https://sejong.nl.go.kr/").toString())
          .filter((u) => u.includes("sejong.nl.go.kr") && !/jquery|swiper|slick|bootstrap/i.test(u))
          .slice(0, 12);
        r.scripts = srcs;
        const defs: unknown[] = [];
        await Promise.all(
          srcs.map(async (u) => {
            try {
              const js = (await fetchPage(u, 6000)).html;
              for (const fn of r.fnNames as string[]) {
                const i = js.search(new RegExp(`function\\s+${fn}\\s*\\(|${fn}\\s*[:=]\\s*function`));
                if (i >= 0) defs.push({ src: u, fn, def: js.slice(i, i + 1500).replace(/\s+/g, " ") });
              }
            } catch {
              /* 다음 파일 */
            }
          })
        );
        r.scriptDefs = defs;
        // 상세정보 화면에 대출 상태가 있는지
        const detail = html.match(/href=["']([^"']*(?:Detail|detail)[^"']*)["']/)?.[1];
        if (detail) {
          const u = new URL(detail.replace(/&amp;/g, "&"), "https://sejong.nl.go.kr/").toString();
          try {
            const d = await fetchPage(u, 8000);
            const t = plainText(d.html);
            const i = t.search(/대출\s*가능|대출\s*중|자료상태|소장\s*정보/);
            r.detail = { url: u, status: d.status, around: i >= 0 ? t.slice(Math.max(0, i - 200), i + 600) : t.slice(0, 400) };
          } catch (err: any) {
            r.detail = { url: u, error: String(err?.message ?? err) };
          }
        }
      } catch (err: any) {
        r.error = String(err?.message ?? err);
      }
      return r;
    };
    const cityProbe = async () => {
      const targets = ["https://lib.sejong.go.kr/", "https://www.sejong.go.kr/", "https://ebook.sejong.go.kr/library/"];
      const rs = await Promise.allSettled(targets.map((u) => fetchPage(u, 15000)));
      return Object.fromEntries(
        targets.map((u, i) => {
          const r = rs[i];
          if (r.status === "rejected") return [u, { error: String(r.reason?.message ?? r.reason) }];
          const html = r.value.html;
          return [
            u,
            {
              status: r.value.status,
              finalUrl: r.value.url,
              title: html.match(/<title>([^<]*)<\/title>/i)?.[1]?.trim(),
              forms: findSearchForms(html, r.value.url).slice(0, 2),
              searchHints: [...html.matchAll(/["']([^"'\s]*(?:search|Search|srch|keyword)[^"'\s]*)["']/g)]
                .map((m) => m[1])
                .filter((v, k, arr) => arr.indexOf(v) === k)
                .slice(0, 20),
            },
          ];
        })
      );
    };
    const [nlR, cityR] = await Promise.all([nlProbe(), cityProbe()]);
    out.nl = nlR;
    out.sites = cityR;
    res.setHeader("Cache-Control", "no-store");
    res.setHeader("Content-Type", "application/json; charset=utf-8");
    res.status(200).send(JSON.stringify(out, null, 2));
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
