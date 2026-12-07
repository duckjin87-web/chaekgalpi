import { useMemo, useState } from "react";
import type { Book } from "../../types";
import { useLibraryStore } from "../../store/useLibraryStore";
import { DEFAULT_GOAL_MIN, dayKey, fmtDuration, sessionStats, sumStats } from "../../lib/readingTime";

interface Props {
  books: Book[];
  /** 달력에서 보고 있는 달 (월간 · 연간 기준) */
  month: Date;
}

const won = (n: number) => n.toLocaleString("ko-KR");

function Ring({ ratio, label }: { ratio: number; label?: string }) {
  const r = 24;
  const c = 2 * Math.PI * r;
  const pct = Math.round(Math.min(1, Math.max(0, ratio)) * 100);
  return (
    <div className="relative grid h-[60px] w-[60px] flex-none place-items-center">
      <svg width="60" height="60" viewBox="0 0 60 60" className="-rotate-90">
        <circle cx="30" cy="30" r={r} fill="none" stroke="rgb(var(--accent-600) / 0.14)" strokeWidth="6" />
        <circle cx="30" cy="30" r={r} fill="none" stroke="rgb(var(--accent-600))" strokeWidth="6" strokeLinecap="round" strokeDasharray={c} strokeDashoffset={c * (1 - pct / 100)} />
      </svg>
      <span className="absolute text-[12px] font-bold text-stone-800">{label ?? `${pct}%`}</span>
    </div>
  );
}

function Bars({ values, labels, highlight }: { values: number[]; labels?: (string | null)[]; highlight?: number }) {
  const max = Math.max(1, ...values);
  return (
    <div className="mt-3">
      <div className="flex h-[64px] items-end gap-[3px]">
        {values.map((v, i) => (
          <div
            key={i}
            className={`flex-1 rounded-t-[3px] ${i === highlight ? "bg-emerald-600" : v ? "bg-stone-400/70" : "bg-stone-200"}`}
            style={{ height: v ? `${Math.max(6, (v / max) * 100)}%` : 3 }}
            title={labels?.[i] ?? undefined}
          />
        ))}
      </div>
      {labels && (
        <div className="mt-1 flex gap-[3px]">
          {labels.map((l, i) => (
            <span key={i} className="flex-1 text-center text-[9px] text-stone-400">
              {l ?? ""}
            </span>
          ))}
        </div>
      )}
    </div>
  );
}

function Card({ title, sub, right, children }: { title: string; sub: string; right?: React.ReactNode; children?: React.ReactNode }) {
  return (
    <section className="paper-card rounded-2xl p-4">
      <div className="flex items-start gap-3">
        <div className="min-w-0 flex-1">
          <h4 className="text-[17px] font-bold text-ink">{title}</h4>
          <p className="mt-0.5 text-[13px] text-stone-500">{sub}</p>
        </div>
        {right}
      </div>
      {children}
    </section>
  );
}

/** 북모리식 통계: 일간 · 월간 · 연간 · 누적 */
export default function StatsPanel({ books, month }: Props) {
  const goalMin = useLibraryStore((s) => s.dailyGoalMin) ?? DEFAULT_GOAL_MIN;
  const yearlyGoals = useLibraryStore((s) => s.yearlyGoals);
  const setYearlyGoal = useLibraryStore((s) => s.setYearlyGoal);
  const [day, setDay] = useState(() => new Date());

  const stats = useMemo(() => sessionStats(books), [books]);
  const byId = useMemo(() => new Map(books.map((b) => [b.id, b])), [books]);

  // 일간
  const dk = dayKey(day);
  const today = stats.filter((s) => dayKey(s.start) === dk);
  const t = sumStats(today);
  const todayBooks = [...new Set(today.map((s) => s.bookId))].map((id) => byId.get(id)).filter(Boolean) as Book[];
  const isToday = dk === dayKey(new Date());

  // 월간
  const y = month.getFullYear();
  const m = month.getMonth();
  const days = new Date(y, m + 1, 0).getDate();
  const inMonth = stats.filter((s) => s.start.getFullYear() === y && s.start.getMonth() === m);
  const mSum = sumStats(inMonth);
  const perDay = Array.from({ length: days }, (_, i) =>
    inMonth.filter((s) => s.start.getDate() === i + 1).reduce((a, s) => a + s.sec, 0)
  );
  const nowD = new Date();
  const isThisMonth = nowD.getFullYear() === y && nowD.getMonth() === m;

  // 연간 — 완독 권수
  const finishedIn = (b: Book) => (b.status === "완독" ? new Date(b.finishDate ?? b.createdAt) : null);
  const perMonthBooks = Array.from({ length: 12 }, (_, i) =>
    books.filter((b) => {
      const d = finishedIn(b);
      return d && d.getFullYear() === y && d.getMonth() === i;
    }).length
  );
  const yearBooks = perMonthBooks.reduce((a, n) => a + n, 0);
  const yearGoal = yearlyGoals?.[String(y)];
  const ySum = sumStats(stats.filter((s) => s.start.getFullYear() === y));

  // 누적 — 연도별 독서 시간
  const all = sumStats(stats);
  const years = [...new Set(stats.map((s) => s.start.getFullYear()))].sort();
  const perYear = years.map((yy) => stats.filter((s) => s.start.getFullYear() === yy).reduce((a, s) => a + s.sec, 0));

  function editYearGoal() {
    const v = window.prompt(`${y}년 완독 목표(권)`, String(yearGoal ?? 50));
    const n = Number(v);
    if (v != null && n > 0) setYearlyGoal(y, n);
  }

  const shift = (n: number) => setDay((d) => new Date(d.getFullYear(), d.getMonth(), d.getDate() + n));

  return (
    <div className="flex flex-col gap-3">
      <Card
        title="일간 통계"
        sub={`${day.getFullYear()}. ${day.getMonth() + 1}. ${day.getDate()}.${isToday ? " (오늘)" : ""}`}
        right={<Ring ratio={t.sec / (goalMin * 60)} />}
      >
        <div className="mt-2 flex items-center gap-2">
          <button onClick={() => shift(-1)} aria-label="전날" className="grid h-7 w-7 place-items-center rounded-full border border-stone-300 text-stone-600">‹</button>
          <button onClick={() => shift(1)} disabled={isToday} aria-label="다음날" className="grid h-7 w-7 place-items-center rounded-full border border-stone-300 text-stone-600 disabled:opacity-30">›</button>
          <span className="ml-1 text-[13px] text-stone-600">
            {today.length ? `${won(t.pages)}페이지, ${fmtDuration(t.sec)} 읽었어요.` : "읽은 기록이 없어요."}
          </span>
        </div>
        {todayBooks.length > 0 && (
          <ul className="mt-2 flex flex-col gap-1">
            {todayBooks.map((b) => {
              const s = sumStats(today.filter((x) => x.bookId === b.id));
              return (
                <li key={b.id} className="flex items-center justify-between text-[12px] text-stone-600">
                  <span className="truncate">{b.title}</span>
                  <span className="flex-none pl-2 tabular-nums">{s.pages ? `${s.pages}쪽 · ` : ""}{fmtDuration(s.sec)}</span>
                </li>
              );
            })}
          </ul>
        )}
      </Card>

      <Card
        title="월간 통계"
        sub={`${m + 1}월 · ${won(mSum.pages)}페이지, ${fmtDuration(mSum.sec)} 읽었어요.`}
        right={<Ring ratio={mSum.sec / (goalMin * 60 * days)} />}
      >
        <Bars
          values={perDay}
          highlight={isThisMonth ? nowD.getDate() - 1 : undefined}
          labels={perDay.map((_, i) => (i === 0 || (i + 1) % 5 === 0 ? String(i + 1) : null))}
        />
        <p className="mt-1.5 text-[11px] text-stone-400">목표: 하루 {goalMin}분 × {days}일 기준</p>
      </Card>

      <Card
        title="연간 통계"
        sub={`${y}년 · ${yearBooks}권 읽었어요. (${fmtDuration(ySum.sec)})`}
        right={
          <button onClick={editYearGoal} aria-label="연간 목표 바꾸기">
            <Ring ratio={yearGoal ? yearBooks / yearGoal : 0} label={yearGoal ? undefined : "목표"} />
          </button>
        }
      >
        <Bars
          values={perMonthBooks}
          highlight={nowD.getFullYear() === y ? nowD.getMonth() : undefined}
          labels={perMonthBooks.map((_, i) => `${i + 1}`)}
        />
        <p className="mt-1.5 text-[11px] text-stone-400">
          {yearGoal ? `목표 ${yearGoal}권 · ` : ""}원을 누르면 연간 목표를 바꿀 수 있어요
        </p>
      </Card>

      <Card title="누적 통계" sub={`${won(all.pages)}페이지, ${fmtDuration(all.sec)} 읽었어요.`}>
        {years.length > 0 && <Bars values={perYear} highlight={years.length - 1} labels={years.map(String)} />}
      </Card>
      <p className="px-1 text-[11px] leading-relaxed text-stone-400">
        시간·쪽수는 ‘읽기 시작’ 타이머와 페이지 기록(북모리에서 가져온 기록 포함)으로 계산해요. 전자책은 전체 쪽수를 입력한 책만 쪽수로 환산돼요.
      </p>
    </div>
  );
}
