import { useEffect, useRef, useState } from "react";
import { countsOf, downloadJson, normalizeImport, readRaw, restoreAndReload } from "../lib/backup";
import { listSnapshots, loadSnapshot, takeSnapshot, type SnapshotInfo } from "../lib/snapshots";
import { confirmDialog } from "../store/useDialogStore";
import BackupPanel from "../components/BackupPanel";
import BookmoryImport from "../components/BookmoryImport";

export default function RecoverPage() {
  const [note, setNote] = useState<string | null>(null);
  const fileRef = useRef<HTMLInputElement>(null);

  const [snaps, setSnaps] = useState<SnapshotInfo[]>([]);
  useEffect(() => {
    void listSnapshots().then(setSnaps);
  }, []);

  /** 지금 상태를 파일과 기기 보관함에 남긴 뒤 바꾼다 */
  async function restore(text: string, from: string) {
    const json = normalizeImport(text);
    const c = countsOf(json);
    const raw = readRaw();
    const ok = await confirmDialog({
      title: "이 내용으로 되돌릴까요?",
      body: `${from}\n책 ${c.books}권 · 마인드맵 ${c.mindMaps}개 · 독후감 ${c.reviews}개\n\n지금 저장된 책 ${countsOf(raw).books}권을 덮어써요. 지금 상태는 먼저 파일로 내려받아 둡니다.`,
      ok: "되돌리기",
      danger: true,
    });
    if (!ok) return;
    if (raw) {
      await takeSnapshot(raw);
      downloadJson(raw, "chaekgalpi-before-restore.json");
    }
    restoreAndReload(json);
  }

  async function attempt(job: () => Promise<void>) {
    setNote(null);
    try {
      await job();
    } catch (e) {
      setNote(`되돌리지 못했어요: ${e instanceof Error ? e.message : String(e)}`);
    }
  }

  return (
    <div className="paper-texture min-h-screen px-5 pb-28 pt-4 text-stone-800">
      <header className="page-head">
        <div>
          <span className="page-eyebrow">내 기록 지키기</span>
          <h1 className="page-title">백업</h1>
        </div>
      </header>

      <BackupPanel />

      <section className="paper-card mt-3 p-4">
        <h2 className="card-title">되돌리기</h2>
        <p className="helper mt-0.5">이 기기에 날마다 자동으로 한 벌씩 보관해요 (최근 7벌). 파일로도 되돌릴 수 있어요.</p>
        {note && <p className="note note-bad mt-3">{note}</p>}
        {snaps.length > 0 && (
          <ul className="mt-2 divide-y divide-stone-100">
            {snaps.map((s) => (
              <li key={s.key} className="flex items-center gap-3 py-2">
                <div className="min-w-0 flex-1">
                  <p className="text-[14px] font-semibold text-stone-800">
                    {new Date(s.at).toLocaleString("ko-KR", { month: "long", day: "numeric", weekday: "short", hour: "numeric", minute: "2-digit" })}
                  </p>
                  <p className="helper">
                    책 {s.books}권 · 마인드맵 {s.mindMaps}개 · 독후감 {s.reviews}개
                  </p>
                </div>
                <button
                  onClick={() =>
                    void attempt(async () => {
                      const raw = await loadSnapshot(s.key);
                      if (!raw) throw new Error("보관된 내용을 찾을 수 없어요");
                      await restore(raw, `${new Date(s.at).toLocaleString("ko-KR")} 보관본`);
                    })
                  }
                  className="btn btn-sm btn-secondary"
                >
                  되돌리기
                </button>
              </li>
            ))}
          </ul>
        )}
        <button onClick={() => fileRef.current?.click()} className="btn btn-secondary mt-3 w-full">
          백업 파일(.json)에서 되돌리기
        </button>
        <input
          ref={fileRef}
          type="file"
          accept="application/json,.json"
          className="hidden"
          onChange={(e) => {
            const f = e.target.files?.[0];
            if (f) void attempt(async () => restore(await f.text(), f.name));
            e.target.value = "";
          }}
        />
      </section>

      <BookmoryImport />
    </div>
  );
}
