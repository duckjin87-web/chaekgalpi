import { useEffect, useState } from "react";
import { countsOf, downloadJson, readRaw } from "../lib/backup";
import {
  EMAIL_RE,
  loadAuto,
  loadAutoLog,
  loadEmail,
  saveAuto,
  saveEmail,
  sendBackupEmail,
  serverConfigured,
} from "../lib/emailBackup";

/** 수동 백업: 파일로 내려받기 + 메일로 보내기 */
export default function BackupPanel() {
  const [email, setEmail] = useState(loadEmail);
  const [configured, setConfigured] = useState<boolean | null>(null);
  const [sending, setSending] = useState(false);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [auto, setAuto] = useState(loadAuto);
  const autoLog = loadAutoLog();

  useEffect(() => {
    void serverConfigured().then(setConfigured);
  }, []);

  const raw = readRaw();
  const counts = countsOf(raw);
  const emailValid = EMAIL_RE.test(email.trim());

  async function send() {
    if (!raw) return;
    const to = email.trim();
    if (!EMAIL_RE.test(to)) {
      setMsg({ ok: false, text: "메일 주소 형식을 확인해 주세요." });
      return;
    }
    saveEmail(to); // 다음에 다시 입력하지 않도록 기억
    setSending(true);
    setMsg(null);
    try {
      await sendBackupEmail(raw, to);
      setMsg({ ok: true, text: `${to} 로 백업 파일을 보냈습니다.` });
    } catch (e) {
      setMsg({ ok: false, text: e instanceof Error ? e.message : String(e) });
    } finally {
      setSending(false);
    }
  }

  return (
    <div className="space-y-3">

      {msg && (
        <p className={`note ${msg.ok ? "note-ok" : "note-bad"}`}>
          {msg.text}
        </p>
      )}

      {/* 데이터 내려받기 */}
      <section className="paper-card p-4">
        <h2 className="card-title">파일로 내려받기</h2>
        <p className="helper mb-3 mt-0.5">
          책 {counts.books}권 · 마인드맵 {counts.mindMaps}개 · 독후감 {counts.reviews}개
        </p>
        <button
          disabled={!raw}
          onClick={() => raw && downloadJson(raw)}
          className="btn btn-primary w-full"
        >
          백업 파일 내려받기 (.json)
        </button>
      </section>

      {/* 메일로 발송하기 */}
      <section className="paper-card p-4">
        <h2 className="card-title mb-2">메일로 보내기</h2>
        {configured === false && (
          <p className="note note-warn mb-3">
            서버에 메일 발송 설정이 아직 없습니다. Vercel 환경변수 <code>GMAIL_USER</code>,{" "}
            <code>GMAIL_APP_PASSWORD</code> 를 등록하면 메일 발송이 동작합니다.
          </p>
        )}
        <label htmlFor="backup-email" className="field-label">받을 메일 주소</label>
        <input
          id="backup-email"
          type="email"
          inputMode="email"
          autoComplete="email"
          value={email}
          onChange={(e) => setEmail(e.target.value)}
          placeholder="example@gmail.com"
          className="field w-full"
        />
        <button
          disabled={!raw || !emailValid || sending || configured === false}
          onClick={send}
          className="btn btn-secondary mt-2 w-full"
        >
          {sending ? "보내는 중…" : "메일로 보내기"}
        </button>

        {/* 자동 백업 */}
        <label className="stat mt-3 flex items-start gap-2.5">
          <input
            type="checkbox"
            checked={auto}
            onChange={(e) => {
              setAuto(e.target.checked);
              saveAuto(e.target.checked);
              if (e.target.checked && emailValid) saveEmail(email.trim());
            }}
            className="mt-0.5 h-4 w-4 accent-emerald-700"
          />
          <span className="text-[13px] leading-relaxed text-stone-700">
            <b>앱을 열 때 자동으로 메일 백업</b> (하루 한 번)
            <br />
            <span className="text-stone-500">
              {loadEmail() ? `받는 주소: ${loadEmail()}` : "위 주소로 한 번 '메일로 보내기'를 하면 그 주소로 자동 백업돼요."}
              {autoLog &&
                ` · 마지막 자동 백업 ${new Date(autoLog.at).toLocaleString("ko-KR", { month: "numeric", day: "numeric", hour: "numeric", minute: "2-digit" })} ${autoLog.ok ? `성공 (책 ${autoLog.books}권)` : `실패: ${autoLog.error}`}`}
            </span>
          </span>
        </label>
      </section>
    </div>
  );
}
