import { Suspense, lazy, useEffect, useRef, useState } from "react";
import { AnimatePresence, motion } from "motion/react";
import { revealItemInDir } from "@tauri-apps/plugin-opener";
import { AlertTriangle, Box, Eye, EyeOff, FileText, FlipVertical2, FolderOpen, ListTree, Pause, Play, Rotate3d, RotateCcw, X } from "lucide-react";
import { FORMAT_NAMES, Z_UP, closePreview, formatBytes, isPdf, usePreview, type ModelFile } from "../../lib/preview";
import type { MeshInfo, ModelStats, ViewMode } from "../../lib/modelStage";
import type { ViewerHandle, ViewerOptions } from "./ModelViewer";
import { notify } from "../../lib/notify";
import { cn } from "../../lib/utils";
import { soft } from "../../lib/motion";
import { Tooltip } from "./Tooltip";

// three.js は大きいので、初めてプレビューを開いたときに読み込む
const ModelViewer = lazy(() => import("./ModelViewer"));

const WIDTH_KEY = "mac-agent-app:preview-w";
const MIN_W = 320;
/** これより狭いウィンドウでは、会話の上に重ねて出す */
const SIDE_MIN_WINDOW = 900;

const num = (n: number) => n.toLocaleString("ja-JP");
const dim = (n: number) => (n === 0 ? "0" : Math.abs(n) >= 100 ? Math.round(n).toLocaleString("ja-JP") : +n.toPrecision(3) + "");
const folderOf = (p: string) => {
  const dir = p.slice(0, p.lastIndexOf("/")) || "/";
  const home = dir.match(/^\/Users\/[^/]+/)?.[0];
  return home ? "~" + dir.slice(home.length) : dir;
};

function useWindowWidth() {
  const [w, setW] = useState(() => (typeof window === "undefined" ? 1200 : window.innerWidth));
  useEffect(() => {
    const on = () => setW(window.innerWidth);
    window.addEventListener("resize", on);
    return () => window.removeEventListener("resize", on);
  }, []);
  return w;
}

// 右に出る 3D プレビュー。広いウィンドウでは会話の横に並び、狭いときは上に重なる
export function PreviewPanel() {
  const file = usePreview();
  const winW = useWindowWidth();
  const side = winW >= SIDE_MIN_WINDOW;
  const maxW = Math.max(MIN_W, Math.min(900, winW - 460));
  const [width, setWidth] = useState(() => {
    const saved = Number(localStorage.getItem(WIDTH_KEY));
    return Number.isFinite(saved) && saved >= MIN_W ? saved : 420;
  });
  const [dragging, setDragging] = useState(false);
  const w = Math.min(Math.max(width, MIN_W), maxW);

  // 左のふちをドラッグして幅を変える。ダブルクリックで元の幅
  const startResize = (e: React.PointerEvent) => {
    e.preventDefault();
    const startX = e.clientX, startW = w;
    setDragging(true);
    const move = (ev: PointerEvent) => setWidth(Math.min(Math.max(startW + (startX - ev.clientX), MIN_W), maxW));
    const up = () => {
      setDragging(false);
      window.removeEventListener("pointermove", move);
      window.removeEventListener("pointerup", up);
      setWidth((v) => { try { localStorage.setItem(WIDTH_KEY, String(Math.round(v))); } catch { /* 無視 */ } return v; });
    };
    window.addEventListener("pointermove", move);
    window.addEventListener("pointerup", up);
  };

  if (side) {
    return (
      <AnimatePresence initial={false}>
        {file && (
          <motion.aside
            key="preview"
            aria-label="3D プレビュー"
            initial={{ width: 0, opacity: 0 }}
            animate={{ width: w, opacity: 1 }}
            exit={{ width: 0, opacity: 0 }}
            transition={dragging ? { duration: 0 } : soft}
            className="relative h-full shrink-0 overflow-hidden"
          >
            <div
              role="separator"
              aria-orientation="vertical"
              aria-label="プレビューの幅を変える"
              onPointerDown={startResize}
              onDoubleClick={() => { setWidth(420); try { localStorage.removeItem(WIDTH_KEY); } catch { /* 無視 */ } }}
              className={cn("no-drag absolute inset-y-0 left-0 z-10 w-2 cursor-col-resize", dragging && "bg-accent/20")}
            />
            <div className="h-full py-2 pr-2 pl-1" style={{ width: w }}>
              <PanelBody file={file} />
            </div>
          </motion.aside>
        )}
      </AnimatePresence>
    );
  }
  return (
    <AnimatePresence>
      {file && (
        <>
          <motion.div key="shade" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} className="absolute inset-0 z-40 bg-black/15 backdrop-blur-[6px]" onClick={closePreview} aria-hidden />
          <motion.aside
            key="sheet"
            aria-label="3D プレビュー"
            initial={{ x: "105%" }}
            animate={{ x: 0 }}
            exit={{ x: "105%" }}
            transition={soft}
            className="absolute inset-y-0 right-0 z-50 w-[min(100%,560px)] p-2"
          >
            <PanelBody file={file} />
          </motion.aside>
        </>
      )}
    </AnimatePresence>
  );
}

const VIEWS: { id: ViewMode; name: string; tip: string }[] = [
  { id: "solid", name: "面", tip: "ふつうの見た目" },
  { id: "mesh", name: "面＋線", tip: "面の上に、メッシュ（三角形の線）を重ねる" },
  { id: "wire", name: "線", tip: "メッシュの線だけ" },
];

function PanelBody({ file }: { file: ModelFile }) {
  if (isPdf(file)) return <PdfBody file={file} />;
  return <ModelBody file={file} />;
}

function Header({ file }: { file: ModelFile }) {
  const Icon = isPdf(file) ? FileText : Box;
  return (
    <header data-tauri-drag-region className="drag flex h-12 shrink-0 items-center gap-2 pr-1.5 pl-3.5">
      <Icon className="size-4 shrink-0 text-accent" aria-hidden />
      <h2 data-tauri-drag-region className="min-w-0 flex-1 truncate text-[14px] font-semibold" title={file.path}>{file.name}</h2>
      <span className="shrink-0 rounded-full bg-hover px-2 py-0.5 text-[11px] font-semibold text-mute">{FORMAT_NAMES[file.ext]}</span>
      <Tooltip label="プレビューを閉じる">
        <motion.button whileTap={{ scale: 0.88 }} type="button" onClick={closePreview} className="no-drag grid size-8 place-items-center rounded-full text-mute hover:bg-hover hover:text-ink" aria-label="プレビューを閉じる">
          <X className="size-[17px]" />
        </motion.button>
      </Tooltip>
    </header>
  );
}

const reveal = (file: ModelFile) => revealItemInDir(file.path).catch((e) => notify({ kind: "error", title: "Finder で表示できませんでした", detail: String(e) }));
const RevealButton = ({ file }: { file: ModelFile }) => (
  <button type="button" onClick={() => reveal(file)} className="flex min-h-8 shrink-0 items-center gap-1.5 rounded-full px-2.5 text-[12.5px] font-medium text-accent hover:bg-hover">
    <FolderOpen className="size-4" />Finder で表示
  </button>
);

// PDF は Mac の WebKit の表示機能でそのまま見せる
function PdfBody({ file }: { file: ModelFile }) {
  return (
    <div className="glass-side sheen flex h-full flex-col overflow-hidden rounded-[18px]">
      <Header file={file} />
      <div className="relative mx-2 min-h-0 flex-1 overflow-hidden rounded-[14px] bg-white shadow-[inset_0_0_0_0.5px_var(--line)]">
        <iframe key={file.url} src={file.url} title={`${file.name} のプレビュー`} className="absolute inset-0 size-full border-0" />
      </div>
      <div className="flex shrink-0 items-center gap-2 px-3.5 pt-2 pb-3">
        <p className="min-w-0 flex-1 truncate text-[12px] text-mute" title={file.path}>PDF · {formatBytes(file.size)} · {folderOf(file.path)}</p>
        <RevealButton file={file} />
      </div>
    </div>
  );
}

function ModelBody({ file }: { file: ModelFile }) {
  const viewer = useRef<ViewerHandle>(null);
  const [stats, setStats] = useState<ModelStats | null>(null);
  const [progress, setProgress] = useState(0);
  const [error, setError] = useState("");
  const [hint, setHint] = useState(true);
  const [options, setOptions] = useState<ViewerOptions>({ autoRotate: false, view: "solid", zUp: Z_UP.has(file.ext), playing: true });
  const [listOpen, setListOpen] = useState(false);
  const [meshes, setMeshes] = useState<MeshInfo[]>([]);
  const [hot, setHot] = useState<string | null>(null);
  const loading = !stats && !error;

  // 別のファイル（作り直されたものも含む）を開いたら、表示を最初に戻す
  useEffect(() => {
    setStats(null);
    setProgress(0);
    setError("");
    setHint(true);
    setMeshes([]);
    setOptions((o) => ({ ...o, zUp: Z_UP.has(file.ext), playing: true }));
  }, [file.url, file.ext]);
  useEffect(() => {
    if (!stats || !hint) return;
    const t = setTimeout(() => setHint(false), 7000);
    return () => clearTimeout(t);
  }, [stats, hint]);

  const toggle = (k: "autoRotate" | "zUp" | "playing") => setOptions((o) => ({ ...o, [k]: !o[k] }));
  const tool = "grid size-8 shrink-0 place-items-center rounded-full text-mute transition-colors hover:bg-hover hover:text-ink disabled:opacity-35";
  const hasMesh = !!stats && stats.meshes > 0;
  const refreshMeshes = () => setMeshes(viewer.current?.meshes() ?? []);
  const showMesh = (id: string, visible: boolean) => { viewer.current?.setMeshVisible(id, visible); refreshMeshes(); };
  const on = "bg-accent/15 text-accent hover:bg-accent/20 hover:text-accent";

  const info = stats
    ? [
        FORMAT_NAMES[file.ext],
        formatBytes(file.size),
        stats.points ? `点 ${num(stats.points)}` : `三角形 ${num(stats.triangles)}`,
        `頂点 ${num(stats.vertices)}`,
        ...(stats.meshes > 1 ? [`メッシュ ${num(stats.meshes)}`] : []),
        `大きさ ${stats.size.map(dim).join(" × ")}`,
        ...(stats.animations.length ? [`アニメーション ${stats.animations.length}`] : []),
      ]
    : [FORMAT_NAMES[file.ext], formatBytes(file.size)];

  return (
    <div className="glass-side sheen flex h-full flex-col overflow-hidden rounded-[18px]">
      <Header file={file} />

      <div className="viewer-bg relative mx-2 min-h-0 flex-1 overflow-hidden rounded-[14px] shadow-[inset_0_0_0_0.5px_var(--line)]">
        {!error && (
          <Suspense fallback={null}>
            <ModelViewer
              key={file.url}
              ref={viewer}
              file={file}
              options={options}
              onLoaded={(s, zUp) => { setStats(s); setOptions((o) => (o.zUp === zUp ? o : { ...o, zUp })); setMeshes(viewer.current?.meshes() ?? []); }}
              onProgress={setProgress}
              onError={setError}
              onInteract={() => setHint(false)}
            />
          </Suspense>
        )}
        <AnimatePresence>
          {loading && (
            <motion.div key="loading" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} className="pointer-events-none absolute inset-0 grid place-items-center">
              <div className="flex flex-col items-center gap-3 text-[13px] text-mute" role="status">
                <span className="orb size-6" aria-hidden />
                <span className="shimmer font-medium">読み込んでいます…{progress > 0 && progress < 1 ? ` ${Math.round(progress * 100)}%` : ""}</span>
              </div>
            </motion.div>
          )}
          {error && (
            <motion.div key="error" initial={{ opacity: 0, y: 6 }} animate={{ opacity: 1, y: 0 }} className="absolute inset-0 grid place-items-center p-6">
              <div role="alert" className="max-w-[300px] text-center">
                <AlertTriangle className="mx-auto mb-2 size-6 text-warn" />
                <p className="text-[14px] font-semibold">このモデルを表示できませんでした</p>
                <p className="mt-1 text-[12.5px] leading-snug break-words text-mute">{error}</p>
              </div>
            </motion.div>
          )}
          {stats && hint && (
            <motion.p
              key="hint"
              initial={{ opacity: 0, y: 6 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: 6 }}
              className="glass pointer-events-none absolute bottom-3 left-1/2 -translate-x-1/2 rounded-full px-3 py-1 text-[12px] whitespace-nowrap text-mute"
            >
              ドラッグで回す · スクロールで拡大 · 右ドラッグで移動
            </motion.p>
          )}
        </AnimatePresence>
      </div>

      <AnimatePresence initial={false}>
        {listOpen && stats && (
          <motion.div key="list" initial={{ height: 0, opacity: 0 }} animate={{ height: "auto", opacity: 1 }} exit={{ height: 0, opacity: 0 }} className="shrink-0 overflow-hidden">
            <ul className="scroll-soft mx-2 mt-2 max-h-[34vh] overflow-y-auto rounded-[12px] bg-hover p-1" aria-label="メッシュの一覧" onMouseLeave={() => { setHot(null); viewer.current?.highlight(null); }}>
              {meshes.slice(0, 300).map((m) => (
                <li key={m.id} className={cn("flex items-center gap-1 rounded-[8px] pr-2 text-[12.5px]", hot === m.id && "bg-bg/80")} onMouseEnter={() => { setHot(m.id); viewer.current?.highlight(m.id); }}>
                  <button type="button" onClick={() => showMesh(m.id, !m.visible)} className="grid size-7 shrink-0 place-items-center rounded-md text-mute hover:text-ink" aria-label={`${m.name} を${m.visible ? "隠す" : "見せる"}`} aria-pressed={m.visible}>
                    {m.visible ? <Eye className="size-3.5" /> : <EyeOff className="size-3.5 text-faint" />}
                  </button>
                  <button type="button" onClick={() => viewer.current?.focus(m.id)} title={`${m.name}${m.material ? `（${m.material}）` : ""}。押すと寄ります`} className={cn("min-w-0 flex-1 truncate py-1 text-left font-medium", !m.visible && "text-faint")}>
                    {m.name}
                  </button>
                  <span className="shrink-0 text-[11.5px] text-faint tabular-nums">{m.kind === "points" ? `点 ${num(m.vertices)}` : `△ ${num(m.triangles)}`}</span>
                </li>
              ))}
              {meshes.length > 300 && <li className="px-2 py-1 text-[12px] text-faint">ほか {num(meshes.length - 300)} 個</li>}
              {!meshes.length && <li className="px-2 py-1 text-[12px] text-faint">メッシュがありません</li>}
            </ul>
          </motion.div>
        )}
      </AnimatePresence>

      <div className="flex shrink-0 items-center gap-0.5 overflow-x-auto px-2 pt-2" role="toolbar" aria-label="3D プレビューの操作">
        <Tooltip label="視点を戻す" side="top">
          <button type="button" onClick={() => viewer.current?.resetView()} disabled={!stats} className={tool} aria-label="視点を戻す"><RotateCcw className="size-4" /></button>
        </Tooltip>
        <Tooltip label="自動で回す" side="top">
          <button type="button" onClick={() => toggle("autoRotate")} disabled={!stats} aria-pressed={options.autoRotate} className={cn(tool, options.autoRotate && on)} aria-label="自動で回す"><Rotate3d className="size-4" /></button>
        </Tooltip>
        <div className="mx-0.5 flex shrink-0 rounded-full bg-hover p-0.5" role="radiogroup" aria-label="表示">
          {VIEWS.map((v) => (
            <Tooltip key={v.id} label={v.tip} side="top">
              <button
                type="button"
                role="radio"
                aria-checked={options.view === v.id}
                disabled={!hasMesh}
                onClick={() => setOptions((o) => ({ ...o, view: v.id }))}
                className={cn("min-h-7 rounded-full px-2 text-[12px] font-medium whitespace-nowrap transition-colors disabled:opacity-35", options.view === v.id ? "bg-bg text-ink shadow-[0_1px_2px_rgba(0,0,0,.12)]" : "text-mute hover:text-ink")}
              >
                {v.name}
              </button>
            </Tooltip>
          ))}
        </div>
        <Tooltip label="メッシュの一覧" side="top">
          <button type="button" onClick={() => { refreshMeshes(); setListOpen((o) => !o); }} disabled={!stats} aria-pressed={listOpen} aria-expanded={listOpen} className={cn(tool, listOpen && on)} aria-label="メッシュの一覧"><ListTree className="size-4" /></button>
        </Tooltip>
        <Tooltip label={options.zUp ? "上下の向きを戻す（Y を上に）" : "立たせる（Z を上に）"} side="top">
          <button type="button" onClick={() => toggle("zUp")} disabled={!stats} aria-pressed={options.zUp} className={cn(tool, options.zUp && on)} aria-label="上下の向きを入れ替える"><FlipVertical2 className="size-4" /></button>
        </Tooltip>
        {!!stats?.animations.length && (
          <Tooltip label={options.playing ? `アニメーションを止める（${stats.animations[0]}）` : `アニメーションを動かす（${stats.animations[0]}）`} side="top">
            <button type="button" onClick={() => toggle("playing")} className={cn(tool, options.playing && on)} aria-pressed={options.playing} aria-label="アニメーション">
              {options.playing ? <Pause className="size-4" /> : <Play className="size-4" />}
            </button>
          </Tooltip>
        )}
        <span className="flex-1" />
        <RevealButton file={file} />
      </div>

      <footer className="shrink-0 px-3.5 pt-1 pb-3">
        <p className="text-[12px] leading-snug text-mute tabular-nums" aria-live="polite">{info.join(" · ")}</p>
        <p className="truncate text-[11.5px] text-faint" title={file.path}>{folderOf(file.path)}</p>
      </footer>
    </div>
  );
}
