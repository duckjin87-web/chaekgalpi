import { useState, type ReactNode } from "react";
import type { Note, NoteGroup } from "../../lib/pageNotes";

const COLORS = ["#d9534f", "#2e86ab", "#5f9a2f", "#9b59b6", "#e08a1e", "#16a085", "#c0396b", "#5d6d7e"];
const STYLES = [
  ["branch", "가지형"],
  ["radial", "방사형"],
  ["tree", "위→아래 트리"],
  ["time", "쪽 타임라인"],
] as const;
type Style = (typeof STYLES)[number][0];
const KEY = "chaekgalpi-glance-style";

const cw = (c: string) => (/[\u3131-\uD79D]/.test(c) ? 1 : 0.58);
function cut(t: string, n: number) {
  t = t.replace(/\s+/g, " ").replace(/^\d+\.\s*/, "");
  let w = 0;
  let o = "";
  for (const c of t) {
    w += cw(c);
    if (w > n) return `${o}…`;
    o += c;
  }
  return o;
}
function textW(t: string, fs: number) {
  let w = 0;
  for (const c of t) w += cw(c);
  return w * fs + 4;
}
/** 장 이름 줄임: "2장 인재의 조건" → "2장" (짧은 자리용) */
const chShort = (t: string, n: number) => t.match(/^(제\s*)?\d+\s*(장|부|편|강)/)?.[0] ?? cut(t, n);
const label = (n: Note, len: number) => `${n.ownPage && n.page != null ? `P${n.page} ` : ""}${cut(n.body, len)}`;

function Pill({ x, y, text, fill, ink, fs, anchor = "start", onClick, strong }: {
  x: number; y: number; text: string; fill: string; ink: string; fs: number;
  anchor?: "start" | "middle" | "end"; onClick?: () => void; strong?: boolean;
}) {
  const w = textW(text, fs) + 12;
  const h = fs + 11;
  const bx = anchor === "end" ? x - w : anchor === "middle" ? x - w / 2 : x;
  return (
    <g onClick={onClick} style={onClick ? { cursor: "pointer" } : undefined}>
      <rect x={bx} y={y - h / 2} width={w} height={h} rx={h / 2.4} fill={fill} stroke={strong ? "none" : "#e3dfd8"} strokeWidth={strong ? 0 : 1} />
      <text x={bx + w / 2} y={y + fs * 0.36} fontSize={fs} textAnchor="middle" fill={ink} fontWeight={strong ? 800 : 500}>
        {text}
      </text>
    </g>
  );
}
const curve = (x1: number, y1: number, x2: number, y2: number) => `M${x1} ${y1} C${(x1 + x2) / 2} ${y1} ${(x1 + x2) / 2} ${y2} ${x2} ${y2}`;

/** 한눈에 보기 — 다 쓴 노드를 책 전체 지도로. 보기 전용 (원래 배치는 그대로) */
export default function GlanceView({ title, groups, onClose, onJump }: {
  title: string;
  groups: NoteGroup[];
  onClose: () => void;
  onJump: (id: string) => void;
}) {
  const [style, setStyle] = useState<Style>(() => {
    try {
      const s = localStorage.getItem(KEY) as Style | null;
      return s && STYLES.some(([k]) => k === s) ? s : "branch";
    } catch {
      return "branch";
    }
  });
  const [picked, setPicked] = useState<Note | null>(null);
  const pick = (s: Style) => {
    setStyle(s);
    try {
      localStorage.setItem(KEY, s);
    } catch {
      /* 무시 */
    }
  };
  const G = groups.map((g, i) => ({ ...g, color: COLORS[i % COLORS.length] }));
  const total = G.reduce((a, g) => a + g.notes.length, 0);

  let view: ReactNode;
  if (style === "branch") {
    const gap = 30;
    let y = 24;
    const parts: ReactNode[] = [];
    const rows = G.map((g) => {
      const ys = (g.notes.length ? g.notes : [null]).map(() => {
        const v = y;
        y += gap;
        return v;
      });
      y += 10;
      return { g, ys, cy: (ys[0] + ys[ys.length - 1]) / 2 };
    });
    const H = Math.max(y + 10, 200);
    const ry = H / 2;
    for (const { g, ys, cy } of rows) {
      parts.push(<path key={`c${g.id}`} d={curve(80, ry, 108, cy)} stroke={g.color} strokeWidth={3} fill="none" />);
      g.notes.forEach((n, k) => {
        parts.push(<path key={`e${n.id}`} d={curve(172, cy, 196, ys[k])} stroke={g.color} strokeWidth={1.6} fill="none" />);
        parts.push(<Pill key={n.id} x={198} y={ys[k]} text={label(n, 10)} fill={n.important ? "#fff59d" : "#fff"} ink="#1d1b18" fs={10} onClick={() => setPicked(n)} />);
      });
      parts.push(<Pill key={`g${g.id}`} x={140} y={cy} text={cut(g.label, 7)} fill={g.color} ink="#fff" fs={10} anchor="middle" strong />);
    }
    parts.push(<Pill key="root" x={44} y={ry} text={cut(title, 5)} fill="#22335a" ink="#fff" fs={11} anchor="middle" strong />);
    view = <svg viewBox={`0 0 400 ${H}`} className="block h-auto w-full">{parts}</svg>;
  } else if (style === "radial") {
    const S = 440;
    const c = S / 2;
    const N = Math.max(1, G.reduce((a, g) => a + Math.max(1, g.notes.length), 0));
    let a0 = -90;
    const parts: ReactNode[] = [];
    const labels: ReactNode[] = [];
    for (const g of G) {
      const span = (360 * Math.max(1, g.notes.length)) / N;
      const mid = ((a0 + span / 2) * Math.PI) / 180;
      const cx = c + Math.cos(mid) * 66;
      const cy = c + Math.sin(mid) * 66;
      parts.push(<line key={`l${g.id}`} x1={c} y1={c} x2={cx} y2={cy} stroke={g.color} strokeWidth={3} />);
      g.notes.forEach((n, k) => {
        const a = ((a0 + (span * (k + 0.5)) / g.notes.length) * Math.PI) / 180;
        const r = 118 + (g.notes.length > 6 ? (k % 2) * 34 : 0);
        const x = c + Math.cos(a) * r;
        const y = c + Math.sin(a) * r;
        const right = Math.cos(a) >= 0;
        parts.push(<line key={`e${n.id}`} x1={cx} y1={cy} x2={x} y2={y} stroke={g.color} strokeWidth={1.3} opacity={0.7} />);
        parts.push(<circle key={`d${n.id}`} cx={x} cy={y} r={3.5} fill={g.color} />);
        labels.push(<Pill key={n.id} x={x + (right ? 6 : -6)} y={y} text={label(n, 5)} fill={n.important ? "#fff59d" : "#fff"} ink="#1d1b18" fs={10.5} anchor={right ? "start" : "end"} onClick={() => setPicked(n)} />);
      });
      labels.push(<Pill key={`g${g.id}`} x={cx} y={cy} text={chShort(g.label, 4)} fill={g.color} ink="#fff" fs={10.5} anchor="middle" strong />);
      a0 += span;
    }
    view = (
      <svg viewBox={`-30 40 ${S + 60} ${S - 80}`} className="block h-auto w-full">
        {parts}
        {labels}
        <circle cx={c} cy={c} r={34} fill="#22335a" />
        <text x={c} y={c - 3} fontSize={11} fontWeight={800} textAnchor="middle" fill="#fff">{cut(title, 4)}</text>
        <text x={c} y={c + 11} fontSize={11} fontWeight={800} textAnchor="middle" fill="#fff">{title.length > 4 ? cut(title.slice(4).trim(), 4) : ""}</text>
      </svg>
    );
  } else if (style === "tree") {
    view = (
      <div className="text-center">
        <span className="inline-block rounded-xl bg-[#22335a] px-3 py-1.5 text-[13px] font-extrabold text-white">{title}</span>
        <div className="mt-3 grid gap-1.5 border-t-2 border-stone-200 pt-3" style={{ gridTemplateColumns: `repeat(${Math.min(Math.max(G.length, 1), 4)}, minmax(0,1fr))` }}>
          {G.map((g) => (
            <div key={g.id ?? "etc"}>
              <div className="mb-1.5 rounded-lg px-1 py-1 text-[11px] font-extrabold text-white" style={{ background: g.color }}>
                {cut(g.label, 8)}
              </div>
              {g.notes.map((n) => (
                <button
                  key={n.id}
                  onClick={() => setPicked(n)}
                  className="mb-1 block w-full rounded-md border border-stone-200 bg-white px-1.5 py-1 text-left text-[10.5px] leading-snug text-stone-700"
                  style={{ borderLeft: `3px solid ${g.color}`, background: n.important ? "#fff59d" : undefined }}
                >
                  {n.ownPage && n.page != null && <b style={{ color: g.color }}>P{n.page} </b>}
                  {cut(n.body, 16)}
                </button>
              ))}
            </div>
          ))}
        </div>
      </div>
    );
  } else {
    // 쪽 타임라인
    const all = G.flatMap((g) => g.notes.filter((n) => n.page != null).map((n) => ({ n, color: g.color })));
    all.sort((a, b) => a.n.page! - b.n.page!);
    const maxP = Math.max(50, ...all.map((x) => x.n.page!)) + 5;
    const sc = Math.max(1.2, Math.min(5, 900 / maxP));
    const Y = (p: number) => 24 + p * sc;
    let last = -99;
    const parts: ReactNode[] = [];
    G.forEach((g) => {
      if (g.start == null) return;
      const nextStart = G.map((x) => x.start).filter((s): s is number => s != null && s > g.start!).sort((a, b) => a - b)[0] ?? maxP;
      parts.push(<rect key={`b${g.id}`} x={0} y={Y(g.start)} width={10} height={Math.max(8, Y(nextStart) - Y(g.start) - 3)} rx={5} fill={g.color} />);
      parts.push(<text key={`t${g.id}`} x={16} y={Y(g.start) + 12} fontSize={10} fontWeight={800} fill={g.color}>{chShort(g.label, 4)}</text>);
      parts.push(<text key={`p${g.id}`} x={16} y={Y(g.start) + 24} fontSize={9} fill="#8a847c">p.{g.start}</text>);
    });
    parts.push(<line key="axis" x1={72} y1={Y(0)} x2={72} y2={Y(maxP)} stroke="#e3dfd8" strokeWidth={2} />);
    all.forEach(({ n, color }) => {
      const y = Y(n.page!);
      const ly = Math.max(y, last + 24);
      last = ly;
      parts.push(<circle key={`d${n.id}`} cx={72} cy={y} r={5} fill={color} />);
      parts.push(<path key={`l${n.id}`} d={`M77 ${y} L92 ${ly}`} stroke={color} fill="none" />);
      parts.push(<Pill key={n.id} x={94} y={ly} text={label(n, 11)} fill={n.important ? "#fff59d" : "#fff"} ink="#1d1b18" fs={10} onClick={() => setPicked(n)} />);
    });
    const H = Math.max(Y(maxP), last + 30);
    view = all.length ? (
      <svg viewBox={`0 0 400 ${H}`} className="block h-auto w-full">{parts}</svg>
    ) : (
      <p className="py-10 text-center text-[13px] text-stone-400">쪽수(P45 …)가 적힌 노드가 있어야 타임라인을 그릴 수 있어요</p>
    );
  }

  return (
    <div className="fixed inset-0 z-[70] flex flex-col bg-[#f7f5f1]" style={{ paddingTop: "env(safe-area-inset-top)", paddingBottom: "env(safe-area-inset-bottom)" }}>
      <div className="flex items-center gap-2 border-b border-stone-200 px-4 py-3">
        <div className="min-w-0 flex-1">
          <div className="truncate text-[16px] font-extrabold text-stone-900">{title}</div>
          <div className="text-[12px] text-stone-500">한눈에 보기 · 노드 {total}개 · 장 {G.filter((g) => g.id).length}개</div>
        </div>
        <button onClick={onClose} className="rounded-xl bg-stone-900 px-3.5 py-2 text-[13px] font-bold text-white">닫기</button>
      </div>
      <div className="flex gap-1.5 overflow-x-auto px-4 py-2.5" style={{ scrollbarWidth: "none" }}>
        {STYLES.map(([k, l]) => (
          <button
            key={k}
            onClick={() => pick(k)}
            className={`flex-none rounded-full border px-3 py-1.5 text-[12.5px] font-bold ${style === k ? "border-[#22335a] bg-[#22335a] text-white" : "border-stone-300 bg-white text-stone-700"}`}
          >
            {l}
          </button>
        ))}
      </div>
      <div className="min-h-0 flex-1 overflow-auto px-3 pb-24" style={{ fontFamily: "inherit" }}>
        {total === 0 ? <p className="py-16 text-center text-[13px] text-stone-400">아직 노드가 없어요</p> : view}
      </div>
      {picked && (
        <div className="absolute inset-x-3 rounded-2xl border border-stone-200 bg-white p-3.5 shadow-2xl" style={{ bottom: "calc(env(safe-area-inset-bottom) + 14px)" }}>
          <div className="flex items-start gap-2">
            <div className="min-w-0 flex-1 whitespace-pre-wrap text-[14px] leading-relaxed text-stone-800">
              {picked.ownPage && picked.page != null && <span className="mr-1 rounded-md bg-[#eef1f8] px-1.5 text-[12px] font-extrabold text-[#22335a]">P{picked.page}</span>}
              {picked.important && <span className="text-amber-500">★ </span>}
              {picked.body}
            </div>
            <button onClick={() => setPicked(null)} aria-label="닫기" className="flex-none px-1 text-[20px] leading-none text-stone-400">×</button>
          </div>
          <div className="mt-2 flex justify-end">
            <button onClick={() => onJump(picked.id)} className="rounded-lg px-2.5 py-1.5 text-[12px] font-bold text-emerald-700 active:bg-stone-100">
              마인드맵에서 보기 →
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
