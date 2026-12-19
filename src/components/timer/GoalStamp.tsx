import { useEffect, useMemo, useState } from "react";
import CountUp from "../common/CountUp";

interface Props {
  goalMin: number;
  /** 오늘 읽은 시간(초) */
  todaySec: number;
  /** 목표를 채운 날이 이어진 일수 (끊기면 1일부터) */
  streak: number;
  /** 최근 7일 목표 달성 여부 (오래된 날 → 오늘) */
  last7: boolean[];
  /** 예전엔 이어졌는데 끊겨서 오늘 다시 1일째 */
  restarted: boolean;
  onClose: () => void;
}

const RED = "#c8321f";
const WD = ["일", "월", "화", "수", "목", "금", "토"];

/** 하루 목표 달성: 붉은 잉크 도장이 쾅 → 이어서 최근 7일 도장판과 연속 일수 */
export default function GoalStamp({ goalMin, todaySec, streak, last7, restarted, onClose }: Props) {
  const [phase, setPhase] = useState<"stamp" | "streak">("stamp");
  const today = new Date();
  const date = `${today.getFullYear()} · ${today.getMonth() + 1} · ${today.getDate()}`;
  const ink = useMemo(
    () =>
      Array.from({ length: 16 }, (_, i) => {
        const a = (i / 16) * Math.PI * 2 + Math.random() * 0.4;
        const d = 70 + Math.random() * 70;
        return { x: Math.cos(a) * d, y: Math.sin(a) * d, s: 4 + Math.random() * 9 };
      }),
    []
  );

  useEffect(() => {
    navigator.vibrate?.([30, 40, 60]);
    const t = window.setTimeout(() => setPhase("streak"), 1500);
    return () => window.clearTimeout(t);
  }, []);

  const days = last7.map((ok, i) => {
    const d = new Date(today.getFullYear(), today.getMonth(), today.getDate() - (6 - i));
    return { ok, label: WD[d.getDay()], date: d.getDate(), isToday: i === 6 };
  });
  // 오늘 도장은 맨 마지막에 찍히도록
  const stampedBefore = days.filter((d) => d.ok && !d.isToday).length;

  return (
    <div
      role="dialog"
      aria-label="오늘의 독서 목표 달성"
      onClick={onClose}
      className="gs-fade fixed inset-0 z-[80] flex flex-col items-center justify-center px-6"
      style={{ background: "#f3ead6", color: "#3a2a1a", paddingTop: "env(safe-area-inset-top)", paddingBottom: "env(safe-area-inset-bottom)" }}
    >
      <div className="gs-shake flex flex-col items-center">
        {/* 큰 도장 */}
        <div className="relative">
          {ink.map((p, i) => (
            <span
              key={i}
              className="gs-ink absolute left-1/2 top-1/2 rounded-full"
              style={{ width: p.s, height: p.s, marginLeft: -p.s / 2, marginTop: -p.s / 2, background: RED, ["--x" as string]: `${p.x}px`, ["--y" as string]: `${p.y}px` }}
            />
          ))}
          <div
            className="gs-stamp grid place-items-center rounded-full text-center"
            style={{
              width: phase === "stamp" ? 190 : 132,
              height: phase === "stamp" ? 190 : 132,
              border: `7px double ${RED}`,
              color: RED,
              background: `radial-gradient(circle, ${RED}14, ${RED}05 70%)`,
              transition: "width .4s, height .4s",
              fontFamily: "'Noto Serif KR', serif",
            }}
          >
            <div>
              <div className="text-[11px] font-bold tracking-[0.15em]">DAILY GOAL</div>
              <div className={`${phase === "stamp" ? "text-[28px]" : "text-[19px]"} font-black leading-tight`}>
                오늘의
                <br />
                독서 완료
              </div>
              <div className="text-[11px] font-bold">{date}</div>
            </div>
          </div>
        </div>

        <p className="gs-up mt-5 text-center text-[20px] font-extrabold" style={{ animationDelay: ".5s" }}>
          {goalMin}분, 해냈어요
        </p>
        <p className="gs-up text-center text-[13px] opacity-70" style={{ animationDelay: ".6s" }}>
          오늘 {Math.floor(todaySec / 60)}분 읽음
        </p>
      </div>

      {/* 연속 도장판 */}
      {phase === "streak" && (
        <div className="gs-up mt-7 w-full max-w-sm rounded-2xl border-2 p-4" style={{ borderColor: `${RED}55`, background: "#fffaf0" }}>
          <div className="flex items-baseline justify-center gap-1" style={{ color: RED, fontFamily: "'Noto Serif KR', serif" }}>
            <span className="text-[44px] font-black leading-none tabular-nums"><CountUp value={streak} ms={900} /></span>
            <span className="text-[18px] font-bold">일 연속 목표 달성</span>
          </div>
          <p className="mt-1 text-center text-[12px] opacity-70">
            {restarted
              ? "어제 한 번 쉬었어요. 오늘부터 다시 1일째!"
              : streak === 1
                ? "첫 도장! 내일도 찍으면 2일 연속이에요"
                : "하루라도 못 채우면 1일부터 다시 시작해요"}
          </p>
          <div className="mt-3 grid grid-cols-7 gap-1.5">
            {days.map((d, i) => {
              const order = d.isToday ? stampedBefore : days.slice(0, i).filter((x) => x.ok && !x.isToday).length;
              return (
                <div key={i} className="flex flex-col items-center gap-1">
                  <div
                    className="relative grid h-10 w-10 place-items-center rounded-full border-2 border-dashed"
                    style={{ borderColor: d.isToday ? RED : "#3a2a1a33" }}
                  >
                    {d.ok && (
                      <span
                        className="gs-mini absolute inset-0 grid place-items-center rounded-full text-[11px] font-black"
                        style={{
                          border: `3px double ${RED}`,
                          color: RED,
                          background: `${RED}12`,
                          animationDelay: `${0.15 + order * 0.12}s`,
                          fontFamily: "'Noto Serif KR', serif",
                        }}
                      >
                        완독
                      </span>
                    )}
                  </div>
                  <span className={`text-[11px] ${d.isToday ? "font-black" : "opacity-60"}`} style={d.isToday ? { color: RED } : undefined}>
                    {d.isToday ? "오늘" : d.label}
                  </span>
                </div>
              );
            })}
          </div>
        </div>
      )}

      <p className="gs-up mt-6 text-[12px] opacity-50" style={{ animationDelay: "1s" }}>
        화면을 누르면 닫혀요
      </p>
    </div>
  );
}
