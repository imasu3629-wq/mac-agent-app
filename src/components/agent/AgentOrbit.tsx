import { useEffect, useId, useMemo, useRef, useState, type PointerEvent, type ReactNode } from "react";
import { isCustomId, providerDef } from "../../lib/catalog";
import { connectionName, useConnections } from "../../lib/connections";

/*
 * 最初の画面のイラスト。斜めから見た輪の上に、つながっているプロバイダーが並び、
 * それぞれから真ん中（このアプリ）へ光の線がのびて、ときどき小さな光が走る。横にドラッグすると回る。
 * affectUI の Model Orbit（MIT License, Copyright (c) 2026 Florian Höller）をもとに、
 * 並ぶ AI（つないだものだけ。アイコンは LobeHub Icons）・タイルの大きさ・色（アクセントカラーに合わせる）・日本語の名前を変えたもの。見た目は index.css の .ui-mor。
 * 飾りなので、読み上げでは1枚の絵として扱う。
 */

type OrbitAgent = { id: string; name: string; logo: ReactNode };

/** プロバイダーのアイコン（src/assets/providers の決まった SVG だけ）を、タイルの真ん中に 24×24 で置く */
const place = (raw: string) =>
  raw.replace(/<title>[\s\S]*?<\/title>/, "").replace(/\swidth="1em"/, ' width="24"').replace(/\sheight="1em"/, ' height="24"').replace("<svg", '<svg x="-12" y="-12"');
const IconMark = ({ raw }: { raw: string }) => <g className="ui-mor-mark" aria-hidden="true" dangerouslySetInnerHTML={{ __html: place(raw) }} />;
// カスタム API はサーバーの絵
const ServerMark = () => (
  <svg viewBox="0 0 24 24" width="24" height="24" x="-12" y="-12" aria-hidden="true" fill="none" className="ui-mor-server" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
    <rect x="3" y="3" width="18" height="7.5" rx="2" />
    <rect x="3" y="13.5" width="18" height="7.5" rx="2" />
    <path d="M7 6.75h.01M7 17.25h.01" />
  </svg>
);

/** つながっているプロバイダーだけを、輪の上に並べる */
function useOrbitAgents(): OrbitAgent[] {
  const list = useConnections();
  return useMemo(
    () => list.map((c) => {
      const def = providerDef(c.id);
      return { id: c.id, name: connectionName(c), logo: def && !isCustomId(c.id) ? <IconMark raw={def.icon} /> : <ServerMark /> };
    }),
    [list],
  );
}

/* ---------- 絵の決まり（960 × 540 の中に描く） ---------- */
const W = 960, H = 540, CX = 480, CY = 250;
const R = 400;            // 輪の半径
const FLAT = 0.5;         // 斜めから見た平たさ
const LEAN = 0.62;        // タイルの傾き（輪より少しだけ起こして、マークを読みやすく）
const TILE = 84;          // タイルの大きさ（元は 60。並ぶ数が少ないときの大きさ。多いときは小さくする）
const HUB_R = 40;         // 真ん中の丸の半径。光の線はこのふちに届く
const HUB = [1, 0, 1, 1, 1, 1, 1, 0, 1]; // 真ん中の 3×3 のドット
const spot = (i: number, n: number) => 90 + 25 + (i * 360) / n; // 手前の少し横から並べる
const oval = (r: number) => `M${CX - r} ${CY} a${r} ${r * FLAT} 0 1 0 ${2 * r} 0 a${r} ${r * FLAT} 0 1 0 ${-2 * r} 0 Z`;

type Beam = { x0: number; y0: number; cx: number; cy: number; x1: number; y1: number };
/** タイルから真ん中への光の線。手前のものほど大きく弧を描き、真ん中の丸のふちで終わる */
const beamFor = (x: number, y: number, near: number): Beam => {
  const cx = (x + CX) / 2;
  const cy = Math.min(y, CY) - 30 - 50 * near;
  const len = Math.hypot(CX - cx, CY - cy) || 1;
  const dx = (CX - cx) / len, dy = (CY - cy) / len;
  const t = 1 / Math.sqrt((dx / HUB_R) ** 2 + (dy / (HUB_R * LEAN)) ** 2);
  return { x0: x, y0: y, cx, cy, x1: CX - dx * t, y1: CY - dy * t };
};
const along = (b: Beam, t: number) => {
  const u = 1 - t;
  return { x: u * u * b.x0 + 2 * u * t * b.cx + t * t * b.x1, y: u * u * b.y0 + 2 * u * t * b.cy + t * t * b.y1 };
};
const pointAt = (deg: number) => {
  const a = (deg * Math.PI) / 180;
  return { x: CX + R * Math.cos(a), y: CY + R * Math.sin(a) * FLAT, near: (Math.sin(a) + 1) / 2 };
};

/** 光の線の上を、ときどき小さな光が真ん中へ走る */
function Sparks({ id, beams }: { id: string; beams: { b: Beam; near: number }[] }) {
  const POOL = 5;
  const paths = useRef<(SVGPathElement | null)[]>([]);
  const grads = useRef<(SVGLinearGradientElement | null)[]>([]);
  const beamsRef = useRef(beams);
  beamsRef.current = beams;
  useEffect(() => {
    if (window.matchMedia?.("(prefers-reduced-motion: reduce)").matches) return;
    const sparks = Array.from({ length: POOL }, () => ({ beam: 0, start: performance.now() + Math.random() * 2500, dur: 1200 }));
    let frame = 0;
    const tick = (now: number) => {
      const list = beamsRef.current;
      sparks.forEach((sp, k) => {
        const path = paths.current[k], grad = grads.current[k];
        if (!path || !grad || !list.length) return;
        if (now < sp.start) { path.style.opacity = "0"; return; }
        const p = (now - sp.start) / sp.dur;
        if (p >= 1) {
          sp.beam = Math.floor(Math.random() * list.length);
          sp.start = now + 500 + Math.random() * 2600;
          sp.dur = 1000 + Math.random() * 800;
          path.style.opacity = "0";
          return;
        }
        const { b, near } = list[Math.min(sp.beam, list.length - 1)];
        const head = Math.min(1, p * 1.25), tail = Math.max(0, head - 0.28);
        const pts = Array.from({ length: 9 }, (_, j) => along(b, tail + ((head - tail) * j) / 8));
        path.setAttribute("d", "M" + pts.map((q) => `${q.x.toFixed(1)} ${q.y.toFixed(1)}`).join(" L"));
        const a = pts[0], z = pts[pts.length - 1];
        grad.setAttribute("x1", a.x.toFixed(1)); grad.setAttribute("y1", a.y.toFixed(1));
        grad.setAttribute("x2", z.x.toFixed(1)); grad.setAttribute("y2", z.y.toFixed(1));
        const edge = Math.min(1, p / 0.12, (1 - p) / 0.18);
        path.style.opacity = String(Math.max(0, edge) * (0.35 + near * 0.65));
      });
      frame = requestAnimationFrame(tick);
    };
    frame = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(frame);
  }, []);
  return (
    <g aria-hidden="true">
      <defs>
        {Array.from({ length: POOL }, (_, k) => (
          <linearGradient key={k} id={`${id}-spark${k}`} gradientUnits="userSpaceOnUse" ref={(el) => { grads.current[k] = el; }}>
            <stop offset="0" className="ui-mor-spark-from" />
            <stop offset="1" className="ui-mor-spark-to" />
          </linearGradient>
        ))}
      </defs>
      {Array.from({ length: POOL }, (_, k) => (
        <path key={k} className="ui-mor-spark" stroke={`url(#${id}-spark${k})`} ref={(el) => { paths.current[k] = el; }} style={{ opacity: 0 }} />
      ))}
    </g>
  );
}

export function AgentOrbit({ className }: { className?: string }) {
  const agents = useOrbitAgents();
  const id = "ui-mor" + useId().replace(/[^a-zA-Z0-9_-]/g, "");
  const [turn, setTurn] = useState(0);
  const [dragging, setDragging] = useState(false);
  const [hover, setHover] = useState<number | null>(null);
  const drag = useRef<{ x: number; t: number; v: number } | null>(null);
  const glide = useRef(0);
  const box = useRef<HTMLDivElement>(null);
  const perPx = () => 180 / Math.max(240, box.current?.clientWidth ?? 420);
  useEffect(() => () => cancelAnimationFrame(glide.current), []);

  // 横にドラッグすると回り、離すとすべるように止まる
  const onDown = (e: PointerEvent<HTMLDivElement>) => {
    if (e.button !== 0) return;
    cancelAnimationFrame(glide.current);
    e.currentTarget.setPointerCapture(e.pointerId);
    drag.current = { x: e.clientX, t: performance.now(), v: 0 };
    setDragging(true);
  };
  const onMove = (e: PointerEvent<HTMLDivElement>) => {
    const d = drag.current;
    if (!d) return;
    const now = performance.now();
    const step = -(e.clientX - d.x) * perPx();
    d.v = step / Math.max(8, now - d.t);
    d.x = e.clientX;
    d.t = now;
    setTurn((t) => t + step);
  };
  const onUp = () => {
    const d = drag.current;
    drag.current = null;
    setDragging(false);
    if (!d || window.matchMedia?.("(prefers-reduced-motion: reduce)").matches) return;
    let v = d.v * 16, last = performance.now();
    const run = (now: number) => {
      const dt = Math.min(48, now - last) / 16;
      last = now;
      v *= Math.pow(0.91, dt);
      if (Math.abs(v) < 0.02) return;
      setTurn((t) => t + v * dt);
      glide.current = requestAnimationFrame(run);
    };
    glide.current = requestAnimationFrame(run);
  };

  // 奥のタイルから描いて、手前のタイルが上に重なるようにする
  const nodes = agents
    .map((m, i) => ({ ...m, i, ...pointAt(spot(i, agents.length) + turn) }))
    .sort((a, b) => a.y - b.y);
  const beams = nodes.map((n) => ({ b: beamFor(n.x, n.y, n.near), near: n.near, i: n.i }));
  // 6 つを超えたら、重ならないようタイルを小さくする
  const fit = Math.max(0.6, Math.min(1, Math.sqrt(6 / Math.max(1, agents.length))));
  const tile = TILE * fit;
  const half = tile / 2;

  return (
    <div
      ref={box}
      className={["ui-mor", className].filter(Boolean).join(" ")}
      role="img"
      aria-label={agents.length ? `つながっている AI（${agents.map((a) => a.name).join("、")}）が、このアプリにつながっている絵` : "まだ AI がつながっていない、このアプリの絵"}
      data-dragging={dragging || undefined}
      onPointerDown={onDown}
      onPointerMove={onMove}
      onPointerUp={onUp}
      onPointerCancel={onUp}
    >
      <svg className="ui-mor-art" viewBox={`0 0 ${W} ${H}`} aria-hidden="true">
        <defs>
          <filter id={`${id}-lift`} x="-60%" y="-60%" width="220%" height="240%">
            <feDropShadow dx="0" dy="6" stdDeviation="8" className="ui-mor-shadow" floodOpacity="0.1" />
            <feDropShadow dx="0" dy="1" stdDeviation="1" className="ui-mor-shadow" floodOpacity="0.08" />
          </filter>
          <linearGradient id={`${id}-band`} x1="0" y1={CY - R * FLAT} x2="0" y2={CY + R * FLAT} gradientUnits="userSpaceOnUse">
            <stop offset="0" className="ui-mor-band-far" />
            <stop offset="1" className="ui-mor-band-near" />
          </linearGradient>
          <radialGradient id={`${id}-glow`} cx="50%" cy="50%" r="50%">
            <stop offset="0" className="ui-mor-glow-in" />
            <stop offset="1" className="ui-mor-glow-out" />
          </radialGradient>
          {beams.map(({ b, i }) => (
            <linearGradient key={i} id={`${id}-beam${i}`} x1={b.x0} y1={b.y0} x2={b.x1} y2={b.y1} gradientUnits="userSpaceOnUse">
              <stop offset="0" className="ui-mor-beam-from" />
              <stop offset="1" className="ui-mor-beam-to" />
            </linearGradient>
          ))}
        </defs>
        <ellipse fill={`url(#${id}-glow)`} cx={CX} cy={CY} rx={R * 0.55} ry={R * 0.55 * FLAT} />
        <ellipse className="ui-mor-ripple" cx={CX} cy={CY} rx={R * 0.22} ry={R * 0.22 * FLAT} />
        <ellipse className="ui-mor-ripple" cx={CX} cy={CY} rx={R * 0.38} ry={R * 0.38 * FLAT} />
        <path className="ui-mor-track" fill={`url(#${id}-band)`} fillRule="evenodd" d={`${oval(R + 26)} ${oval(R - 26)}`} />
        {/* 真ん中：このアプリ */}
        <g transform={`translate(${CX} ${CY}) scale(1 ${LEAN})`}>
          <circle className="ui-mor-halo" r={HUB_R + 14} />
          <circle className="ui-mor-chip" r={HUB_R} filter={`url(#${id}-lift)`} />
          {HUB.map((on, k) => (on ? <rect key={k} className="ui-mor-pixel" x={-12 + (k % 3) * 8.5} y={-12 + Math.floor(k / 3) * 8.5} width="6" height="6" rx="1.4" /> : null))}
        </g>
        {beams.map(({ b, near, i }) => {
          const d = `M${b.x0.toFixed(1)} ${b.y0.toFixed(1)} Q${b.cx.toFixed(1)} ${b.cy.toFixed(1)} ${b.x1.toFixed(1)} ${b.y1.toFixed(1)}`;
          return (
            <g key={`b${i}`} style={{ opacity: 0.3 + near * 0.7 }}>
              <path className="ui-mor-beam-glow" d={d} stroke={`url(#${id}-beam${i})`} />
              <path className="ui-mor-beam" d={d} stroke={`url(#${id}-beam${i})`} />
            </g>
          );
        })}
        <Sparks id={id} beams={beams} />
        {nodes.map((n) => {
          const s = 0.62 + n.near * 0.48;
          return (
            <g
              key={`n${n.id}`}
              transform={`translate(${n.x.toFixed(1)} ${n.y.toFixed(1)}) scale(${s.toFixed(3)})`}
              style={{ opacity: 0.4 + n.near * 0.6 }}
              onPointerEnter={() => setHover(n.i)}
              onPointerLeave={() => setHover((h) => (h === n.i ? null : h))}
            >
              <g transform={`scale(1 ${LEAN})`}>
                <rect className="ui-mor-chip ui-mor-tile" x={-half} y={-half} width={tile} height={tile} rx={24 * fit} filter={`url(#${id}-lift)`} />
                <g transform={`scale(${(1.9 * fit).toFixed(3)})`}>{n.logo}</g>
              </g>
            </g>
          );
        })}
      </svg>
      {/* マウスを乗せたタイルの名前 */}
      {nodes.map((n) =>
        n.i === hover && !dragging ? (
          <span key={`tip${n.i}`} className="ui-mor-tip" style={{ left: `${(n.x / W) * 100}%`, top: `${((n.y - half * LEAN * (0.62 + n.near * 0.48)) / H) * 100}%` }}>
            {n.name}
          </span>
        ) : null,
      )}
    </div>
  );
}
