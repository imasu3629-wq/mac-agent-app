import { useEffect, useId, useRef, useState, type PointerEvent, type ReactNode } from "react";

/*
 * 最初の画面のイラスト。斜めから見た輪の上に、つなげる予定の AI が並び、
 * それぞれから真ん中（このアプリ）へ光の線がのびて、ときどき小さな光が走る。横にドラッグすると回る。
 * affectUI の Model Orbit（MIT License, Copyright (c) 2026 Florian Höller）をもとに、
 * 並ぶ AI・タイルの大きさ・色（アクセントカラーに合わせる）・日本語の名前を変えたもの。見た目は index.css の .ui-mor。
 * 飾りなので、読み上げでは1枚の絵として扱う。
 */

type OrbitAgent = { name: string; logo: ReactNode };

const Mark = ({ children, box = "0 0 24 24" }: { children: ReactNode; box?: string }) => (
  <svg viewBox={box} width="24" height="24" x="-12" y="-12" aria-hidden="true">{children}</svg>
);

// 各社のマーク（affectUI のまま）
const OpenAILogo = () => (
  <Mark>
    <path className="ui-mor-ink" d="M22.2819 9.8211a5.9847 5.9847 0 0 0-.5157-4.9108 6.0462 6.0462 0 0 0-6.5098-2.9A6.0651 6.0651 0 0 0 4.9807 4.1818a5.9847 5.9847 0 0 0-3.9977 2.9 6.0462 6.0462 0 0 0 .7427 7.0966 5.98 5.98 0 0 0 .511 4.9107 6.051 6.051 0 0 0 6.5146 2.9001A5.9847 5.9847 0 0 0 13.2599 24a6.0557 6.0557 0 0 0 5.7718-4.2058 5.9894 5.9894 0 0 0 3.9977-2.9001 6.0557 6.0557 0 0 0-.7475-7.0729zm-9.022 12.6081a4.4755 4.4755 0 0 1-2.8764-1.0408l.1419-.0804 4.7783-2.7582a.7948.7948 0 0 0 .3927-.6813v-6.7369l2.02 1.1686a.071.071 0 0 1 .038.052v5.5826a4.504 4.504 0 0 1-4.4945 4.4944zm-9.6607-4.1254a4.4708 4.4708 0 0 1-.5346-3.0137l.142.0852 4.783 2.7582a.7712.7712 0 0 0 .7806 0l5.8428-3.3685v2.3324a.0804.0804 0 0 1-.0332.0615L9.74 19.9502a4.4992 4.4992 0 0 1-6.1408-1.6464zM2.3408 7.8956a4.485 4.485 0 0 1 2.3655-1.9728V11.6a.7664.7664 0 0 0 .3879.6765l5.8144 3.3543-2.0201 1.1685a.0757.0757 0 0 1-.071 0l-4.8303-2.7865A4.504 4.504 0 0 1 2.3408 7.872zm16.5963 3.8558L13.1038 8.364 15.1192 7.2a.0757.0757 0 0 1 .071 0l4.8303 2.7913a4.4944 4.4944 0 0 1-.6765 8.1042v-5.6772a.79.79 0 0 0-.407-.667zm2.0107-3.0231l-.142-.0852-4.7735-2.7818a.7759.7759 0 0 0-.7854 0L9.409 9.2297V6.8974a.0662.0662 0 0 1 .0284-.0615l4.8303-2.7866a4.4992 4.4992 0 0 1 6.6802 4.66zM8.3065 12.863l-2.02-1.1638a.0804.0804 0 0 1-.038-.0567V6.0742a4.4992 4.4992 0 0 1 7.3757-3.4537l-.142.0805L8.704 5.459a.7948.7948 0 0 0-.3927.6813zm1.0976-2.3654l2.602-1.4998 2.6069 1.4998v2.9994l-2.5974 1.4997-2.6067-1.4997Z" />
  </Mark>
);
const ClaudeLogo = () => (
  <Mark>
    <path fill="#D97757" d="m4.7144 15.9555 4.7174-2.6471.079-.2307-.079-.1275h-.2307l-.7893-.0486-2.6956-.0729-2.3375-.0971-2.2646-.1214-.5707-.1215-.5343-.7042.0546-.3522.4797-.3218.686.0608 1.5179.1032 2.2767.1578 1.6514.0972 2.4468.255h.3886l.0546-.1579-.1336-.0971-.1032-.0972L6.973 9.8356l-2.55-1.6879-1.3356-.9714-.7225-.4918-.3643-.4614-.1578-1.0078.6557-.7225.8803.0607.2246.0607.8925.686 1.9064 1.4754 2.4893 1.8336.3643.3035.1457-.1032.0182-.0728-.164-.2733-1.3539-2.4467-1.445-2.4893-.6435-1.032-.17-.6194c-.0607-.255-.1032-.4674-.1032-.7285L6.287.1335 6.6997 0l.9957.1336.419.3642.6192 1.4147 1.0018 2.2282 1.5543 3.0296.4553.8985.2429.8318.091.255h.1579v-.1457l.1275-1.706.2368-2.0947.2307-2.6957.0789-.7589.3764-.9107.7468-.4918.5828.2793.4797.686-.0668.4433-.2853 1.8517-.5586 2.9021-.3643 1.9429h.2125l.2429-.2429.9835-1.3053 1.6514-2.0643.7286-.8196.85-.9046.5464-.4311h1.0321l.759 1.1293-.34 1.1657-1.0625 1.3478-.8804 1.1414-1.2628 1.7-.7893 1.36.0729.1093.1882-.0183 2.8535-.607 1.5421-.2794 1.8396-.3157.8318.3886.091.3946-.3278.8075-1.967.4857-2.3072.4614-3.4364.8136-.0425.0304.0486.0607 1.5482.1457.6618.0364h1.621l3.0175.2247.7892.522.4736.6376-.079.4857-1.2142.6193-1.6393-.3886-3.825-.9107-1.3113-.3279h-.1822v.1093l1.0929 1.0686 2.0035 1.8092 2.5075 2.3314.1275.5768-.3218.4554-.34-.0486-2.2039-1.6575-.85-.7468-1.9246-1.621h-.1275v.17l.4432.6496 2.3436 3.5214.1214 1.0807-.17.3521-.6071.2125-.6679-.1214-1.3721-1.9246L14.38 17.959l-1.1414-1.9428-.1397.079-.674 7.2552-.3156.3703-.7286.2793-.6071-.4614-.3218-.7468.3218-1.4753.3886-1.9246.3157-1.53.2853-1.9004.17-.6314-.0121-.0425-.1397.0182-1.4328 1.9672-2.1796 2.9446-1.7243 1.8456-.4128.164-.7164-.3704.0667-.6618.4008-.5889 2.386-3.0357 1.4389-1.882.929-1.0868-.0062-.1579h-.0546l-6.3385 4.1164-1.1293.1457-.4857-.4554.0608-.7467.2307-.2429 1.9064-1.3114Z" />
  </Mark>
);
// Kiro と Devin は公式のマークがないので、それぞれ簡単な印（おばけ、頭文字）で表す
const KiroMark = () => (
  <Mark>
    <path fill="#7B61FF" d="M12 2.5c-4.4 0-7.5 3.3-7.5 7.8v9.9c0 .9 1 1.3 1.6.7l1.5-1.4c.4-.4 1-.4 1.4 0l1.6 1.5c.4.4 1 .4 1.4 0l1.6-1.5c.4-.4 1-.4 1.4 0l1.5 1.4c.6.6 1.6.2 1.6-.7v-9.9c0-4.5-3.1-7.8-7.5-7.8Z" />
    <ellipse cx="9.6" cy="10.6" rx="1.3" ry="1.7" fill="#fff" />
    <ellipse cx="14.4" cy="10.6" rx="1.3" ry="1.7" fill="#fff" />
  </Mark>
);
const DevinMark = () => (
  <Mark>
    <rect x="2.5" y="2.5" width="19" height="19" rx="6" fill="#0E8A73" />
    <text x="12" y="16.6" textAnchor="middle" fontSize="12.5" fontWeight="700" fill="#fff" fontFamily="-apple-system, BlinkMacSystemFont, sans-serif">D</text>
  </Mark>
);

const AGENTS: OrbitAgent[] = [
  { name: "Claude", logo: <ClaudeLogo /> },
  { name: "ChatGPT", logo: <OpenAILogo /> },
  { name: "Kiro", logo: <KiroMark /> },
  { name: "Devin", logo: <DevinMark /> },
];

/* ---------- 絵の決まり（960 × 540 の中に描く） ---------- */
const W = 960, H = 540, CX = 480, CY = 250;
const R = 400;            // 輪の半径
const FLAT = 0.5;         // 斜めから見た平たさ
const LEAN = 0.62;        // タイルの傾き（輪より少しだけ起こして、マークを読みやすく）
const TILE = 84;          // タイルの大きさ（元は 60。並ぶ数が少ないので大きくした）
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
  const nodes = AGENTS
    .map((m, i) => ({ ...m, i, ...pointAt(spot(i, AGENTS.length) + turn) }))
    .sort((a, b) => a.y - b.y);
  const beams = nodes.map((n) => ({ b: beamFor(n.x, n.y, n.near), near: n.near, i: n.i }));
  const half = TILE / 2;

  return (
    <div
      ref={box}
      className={["ui-mor", className].filter(Boolean).join(" ")}
      role="img"
      aria-label="つなげる予定の AI（Claude、ChatGPT、Kiro、Devin）が、このアプリにつながっている絵"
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
              key={`n${n.i}`}
              transform={`translate(${n.x.toFixed(1)} ${n.y.toFixed(1)}) scale(${s.toFixed(3)})`}
              style={{ opacity: 0.4 + n.near * 0.6 }}
              onPointerEnter={() => setHover(n.i)}
              onPointerLeave={() => setHover((h) => (h === n.i ? null : h))}
            >
              <g transform={`scale(1 ${LEAN})`}>
                <rect className="ui-mor-chip ui-mor-tile" x={-half} y={-half} width={TILE} height={TILE} rx="24" filter={`url(#${id}-lift)`} />
                <g transform="scale(1.6)">{n.logo}</g>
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
