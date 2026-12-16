import { useState } from "react";

// ブラウザで見るときだけ出す、Mac の信号機ボタンの見た目（押しても何も起きません）
export function TrafficLights() {
  const [hover, setHover] = useState(false);
  const dots = [
    { c: "#ff5f57", b: "#e0443e", s: "×" },
    { c: "#febc2e", b: "#dea123", s: "−" },
    { c: "#28c840", b: "#1aab29", s: "+" },
  ];
  return (
    <div className="flex gap-2" onMouseEnter={() => setHover(true)} onMouseLeave={() => setHover(false)} aria-hidden>
      {dots.map((d) => (
        <span key={d.c} className="grid size-3 place-items-center rounded-full text-[9px] leading-none font-bold text-black/60" style={{ background: d.c, boxShadow: `inset 0 0 0 0.5px ${d.b}` }}>
          {hover ? d.s : ""}
        </span>
      ))}
    </div>
  );
}
