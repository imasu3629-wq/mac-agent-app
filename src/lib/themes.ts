// 色違い。macOS の「アクセントカラー」に合わせた 8 色と、壁紙の色合い
export type Theme = {
  id: string;
  name: string;
  accent: [string, string]; // [ライト, ダーク]
  accent2: [string, string];
  wp: [string, string][]; // 壁紙の 4 つの光
  base: [string, string]; // 壁紙の下地
  glow: [string, string]; // 最初の画面の光
};

export const THEMES: Theme[] = [
  { id: "blue", name: "ブルー", accent: ["#007aff", "#0a84ff"], accent2: ["#5ac8fa", "#64d2ff"],
    wp: [["#8ec5ff", "#1d4ed8"], ["#ffb3c7", "#9d174d"], ["#ffd59e", "#b45309"], ["#b9f3d4", "#047857"]], base: ["#e9e4f5", "#1a1530"], glow: ["rgba(191,90,242,.35)", "rgba(255,55,95,.22)"] },
  { id: "purple", name: "パープル", accent: ["#8e44ec", "#bf5af2"], accent2: ["#d08cff", "#da8fff"],
    wp: [["#c9a7ff", "#5b21b6"], ["#ffb0e3", "#86198f"], ["#a5b4fc", "#3730a3"], ["#f5d0fe", "#6b21a8"]], base: ["#ece6f8", "#1a1030"], glow: ["rgba(255,55,180,.32)", "rgba(90,120,255,.24)"] },
  { id: "pink", name: "ピンク", accent: ["#e93d82", "#ff375f"], accent2: ["#ff8fb6", "#ff7aa2"],
    wp: [["#ffb3d1", "#9d174d"], ["#ffd0b0", "#9a3412"], ["#e9b8ff", "#6b21a8"], ["#ffe1ec", "#831843"]], base: ["#f8e6ee", "#2a0f1d"], glow: ["rgba(255,149,0,.30)", "rgba(191,90,242,.26)"] },
  { id: "red", name: "レッド", accent: ["#ff3b30", "#ff453a"], accent2: ["#ff8a65", "#ff7b6b"],
    wp: [["#ffb4a8", "#991b1b"], ["#ffd59e", "#b45309"], ["#ffc2d4", "#9d174d"], ["#ffe0cc", "#7c2d12"]], base: ["#f7e5e1", "#2a1010"], glow: ["rgba(255,149,0,.32)", "rgba(255,55,95,.24)"] },
  { id: "orange", name: "オレンジ", accent: ["#f28100", "#ff9f0a"], accent2: ["#ffc061", "#ffc25c"],
    wp: [["#ffd29e", "#b45309"], ["#ffb4a8", "#9a3412"], ["#fff0a8", "#a16207"], ["#ffcfb8", "#7c2d12"]], base: ["#f8ece0", "#261708"], glow: ["rgba(255,59,48,.26)", "rgba(255,214,10,.28)"] },
  { id: "yellow", name: "イエロー", accent: ["#d9a400", "#ffd60a"], accent2: ["#ffe066", "#ffe45c"],
    wp: [["#fff1a6", "#a16207"], ["#ffd59e", "#b45309"], ["#d9f99d", "#4d7c0f"], ["#fff7cc", "#854d0e"]], base: ["#f6f1dc", "#221c08"], glow: ["rgba(255,149,0,.30)", "rgba(52,199,89,.22)"] },
  { id: "green", name: "グリーン", accent: ["#28a745", "#30d158"], accent2: ["#7be495", "#66e08a"],
    wp: [["#b9f3d4", "#047857"], ["#a7f3f0", "#0f766e"], ["#d9f99d", "#4d7c0f"], ["#bfdbfe", "#1e40af"]], base: ["#e2f2e8", "#0c1f15"], glow: ["rgba(90,200,250,.30)", "rgba(255,214,10,.20)"] },
  { id: "graphite", name: "グラファイト", accent: ["#6e6e73", "#98989d"], accent2: ["#a1a1a6", "#b8b8bd"],
    wp: [["#d4d4d8", "#3f3f46"], ["#e4e4e7", "#27272a"], ["#cbd5e1", "#334155"], ["#e7e5e4", "#292524"]], base: ["#ececee", "#141416"], glow: ["rgba(120,120,128,.30)", "rgba(160,160,170,.22)"] },
];

export type Mode = "auto" | "light" | "dark";
export const MODES: { id: Mode; name: string }[] = [
  { id: "auto", name: "自動" },
  { id: "light", name: "ライト" },
  { id: "dark", name: "ダーク" },
];

const ld = ([l, d]: [string, string]) => `light-dark(${l}, ${d})`;

export function applyTheme(t: Theme, mode: Mode) {
  const r = document.documentElement;
  r.style.setProperty("--accent", ld(t.accent));
  r.style.setProperty("--accent-2", ld(t.accent2));
  t.wp.forEach((c, i) => r.style.setProperty(`--wp${i + 1}`, ld(c)));
  r.style.setProperty("--wp-base", ld(t.base));
  r.style.setProperty("--glow2", t.glow[0]);
  r.style.setProperty("--glow3", t.glow[1]);
  // いつも light か dark を書いておく（Liquid Glass の部品は data-theme を見て、ガラスの色を決める）。
  // 自動のときは Mac の設定に合わせ、変わったら書き直す
  autoMode = mode === "auto";
  r.dataset.theme = autoMode ? (darkQuery().matches ? "dark" : "light") : mode;
  if (!watching && typeof window !== "undefined") {
    watching = true;
    darkQuery().addEventListener("change", (e) => { if (autoMode) r.dataset.theme = e.matches ? "dark" : "light"; });
  }
}
let autoMode = true, watching = false;
const darkQuery = () => window.matchMedia("(prefers-color-scheme: dark)");
