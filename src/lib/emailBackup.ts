/**
 * 메일 백업 (수동 + 앱을 열 때 하루 한 번 자동)
 *
 * 버튼을 누르면 입력한 주소로 백업 파일을 보낸다.
 * 실제 발송은 /api/backup-email (Gmail SMTP)이 한다.
 */

const EMAIL_KEY = "chaekgalpi-backup-email";

export const EMAIL_RE = /^[^\s@<>()",;]+@[^\s@<>()",;]+\.[^\s@<>()",;]+$/;

export function loadEmail(): string {
  try {
    return localStorage.getItem(EMAIL_KEY) ?? "";
  } catch {
    return "";
  }
}

export function saveEmail(email: string) {
  try {
    localStorage.setItem(EMAIL_KEY, email);
  } catch {
    /* 주소 기억은 편의 기능이라 실패해도 넘어간다 */
  }
}

async function gzip(text: string): Promise<Blob | null> {
  if (typeof CompressionStream === "undefined") return null;
  try {
    const stream = new Blob([text]).stream().pipeThrough(new CompressionStream("gzip"));
    return await new Response(stream).blob();
  } catch {
    return null;
  }
}

/** 서버에 메일 발송 설정이 되어 있는지 (확인 실패 시 null) */
export async function serverConfigured(): Promise<boolean | null> {
  try {
    const r = await fetch("/api/backup-email", { cache: "no-store" });
    if (!r.ok) return null;
    const j = await r.json();
    return Boolean(j.configured);
  } catch {
    return null;
  }
}

/** 백업 파일을 메일로 보낸다. 실패하면 Error를 던진다. */
export async function sendBackupEmail(json: string, to: string, auto = false): Promise<void> {
  if (!EMAIL_RE.test(to)) throw new Error("메일 주소가 올바르지 않습니다.");
  const compressed = await gzip(json);
  const res = await fetch("/api/backup-email", {
    method: "POST",
    headers: {
      "Content-Type": "application/octet-stream",
      "x-backup-to": to,
      "x-backup-encoding": compressed ? "gzip" : "identity",
      ...(auto ? { "x-backup-kind": "auto" } : {}),
    },
    body: compressed ?? new Blob([json]),
  });
  let body: { ok?: boolean; error?: string } = {};
  try {
    body = await res.json();
  } catch {
    /* 본문이 JSON이 아닐 때 */
  }
  if (!res.ok || !body.ok) {
    if (res.status === 413) throw new Error("백업 파일이 너무 큽니다 (사진을 줄여 주세요).");
    throw new Error(body.error ?? `발송 실패 (HTTP ${res.status})`);
  }
}

/* ── 자동 메일 백업: 앱을 열 때 하루 한 번, 저장해 둔 주소로 ── */
const AUTO_KEY = "chaekgalpi-backup-auto";
const AUTO_LOG = "chaekgalpi-backup-auto-log";

export type AutoLog = { at: string; ok: boolean; books?: number; error?: string };

export function loadAuto(): boolean {
  try {
    return localStorage.getItem(AUTO_KEY) !== "off";
  } catch {
    return true;
  }
}
export function saveAuto(on: boolean) {
  try {
    localStorage.setItem(AUTO_KEY, on ? "on" : "off");
  } catch {
    /* 무시 */
  }
}
export function loadAutoLog(): AutoLog | null {
  try {
    return JSON.parse(localStorage.getItem(AUTO_LOG) ?? "null") as AutoLog | null;
  } catch {
    return null;
  }
}
function saveAutoLog(l: AutoLog) {
  try {
    localStorage.setItem(AUTO_LOG, JSON.stringify(l));
  } catch {
    /* 무시 */
  }
}
const localDay = (d: Date) => `${d.getFullYear()}-${d.getMonth() + 1}-${d.getDate()}`;

let running = false;
/**
 * 앱을 열 때 호출. 주소가 있고 자동 백업이 켜져 있으며 오늘 아직 성공하지 않았으면 보낸다.
 * 책이 하나도 없으면(빈 데이터) 보내지 않는다.
 */
export async function autoBackupOnOpen(readRaw: () => string | null, countBooks: (raw: string | null) => number) {
  if (running) return;
  const to = loadEmail().trim();
  if (!to || !EMAIL_RE.test(to) || !loadAuto()) return;
  const last = loadAutoLog();
  if (last?.ok && localDay(new Date(last.at)) === localDay(new Date())) return;
  // 실패했으면 1시간 뒤에 다시 시도
  if (last && !last.ok && Date.now() - new Date(last.at).getTime() < 3600_000) return;
  const raw = readRaw();
  const books = countBooks(raw);
  if (!raw || books === 0) return;
  running = true;
  try {
    await sendBackupEmail(raw, to, true);
    saveAutoLog({ at: new Date().toISOString(), ok: true, books });
  } catch (e) {
    saveAutoLog({ at: new Date().toISOString(), ok: false, books, error: e instanceof Error ? e.message : String(e) });
  } finally {
    running = false;
  }
}
