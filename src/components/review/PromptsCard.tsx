import { useState } from "react";
import type { Book } from "../../types";
import { useLibraryStore } from "../../store/useLibraryStore";
import { fetchReadingPrompts, generateReadingPrompts } from "../../lib/readingPrompts";

/**
 * 서평 기반 생각거리 — 저장한 뒤에도(읽는 중에도) 질문을 바꿀 수 있다.
 * - 새 질문 받기(AI) · 질문 직접 고치기
 * - 바꾸기 전 질문과 답변은 보관했다가 되돌릴 수 있다
 */
export default function PromptsCard({ book }: { book: Book }) {
  const updateBook = useLibraryStore((s) => s.updateBook);
  const [loading, setLoading] = useState(false);
  const [note, setNote] = useState<string | null>(null);
  const [editing, setEditing] = useState<number | null>(null);
  const [draft, setDraft] = useState("");
  const [showHistory, setShowHistory] = useState(false);

  const prompts = book.readingPrompts?.questions ?? [];
  const answers = book.promptAnswers ?? [];
  const history = book.promptHistory ?? [];

  function setAnswer(i: number, v: string) {
    const next = [...answers];
    while (next.length < prompts.length) next.push("");
    next[i] = v;
    updateBook(book.id, { promptAnswers: next });
  }

  /** 지금 질문 묶음을 보관하고 새 묶음으로 */
  function replaceWith(questions: string[], restoredAnswers?: string[]) {
    const keep = prompts.length
      ? [{ questions: prompts, answers: answers.some((a) => a?.trim()) ? answers : undefined, at: new Date().toISOString() }, ...history]
      : history;
    updateBook(book.id, {
      readingPrompts: { ...(book.readingPrompts ?? {}), questions },
      promptAnswers: restoredAnswers ?? [],
      promptHistory: keep.slice(0, 10),
    });
  }

  async function renew() {
    if (answers.some((a) => a?.trim()) && !window.confirm("새 질문으로 바꿀까요?\n지금 질문과 답변은 '이전 질문'에 보관돼요.")) return;
    setLoading(true);
    setNote(null);
    try {
      const r = await fetchReadingPrompts({ title: book.title, author: book.author, description: book.description, categories: book.tags });
      if (r.source === "local" && r.error) {
        setNote(r.error === "quota" ? "AI 사용량이 잠시 초과됐어요. 기본 질문으로 바꿨어요." : "AI 질문을 못 받아 기본 질문으로 바꿨어요.");
      }
      replaceWith(r.prompts.questions);
    } catch {
      replaceWith(generateReadingPrompts({ title: book.title, author: book.author, description: book.description }).questions);
      setNote("통신이 안 돼 기본 질문으로 바꿨어요.");
    } finally {
      setLoading(false);
    }
  }

  function saveEdit(i: number) {
    const v = draft.trim();
    if (v) {
      const q = [...prompts];
      q[i] = v;
      updateBook(book.id, { readingPrompts: { ...(book.readingPrompts ?? {}), questions: q } });
    }
    setEditing(null);
  }

  function restore(idx: number) {
    const h = history[idx];
    const rest = history.filter((_, i) => i !== idx);
    const keep = prompts.length ? [{ questions: prompts, answers: answers.some((a) => a?.trim()) ? answers : undefined, at: new Date().toISOString() }, ...rest] : rest;
    updateBook(book.id, {
      readingPrompts: { ...(book.readingPrompts ?? {}), questions: h.questions },
      promptAnswers: h.answers ?? [],
      promptHistory: keep.slice(0, 10),
    });
    setShowHistory(false);
  }

  return (
    <div className="rounded-xl border-2 border-emerald-200 bg-emerald-50/60 p-4 shadow-sm">
      <div className="mb-3 flex items-center gap-2">
        <span className="text-lg">📖</span>
        <p className="flex-1 font-serif text-sm font-bold text-emerald-900">서평으로 보는 생각거리</p>
        <button
          onClick={() => void renew()}
          disabled={loading}
          className="rounded-full border border-emerald-600 bg-white px-3 py-1.5 text-[12px] font-bold text-emerald-700 disabled:opacity-50"
        >
          {loading ? "받는 중…" : prompts.length ? "🔄 새 질문 받기" : "✨ 질문 받기"}
        </button>
      </div>
      {note && <p className="mb-2 text-[12px] text-amber-700">{note}</p>}

      {prompts.length === 0 && !loading && (
        <p className="text-sm text-stone-500">서평에서 자주 이야기되는 쟁점으로 질문 3가지를 받아 보세요.</p>
      )}

      <div className="space-y-4">
        {prompts.map((q, i) => (
          <div key={i} className="rounded-lg bg-white/70 p-3">
            {editing === i ? (
              <div className="flex flex-col gap-2">
                <textarea
                  autoFocus
                  value={draft}
                  onChange={(e) => setDraft(e.target.value)}
                  rows={2}
                  className="w-full rounded border border-emerald-400 bg-white p-2 text-sm"
                />
                <div className="flex justify-end gap-2">
                  <button onClick={() => setEditing(null)} className="rounded-full px-3 py-1 text-[12px] text-stone-500">
                    취소
                  </button>
                  <button onClick={() => saveEdit(i)} className="rounded-full bg-emerald-600 px-3 py-1 text-[12px] font-bold text-white">
                    저장
                  </button>
                </div>
              </div>
            ) : (
              <div className="flex items-start gap-2">
                <p className="flex-1 text-sm leading-relaxed text-stone-800">
                  <span className="mr-1 font-bold text-emerald-800">Q{i + 1}.</span>
                  {q}
                </p>
                <button
                  onClick={() => {
                    setEditing(i);
                    setDraft(q);
                  }}
                  aria-label={`질문 ${i + 1} 고치기`}
                  className="flex-none rounded-full px-2 py-0.5 text-[12px] text-stone-400 active:bg-stone-100"
                >
                  ✎
                </button>
              </div>
            )}
            <textarea
              className="mt-2 w-full resize-y rounded border border-stone-200 bg-white p-3 text-sm leading-relaxed"
              rows={6}
              value={answers[i] ?? ""}
              onChange={(e) => setAnswer(i, e.target.value)}
              placeholder="생각을 자유롭게 적어보세요. 오른쪽 아래 모서리로 크기 조절 가능해요."
            />
          </div>
        ))}
      </div>

      {book.readingPrompts?.coreTheme && (
        <p className="mt-3 border-t border-emerald-200 pt-2 text-sm text-stone-600">
          <span className="mr-1 font-medium text-amber-700">핵심 주제.</span>
          {book.readingPrompts.coreTheme}
        </p>
      )}

      {history.length > 0 && (
        <div className="mt-3 border-t border-emerald-200 pt-2">
          <button onClick={() => setShowHistory((v) => !v)} className="text-[12px] font-semibold text-emerald-800">
            이전 질문 {history.length}묶음 {showHistory ? "▴" : "▾"}
          </button>
          {showHistory && (
            <ul className="mt-2 space-y-2">
              {history.map((h, i) => (
                <li key={h.at + i} className="rounded-lg bg-white/60 p-2.5 text-[12px] text-stone-600">
                  {h.questions.map((q, j) => (
                    <p key={j} className="truncate">
                      Q{j + 1}. {q}
                    </p>
                  ))}
                  <div className="mt-1 flex items-center justify-between">
                    <span className="text-stone-400">
                      {new Date(h.at).toLocaleDateString("ko-KR")} {h.answers ? "· 답변 있음" : ""}
                    </span>
                    <button onClick={() => restore(i)} className="font-bold text-emerald-700">
                      이 질문으로 되돌리기
                    </button>
                  </div>
                </li>
              ))}
            </ul>
          )}
        </div>
      )}
    </div>
  );
}
