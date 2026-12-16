import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { AnimatePresence, LayoutGroup, MotionConfig, motion } from "motion/react";
import { ArrowDown, Box, Check, Code, Copy, FileDown, FilePlus2, File as FileIcon, Folder, FolderSearch, Lightbulb, PanelLeft, RotateCcw, Settings, Sigma, SquarePen, Table } from "lucide-react";
import { getCurrentWebview } from "@tauri-apps/api/webview";
import { open as openDialog } from "@tauri-apps/plugin-dialog";
import { invoke } from "@tauri-apps/api/core";
import { Sidebar } from "./components/agent/Sidebar";
import { ChatComposer } from "./components/agent/ChatComposer";
import { TrafficLights } from "./components/agent/TrafficLights";
import { SettingsDialog } from "./components/agent/SettingsDialog";
import { ThinkingLoader } from "./components/agent/ThinkingLoader";
import { AgentPlan } from "./components/agent/AgentPlan";
import { ToolCallCard } from "./components/agent/ToolCallCard";
import { ToolGroup } from "./components/agent/ToolGroup";
import { ApprovalCard } from "./components/agent/ApprovalCard";
import { ResponseStream } from "./components/agent/ResponseStream";
import { AgentOrbit } from "./components/agent/AgentOrbit";
import { Toaster } from "./components/agent/Toaster";
import { Tooltip } from "./components/agent/Tooltip";
import { PreviewPanel } from "./components/agent/PreviewPanel";
import { ModelFiles } from "./components/agent/ModelFiles";
import { LayoutEditor } from "./components/agent/LayoutEditor";
import { PrintView } from "./components/agent/PrintView";
import { isModelPath, openModelPath } from "./lib/preview";
import { addProject, folderName as baseName, projectOf, removeProject, useProjects } from "./lib/projects";
import { exportPdf } from "./lib/pdf";
import { provider } from "./lib/provider";
import type { AgentEvent, ApprovalAnswer, Attachment, Conversation, Message, Part, ToolCall, ToolKind } from "./lib/types";
import { cn, uid } from "./lib/utils";
import { ease, soft, spring } from "./lib/motion";
import { MOD, isTauri } from "./lib/env";
import { AGENT_MODES, SIDE_WIDTH, getSettings, stepScale, updateSettings, useSettings } from "./lib/settings";
import { AGENT_NAMES } from "./lib/acpProvider";
import { DEEPSEEK_NAME, getDeepSeekKey, useDeepSeekKey } from "./lib/deepseek";
import { notify } from "./lib/notify";
import { conversationUsage } from "./lib/tokens";

const STORE = "mac-agent-app:v1";
const SIDE = "mac-agent-app:side";
// 本物の AI のときの試し方。作業フォルダの中で済む、安全なものだけにする
const AGENT_SUGGESTIONS = [
  { text: "作業フォルダに何があるか教えて", Icon: FolderSearch },
  { text: "hello.py を作って、実行して結果を見せて", Icon: FilePlus2 },
  { text: "簡単な家の 3D モデルを OBJ で作って", Icon: Box },
  { text: "Tauri と Electron の違いを表にまとめて", Icon: Table },
];
// API キーで使う AI（会話だけ）のときの試し方
const CHAT_SUGGESTIONS = [
  { text: "Tauri と Electron の違いを表にまとめて", Icon: Table },
  { text: "Python で素数を求める関数を書いて", Icon: Code },
  { text: "二次方程式の解の公式を、数式で説明して", Icon: Sigma },
  { text: "集中力を保つコツを5つ教えて", Icon: Lightbulb },
];
/** レイアウトを調整するときに、空の会話の代わりに見せる見本 */
const SAMPLE: Message[] = [
  { id: "sample-u", role: "user", text: "会話の欄の幅を確かめたいので、見本を見せて", at: 0 },
  { id: "sample-a", role: "assistant", at: 0, model: "claude", parts: [{ kind: "text", id: "sample-t", streaming: false, text: "これは見本の答えです。会話の欄の幅を変えると、この文章が折り返す位置と、下の入力欄の幅が変わります。\n\n| 項目 | 内容 |\n|---|---|\n| 会話の欄 | 点線の内側 |\n| 左のタブ | 会話の一覧 |\n\n```ts\nconst width = 760; // 会話の欄の幅\n```" }] },
];
const GREETING = "今日は何をしましょうか？";

if (isTauri) document.documentElement.classList.add("tauri");

const newConv = (projectId?: string): Conversation => ({ id: uid(), title: "新しい会話", messages: [], updatedAt: Date.now(), ...(projectId ? { projectId } : {}) });

function load(): Conversation[] {
  try {
    const raw = localStorage.getItem(STORE);
    if (raw) {
      const list = JSON.parse(raw) as Conversation[];
      if (Array.isArray(list) && list.length) return list;
    }
  } catch { /* 保存できない環境では毎回まっさらから */ }
  return [newConv()];
}

function useMedia(q: string, fallback = true) {
  const [v, setV] = useState(() => (typeof matchMedia === "undefined" ? fallback : matchMedia(q).matches));
  useEffect(() => {
    const m = matchMedia(q);
    const on = () => setV(m.matches);
    m.addEventListener("change", on);
    return () => m.removeEventListener("change", on);
  }, [q]);
  return v;
}

/*
 * 続けて行った「読む・探す・開く・考える」ツールは1行（ToolGroup）にまとめる。
 * ファイルの書き換え・コマンド・削除・移動は、変更点や結果を見せたいので1つずつ出す。
 */
type RenderItem = { type: "part"; part: Part } | { type: "group"; id: string; calls: ToolCall[] };
const LOUD = new Set<ToolKind>(["edit", "execute", "delete", "move"]);
const isQuiet = (p: Part): p is Extract<Part, { kind: "tool" }> =>
  p.kind === "tool" && !LOUD.has(p.call.kind as ToolKind) && !p.call.content?.some((c) => c.type !== "text");

function groupParts(parts: Part[]): RenderItem[] {
  const out: RenderItem[] = [];
  let run: Extract<Part, { kind: "tool" }>[] = [];
  const flush = () => {
    // 最初の1つと同じ key にして、2つ目が来たときに1行へなめらかにまとまるようにする
    if (run.length >= 2) out.push({ type: "group", id: run[0].id, calls: run.map((p) => p.call) });
    else run.forEach((p) => out.push({ type: "part", part: p }));
    run = [];
  };
  for (const p of parts) {
    if (isQuiet(p)) run.push(p);
    else { flush(); out.push({ type: "part", part: p }); }
  }
  flush();
  return out;
}

function Fade({ children, className }: { children: React.ReactNode; className?: string }) {
  return (
    <motion.div
      layout="position"
      initial={{ opacity: 0, y: 8, filter: "blur(4px)" }}
      animate={{ opacity: 1, y: 0, filter: "blur(0px)" }}
      transition={{ ...soft, filter: { duration: 0.35 } }}
      className={className}
    >
      {children}
    </motion.div>
  );
}

function MessageActions({ text, onRetry, onPdf }: { text: string; onRetry: () => void; onPdf: () => void }) {
  const [copied, setCopied] = useState(false);
  const copy = async () => {
    try { await navigator.clipboard.writeText(text); setCopied(true); setTimeout(() => setCopied(false), 1500); }
    catch { notify({ kind: "error", title: "コピーできませんでした" }); }
  };
  const btn = "grid size-8 place-items-center rounded-lg text-mute hover:bg-hover hover:text-ink";
  return (
    <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} transition={{ delay: 0.15 }} className="-ml-1.5 flex gap-0.5">
      <Tooltip label={copied ? "コピーしました" : "答えをコピー"}>
        <motion.button whileTap={{ scale: 0.88 }} type="button" onClick={copy} className={btn} aria-label="答えをコピー">
          <AnimatePresence mode="popLayout" initial={false}>
            <motion.span key={String(copied)} initial={{ scale: 0.5, opacity: 0 }} animate={{ scale: 1, opacity: 1 }} exit={{ scale: 0.5, opacity: 0 }}>
              {copied ? <Check className="size-4 text-ok" /> : <Copy className="size-4" />}
            </motion.span>
          </AnimatePresence>
        </motion.button>
      </Tooltip>
      <Tooltip label="もう一度">
        <motion.button whileTap={{ scale: 0.88, rotate: -120 }} type="button" onClick={onRetry} className={btn} aria-label="もう一度">
          <RotateCcw className="size-4" />
        </motion.button>
      </Tooltip>
      <Tooltip label="この答えを PDF で保存">
        <motion.button whileTap={{ scale: 0.88 }} type="button" onClick={onPdf} className={btn} aria-label="この答えを PDF で保存">
          <FileDown className="size-4" />
        </motion.button>
      </Tooltip>
    </motion.div>
  );
}

export default function App() {
  const [convs, setConvs] = useState<Conversation[]>(load);
  const [activeId, setActiveId] = useState(() => convs[0].id);
  // 選んだ AI は覚えておく（最初は Claude Code）
  const [model, setModelState] = useState(() => {
    const saved = getSettings().model;
    return provider.models.some((m) => m.id === saved) ? saved : provider.models[0].id;
  });
  const setModel = (id: string) => {
    setModelState(id);
    updateSettings({ model: id });
    // キーがまだなら、登録する場所へ案内する
    if (provider.models.find((m) => m.id === id)?.api === "deepseek" && getDeepSeekKey() === null) {
      notify({ kind: "info", title: "DeepSeek の API キーが未登録です", detail: "設定の「API キー」で登録すると使えます。", action: { label: "設定を開く", run: () => setSettingsOpen(true) } });
    }
  };
  const settings = useSettings();
  const deepseekKey = useDeepSeekKey();
  // キーが未登録なら、メニューの説明でそう知らせる
  const models = useMemo(
    () => provider.models.map((m) => (m.api === "deepseek" && deepseekKey === null ? { ...m, note: "API キーが未登録です（設定で登録）" } : m)),
    [deepseekKey],
  );
  const current = provider.models.find((m) => m.id === model) ?? provider.models[0];
  const agentName = current.agent ? AGENT_NAMES[current.agent] : null;
  const apiName = current.api === "deepseek" ? DEEPSEEK_NAME : null;
  const projects = useProjects();
  const [busy, setBusy] = useState(false);
  const wide = useMedia("(min-width: 768px)");
  // 大きな画面のブラウザでは、Mac のデスクトップに浮かぶウィンドウとして見せる
  const framed = useMedia("(min-width: 1000px) and (min-height: 620px)", false) && !isTauri;
  const [sideOpen, setSideOpen] = useState(() => { try { return localStorage.getItem(SIDE) !== "0"; } catch { return true; } });
  const [drawer, setDrawer] = useState(false);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [atBottom, setAtBottom] = useState(true);
  // いま終わったばかりの答え（そこで作られた 3D モデルを自動でプレビューする）
  const [justFinished, setJustFinished] = useState<string | null>(null);
  // ファイルをウィンドウの上までドラッグしているか（3D モデルならプレビュー、それ以外は添付）
  const [dropping, setDropping] = useState<null | "preview" | "attach">(null);
  // 次に送るときに添えるフォルダやファイル
  const [attachments, setAttachments] = useState<Attachment[]>([]);
  // レイアウトのカスタマイズ（設定から開く）
  const [layoutOpen, setLayoutOpen] = useState(false);
  // 左のタブの幅をドラッグで変えている間（なめらかな動きを止める）
  const [resizing, setResizing] = useState(false);
  const abortRef = useRef<AbortController | null>(null);
  const approvals = useRef(new Map<string, (a: ApprovalAnswer) => void>());
  const scroller = useRef<HTMLDivElement>(null);

  const active = convs.find((c) => c.id === activeId) ?? convs[0];
  const project = projectOf(active.projectId);
  const workFolder = project ? project.name : settings.cwd ? baseName(settings.cwd) : "Agent";
  // レイアウトの調整中は、空の会話の代わりに見本を出す
  const sample = layoutOpen && active.messages.length === 0;
  const shown = sample ? SAMPLE : active.messages;
  const empty = shown.length === 0;
  const showSide = wide ? sideOpen || layoutOpen : drawer;
  const sideW = settings.sideWidth;
  // コンテキストメーター用：この会話で使った量の目安。本物の AI からは実際の値が届く
  const usage = useMemo(() => conversationUsage(active.messages), [active.messages]);
  const realUsage = current.agent || current.api ? active.usage : undefined;

  useEffect(() => { try { localStorage.setItem(STORE, JSON.stringify(convs)); } catch { /* 無視 */ } }, [convs]);
  useEffect(() => { try { localStorage.setItem(SIDE, sideOpen ? "1" : "0"); } catch { /* 無視 */ } }, [sideOpen]);

  // 下の方を見ているときだけ、新しい内容に合わせて下へ送る
  useEffect(() => {
    const el = scroller.current;
    if (el && atBottom) el.scrollTop = el.scrollHeight;
  }, [convs, atBottom]);

  const onScroll = () => {
    const el = scroller.current;
    if (el) setAtBottom(el.scrollHeight - el.scrollTop - el.clientHeight < 80);
  };
  const toBottom = () => scroller.current?.scrollTo({ top: scroller.current.scrollHeight, behavior: "smooth" });

  const updateConv = (id: string, fn: (c: Conversation) => Conversation) =>
    setConvs((cs) => cs.map((c) => (c.id === id ? fn(c) : c)));

  const updateParts = (cid: string, mid: string, fn: (p: Part[]) => Part[]) =>
    updateConv(cid, (c) => ({
      ...c,
      updatedAt: Date.now(),
      messages: c.messages.map((m) => (m.id === mid && m.role === "assistant" ? { ...m, parts: fn(m.parts) } : m)),
    }));

  const send = useCallback(async (typed: string) => {
    const cid = active.id;
    const history = active.messages;
    const mid = uid();
    const files = attachments;
    const text = typed || (files.length ? "添えたものを見てください。" : "");
    if (!text) return;
    setAttachments([]);
    const user: Message = { id: uid(), role: "user", text, at: Date.now(), ...(files.length ? { attachments: files } : {}) };
    const bot: Message = { id: mid, role: "assistant", parts: [], at: Date.now(), model };
    setAtBottom(true);
    updateConv(cid, (c) => ({
      ...c,
      title: c.messages.length ? c.title : text.slice(0, 22),
      updatedAt: Date.now(),
      messages: [...c.messages, user, bot],
    }));
    setBusy(true);
    const ac = new AbortController();
    abortRef.current = ac;

    const emit = (e: AgentEvent) => {
      if (e.type === "status") {
        updateConv(cid, (c) => ({ ...c, messages: c.messages.map((m) => (m.id === mid && m.role === "assistant" ? { ...m, status: e.label ?? undefined } : m)) }));
        return;
      }
      if (e.type === "usage") { updateConv(cid, (c) => ({ ...c, usage: { used: e.used, size: e.size } })); return; }
      if (e.type === "notice") { notify({ kind: e.kind, title: e.title, detail: e.detail }); return; }
      updateParts(cid, mid, (parts) => {
        switch (e.type) {
          case "thinking":
            return [...parts, { kind: "thinking", id: uid(), label: e.label, done: false }];
          case "thinking-done":
            return parts.map((p) => (p.kind === "thinking" && !p.done ? { ...p, done: true, ms: e.ms } : p));
          case "plan": {
            const steps = e.steps.map((s) => ({ ...s, status: s.status ?? ("pending" as const) }));
            return parts.some((p) => p.kind === "plan")
              ? parts.map((p) => (p.kind === "plan" ? { ...p, steps } : p))
              : [...parts, { kind: "plan", id: uid(), steps }];
          }
          case "thinking-text": {
            const i = parts.map((p) => p.kind === "thinking" && !p.done).lastIndexOf(true);
            if (i < 0) return parts;
            const t = parts[i] as Extract<Part, { kind: "thinking" }>;
            return [...parts.slice(0, i), { ...t, text: (t.text ?? "") + e.delta }, ...parts.slice(i + 1)];
          }
          case "step":
            return parts.map((p) => (p.kind === "plan" ? { ...p, steps: p.steps.map((s) => (s.id === e.id ? { ...s, status: e.status } : s)) } : p));
          case "tool": {
            const has = parts.some((p) => p.kind === "tool" && p.call.id === e.call.id);
            return has
              ? parts.map((p) => (p.kind === "tool" && p.call.id === e.call.id ? { ...p, call: e.call } : p))
              : [...parts, { kind: "tool", id: e.call.id, call: e.call }];
          }
          case "text": {
            const last = parts[parts.length - 1];
            if (last?.kind === "text" && last.streaming) return [...parts.slice(0, -1), { ...last, text: last.text + e.delta }];
            return [...parts, { kind: "text", id: uid(), text: e.delta, streaming: true }];
          }
          case "text-end":
            return parts.map((p) => (p.kind === "text" ? { ...p, streaming: false } : p));
        }
      });
    };

    const requestApproval: Parameters<typeof provider.run>[3]["requestApproval"] = (a) =>
      new Promise((resolve, reject) => {
        const id = uid();
        updateParts(cid, mid, (parts) => [...parts, { kind: "approval", id, approval: { ...a, id, state: "waiting" } }]);
        approvals.current.set(id, (answer) => {
          approvals.current.delete(id);
          const state = answer === "always" ? "always" : answer ? "approved" : "denied";
          updateParts(cid, mid, (parts) => parts.map((p) => (p.kind === "approval" && p.id === id ? { ...p, approval: { ...p.approval, state } } : p)));
          resolve(answer);
        });
        ac.signal.addEventListener("abort", () => reject(new DOMException("aborted", "AbortError")), { once: true });
      });

    try {
      await provider.run(text, history, model, { conversationId: cid, cwd: projectOf(active.projectId)?.path, attachments: files, emit, requestApproval, signal: ac.signal });
    } catch (err) {
      const stopped = err instanceof DOMException && err.name === "AbortError";
      // 「Error: 」は付けずに、中身の文だけを見せる
      const reason = err instanceof Error ? err.message : String(err);
      if (!stopped) notify({ kind: "error", title: "エラーが起きました", detail: reason });
      updateConv(cid, (c) => ({
        ...c,
        messages: c.messages.map((m) =>
          m.id === mid && m.role === "assistant"
            ? {
                ...m,
                stopped,
                parts: [
                  ...m.parts.map((p): Part =>
                    p.kind === "text" ? { ...p, streaming: false }
                    : p.kind === "thinking" ? { ...p, done: true, ms: p.ms ?? 0 }
                    : p.kind === "approval" && p.approval.state === "waiting" ? { ...p, approval: { ...p.approval, state: "denied" } }
                    : p.kind === "tool" && p.call.status === "running" ? { ...p, call: { ...p.call, status: "error", result: "止めました" } }
                    : p.kind === "plan" ? { ...p, steps: p.steps.map((s) => (s.status === "running" || s.status === "pending" ? { ...s, status: "skipped" } : s)) }
                    : p),
                  ...(stopped ? [] : [{ kind: "text" as const, id: uid(), text: `エラーが起きました: ${reason}`, streaming: false }]),
                ],
              }
            : m),
      }));
      approvals.current.clear();
    } finally {
      // 終わったら「準備しています」などの知らせを消す
      updateConv(cid, (c) => ({ ...c, messages: c.messages.map((m) => (m.id === mid && m.role === "assistant" && m.status ? { ...m, status: undefined } : m)) }));
      setJustFinished(mid);
      setBusy(false);
      abortRef.current = null;
    }
  }, [active, model, attachments]);

  const stop = () => abortRef.current?.abort();

  /** 新しい会話。プロジェクトを指定すると、そのフォルダで作業する会話になる */
  const newChat = (projectId?: string) => {
    if (busy) stop();
    const emptyConv = convs.find((c) => c.messages.length === 0 && (c.projectId ?? undefined) === projectId);
    if (emptyConv) setActiveId(emptyConv.id);
    else {
      const c = newConv(projectId);
      setConvs((cs) => [c, ...cs]);
      setActiveId(c.id);
    }
    setDrawer(false);
  };

  const pickFolder = async (title: string) => {
    try {
      const dir = await openDialog({ directory: true, multiple: false, title });
      return typeof dir === "string" && dir ? dir : null;
    } catch (e) {
      notify({ kind: "error", title: "フォルダを選べませんでした", detail: String(e) });
      return null;
    }
  };
  const newProject = async () => {
    if (!isTauri) { notify({ kind: "info", title: "プロジェクトは Mac アプリの中でだけ作れます" }); return; }
    const dir = await pickFolder("プロジェクトにするフォルダ");
    if (!dir) return;
    const { project, existed } = addProject(dir);
    if (existed) notify({ kind: "info", title: `「${project.name}」はもうプロジェクトになっています` });
    newChat(project.id);
  };
  const dropProject = (id: string) => {
    const p = projectOf(id);
    removeProject(id);
    setConvs((cs) => cs.map((c) => (c.projectId === id ? { ...c, projectId: undefined } : c)));
    if (p) notify({ kind: "info", title: `「${p.name}」を一覧から外しました`, detail: "中の会話は「チャット」に移しました。フォルダは消していません。" });
  };
  const moveConv = (id: string, projectId: string | undefined) =>
    setConvs((cs) => cs.map((c) => (c.id === id ? { ...c, projectId } : c)));

  // フォルダやファイルを添える
  const addAttachments = async (paths: string[], kind?: Attachment["kind"]) => {
    const add = await Promise.all(paths.filter(Boolean).map(async (path): Promise<Attachment> => {
      // 種類がわからないとき（ドラッグで落としたもの）は、フォルダかどうか Mac に聞く
      const k = kind ?? (await invoke("agent_check_cwd", { path }).then(() => "folder" as const, () => "file" as const));
      return { path, name: baseName(path), kind: k };
    }));
    setAttachments((cur) => [...cur, ...add.filter((a) => !cur.some((x) => x.path === a.path))].slice(0, 10));
  };
  const attach = async (kind: Attachment["kind"]) => {
    if (!isTauri) { notify({ kind: "info", title: "添付は Mac アプリの中でだけ使えます" }); return; }
    try {
      const picked = await openDialog({ directory: kind === "folder", multiple: true, title: kind === "folder" ? "添えるフォルダ" : "添えるファイル" });
      const list = Array.isArray(picked) ? picked : picked ? [picked] : [];
      await addAttachments(list, kind);
    } catch (e) {
      notify({ kind: "error", title: "選べませんでした", detail: String(e) });
    }
  };

  // PDF：会話全部か、1つの答え（とその前の質問）
  const exportConversation = (id: string) => {
    const c = convs.find((x) => x.id === id);
    if (c?.messages.length) void exportPdf(c.title, c.messages);
  };
  const exportAnswer = (mid: string) => {
    const i = active.messages.findIndex((m) => m.id === mid);
    if (i < 0) return;
    const q = active.messages[i - 1];
    void exportPdf(active.title, q?.role === "user" ? [q, active.messages[i]] : [active.messages[i]]);
  };

  // 左のタブと会話の間をドラッグして、タブの幅を変える。ダブルクリックで標準の幅
  const startSideResize = (e: React.PointerEvent) => {
    e.preventDefault();
    const startX = e.clientX, startW = sideW;
    setResizing(true);
    const move = (ev: PointerEvent) => updateSettings({ sideWidth: startW + (ev.clientX - startX) });
    const up = () => {
      setResizing(false);
      window.removeEventListener("pointermove", move);
      window.removeEventListener("pointerup", up);
    };
    window.addEventListener("pointermove", move);
    window.addEventListener("pointerup", up);
  };

  const select = (id: string) => {
    if (busy && id !== activeId) stop();
    setActiveId(id);
    setDrawer(false);
    setAtBottom(true);
  };

  const remove = (id: string) => {
    if (busy && id === activeId) stop();
    const index = convs.findIndex((c) => c.id === id);
    const removed = convs[index];
    setConvs((cs) => {
      const rest = cs.filter((c) => c.id !== id);
      const next = rest.length ? rest : [newConv()];
      if (id === activeId) setActiveId(next[0].id);
      return next;
    });
    // 中身のある会話は、消したあとしばらく「元に戻す」で戻せる
    if (removed?.messages.length) {
      notify({
        kind: "info",
        title: `「${removed.title}」を消しました`,
        action: {
          label: "元に戻す",
          run: () => {
            setConvs((cs) => {
              if (cs.some((c) => c.id === removed.id)) return cs;
              const next = [...cs];
              next.splice(Math.min(index, next.length), 0, removed);
              return next;
            });
            setActiveId(removed.id);
          },
        },
      });
    }
  };

  const toggleSide = () => (wide ? setSideOpen((o) => !o) : setDrawer((o) => !o));

  // ⌘N 新しい会話 / ⌘\ サイドバー / ⌘, 設定 / ⌘＋ ⌘− ⌘0 画面の大きさ
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (!(e.metaKey || e.ctrlKey) || e.altKey) return;
      const k = e.key.toLowerCase();
      if (k === "n") { e.preventDefault(); newChat(); }
      else if (k === "\\") { e.preventDefault(); toggleSide(); }
      else if (k === ",") { e.preventDefault(); setSettingsOpen(true); }
      // 日本語配列の「;（＋）」キーも ⌘＋ として受ける
      else if (k === "+" || k === "=" || k === ";") { e.preventDefault(); stepScale(1); }
      else if (k === "-" || k === "_") { e.preventDefault(); stepScale(-1); }
      else if (k === "0") { e.preventDefault(); updateSettings({ scale: 1 }); }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  });

  // Finder から落としたもの：3D モデルはプレビューで開き、それ以外（フォルダなど）は次の依頼に添える
  const dropRef = useRef(addAttachments);
  dropRef.current = addAttachments;
  useEffect(() => {
    if (!isTauri) return;
    let alive = true;
    let off: (() => void) | undefined;
    try {
      getCurrentWebview()
        .onDragDropEvent((e) => {
          const p = e.payload;
          if (p.type === "enter") setDropping(p.paths.length ? (p.paths.every(isModelPath) ? "preview" : "attach") : null);
          else if (p.type === "leave") setDropping(null);
          else if (p.type === "drop") {
            setDropping(null);
            const models = p.paths.filter(isModelPath);
            if (models.length && models.length === p.paths.length) void openModelPath(models[0]);
            else if (p.paths.length) void dropRef.current(p.paths);
          }
        })
        .then((u) => { if (alive) off = u; else u(); })
        .catch(() => {});
    } catch { /* ドラッグの知らせを受けられない環境では使わない */ }
    return () => { alive = false; off?.(); };
  }, []);

  const lastUser = [...active.messages].reverse().find((m) => m.role === "user");

  const sidebar = (
    <Sidebar
      conversations={convs}
      activeId={active.id}
      onSelect={select}
      onNew={newChat}
      onDelete={remove}
      onMove={moveConv}
      onExport={exportConversation}
      onNewProject={() => void newProject()}
      onRemoveProject={dropProject}
      onClose={toggleSide}
      onOpenSettings={() => setSettingsOpen(true)}
      framed={framed && wide}
      width={wide ? sideW - 16 : Math.min(sideW - 16, 320)}
      status={agentName ? `${agentName} で作業中` : apiName ? `${apiName} で会話中` : ""}
    />
  );
  const composer = (autoFocus?: boolean) => (
    <ChatComposer
      busy={busy}
      onSend={send}
      onStop={stop}
      autoFocus={autoFocus}
      models={models}
      model={model}
      onModelChange={setModel}
      usage={usage}
      realUsage={realUsage}
      attachments={attachments}
      onAttach={(k) => void attach(k)}
      onRemoveAttachment={(path) => setAttachments((cur) => cur.filter((a) => a.path !== path))}
      agent={current.agent}
    />
  );

  return (
    <MotionConfig reducedMotion="user" transition={spring}>
      <div className={cn("h-full", framed && "wallpaper grid place-items-center p-8")}>
      <motion.div
        initial={framed ? { opacity: 0, scale: 0.97, y: 12 } : false}
        animate={{ opacity: 1, scale: 1, y: 0 }}
        transition={soft}
        className={cn("vibrant relative flex h-full w-full overflow-hidden", framed && "mac-window max-h-[880px] max-w-[1320px]")}
      >
        {/* 広い画面：浮いたガラスのサイドバー。幅がなめらかに開閉する */}
        {wide && (
          <motion.aside initial={false} animate={{ width: showSide ? sideW : 0 }} transition={resizing ? { duration: 0 } : soft} className="relative h-full shrink-0 overflow-hidden">
            <motion.div animate={{ opacity: showSide ? 1 : 0, x: showSide ? 0 : -24, scale: showSide ? 1 : 0.96 }} transition={soft} className="h-full pt-[var(--side-top)] pb-2 pl-2" data-layout="side" data-label={`左のタブ ${sideW}px`}>
              {sidebar}
            </motion.div>
            {/* タブと会話の間。ドラッグで幅を変える */}
            {showSide && (
              <div
                role="separator"
                aria-orientation="vertical"
                aria-label="左のタブの幅を変える"
                aria-valuenow={sideW}
                aria-valuemin={SIDE_WIDTH.min}
                aria-valuemax={SIDE_WIDTH.max}
                tabIndex={0}
                onPointerDown={startSideResize}
                onDoubleClick={() => updateSettings({ sideWidth: SIDE_WIDTH.base })}
                onKeyDown={(e) => {
                  if (e.key === "ArrowLeft") { e.preventDefault(); updateSettings({ sideWidth: sideW - 8 }); }
                  else if (e.key === "ArrowRight") { e.preventDefault(); updateSettings({ sideWidth: sideW + 8 }); }
                }}
                title="ドラッグで幅を変える（ダブルクリックで元の幅）"
                className="side-handle no-drag absolute inset-y-0 right-0 z-10 w-2 cursor-col-resize outline-none"
                data-active={resizing || undefined}
              />
            )}
          </motion.aside>
        )}
        {/* 狭い画面：横から出てくる引き出し */}
        <AnimatePresence>
          {!wide && drawer && (
            <>
              <motion.div key="shade" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} className="fixed inset-0 z-40 bg-black/15 backdrop-blur-[6px]" onClick={() => setDrawer(false)} aria-hidden />
              <motion.aside key="drawer" initial={{ x: -290 }} animate={{ x: 0 }} exit={{ x: -290 }} transition={soft} className="fixed inset-y-0 left-0 z-50 pt-[var(--side-top)] pb-2 pl-2">
                {sidebar}
              </motion.aside>
            </>
          )}
        </AnimatePresence>

        <main className="relative flex h-full flex-1 flex-col bg-bg">
          <div className="edge-top pointer-events-none absolute inset-x-0 top-0 z-20 h-16" aria-hidden />
          {/*
            この列の中央（ウィンドウの上から 28px）が、Mac の信号機ボタンの中心と同じ高さ。
            サイドバーを閉じたときは、信号機ボタン（右端 x=82）の右にボタンを置く。
            高さと左の余白は index.css の --head-h / --head-pad で、画面の大きさを変えても位置がずれないようにしている。
            モデル選択は入力欄の「＋」の横にある（ChatComposer）。
          */}
          <header data-tauri-drag-region className={cn("drag absolute inset-x-0 top-0 z-30 flex h-[var(--head-h)] items-center gap-2 px-3", isTauri && !showSide && "pl-[var(--head-pad)]")}>
            <AnimatePresence initial={false}>
              {!showSide && (
                <motion.div key="btns" initial={{ opacity: 0, scale: 0.8 }} animate={{ opacity: 1, scale: 1 }} exit={{ opacity: 0, scale: 0.8 }} transition={soft} className="no-drag flex items-center gap-3">
                  {framed && <TrafficLights />}
                  <span className="glass sheen flex rounded-full p-0.5">
                    <Tooltip label="サイドバーを開く" keys={[MOD, "\\"]}>
                      <motion.button whileTap={{ scale: 0.88 }} type="button" onClick={toggleSide} className="grid size-8 place-items-center rounded-full text-ink/80 hover:bg-hover" aria-label="サイドバーを開く">
                        <PanelLeft className="size-[17px]" />
                      </motion.button>
                    </Tooltip>
                    <Tooltip label="新しい会話" keys={[MOD, "N"]}>
                      <motion.button whileTap={{ scale: 0.88 }} type="button" onClick={() => newChat()} className="grid size-8 place-items-center rounded-full text-ink/80 hover:bg-hover" aria-label="新しい会話">
                        <SquarePen className="size-[17px]" />
                      </motion.button>
                    </Tooltip>
                  </span>
                </motion.div>
              )}
            </AnimatePresence>
            <div className="ml-auto" />
            <Tooltip label="設定" keys={[MOD, ","]}>
              <motion.button
                whileHover={{ rotate: 45 }}
                whileTap={{ scale: 0.88 }}
                transition={spring}
                type="button"
                onClick={() => setSettingsOpen(true)}
                aria-label="設定"
                aria-haspopup="dialog"
                aria-expanded={settingsOpen}
                className="glass sheen no-drag grid size-9 place-items-center rounded-full text-ink/80 hover:text-ink"
              >
                <Settings className="size-[18px]" />
              </motion.button>
            </Tooltip>
          </header>

          <LayoutGroup>
            {empty ? (
              <div className="relative flex flex-1 flex-col items-center justify-center overflow-hidden px-4 pb-[8vh]">
                {/* 入力欄のガラスが透けて見えるよう、後ろにやわらかい光を置く */}
                <motion.div
                  aria-hidden
                  className="pointer-events-none absolute top-1/2 left-1/2 h-[420px] w-[min(760px,120vw)] -translate-x-1/2 -translate-y-[40%] rounded-full opacity-60 blur-3xl"
                  style={{ background: "radial-gradient(closest-side at 30% 50%, color-mix(in srgb, var(--accent) 45%, transparent), transparent), radial-gradient(closest-side at 70% 45%, var(--glow2, rgba(191,90,242,.35)), transparent), radial-gradient(closest-side at 55% 70%, var(--glow3, rgba(255,55,95,.22)), transparent)" }}
                  animate={{ rotate: [0, 8, -6, 0], scale: [1, 1.06, 0.97, 1] }}
                  transition={{ duration: 14, repeat: Infinity, ease: "easeInOut" }}
                />
                {/* つなげる予定の AI のイラスト。高さが足りない画面では出さない */}
                <motion.div
                  initial={{ opacity: 0, scale: 0.94, y: 8 }}
                  animate={{ opacity: 1, scale: 1, y: 0 }}
                  transition={{ ...soft, delay: 0.05 }}
                  className="relative -mt-4 -mb-3 w-[min(380px,80vw)] [@media(max-height:700px)]:hidden"
                >
                  <AgentOrbit />
                </motion.div>
                <h1 key={active.id} className="relative mb-7 text-center font-[family-name:var(--font-display)] text-[28px] leading-tight font-semibold tracking-tight sm:text-[32px]" aria-label={GREETING}>
                  {[...GREETING].map((ch, i) => (
                    <motion.span
                      key={i}
                      aria-hidden
                      initial={{ opacity: 0, y: 10, filter: "blur(8px)" }}
                      animate={{ opacity: 1, y: 0, filter: "blur(0px)" }}
                      transition={{ duration: 0.55, ease, delay: 0.1 + i * 0.035 }}
                      className="inline-block"
                    >
                      {ch}
                    </motion.span>
                  ))}
                </h1>
                <motion.div layoutId="composer" transition={soft} className="relative w-full max-w-[calc(var(--chat-w)-40px)]">
                  {composer(wide)}
                </motion.div>
                <div className="relative mt-4 flex max-w-[calc(var(--chat-w)-40px)] flex-wrap justify-center gap-2">
                  {(current.agent ? AGENT_SUGGESTIONS : CHAT_SUGGESTIONS).map(({ text, Icon }, i) => (
                    <motion.button
                      key={text}
                      type="button"
                      onClick={() => send(text)}
                      initial={{ opacity: 0, y: 10, scale: 0.96 }}
                      animate={{ opacity: 1, y: 0, scale: 1 }}
                      transition={{ ...soft, delay: 0.5 + i * 0.07 }}
                      whileHover={{ y: -2 }}
                      whileTap={{ scale: 0.96 }}
                      className="glass sheen flex min-h-10 items-center gap-2 rounded-full px-4 text-[14px] text-ink/80 hover:text-ink"
                    >
                      <Icon className="size-4 text-accent" />
                      {text}
                    </motion.button>
                  ))}
                </div>
              </div>
            ) : (
              <>
                <div ref={scroller} onScroll={onScroll} className="scroll-soft flex-1 overflow-y-auto">
                  <motion.div key={active.id} initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} transition={soft} className="mx-auto max-w-[var(--chat-w)] space-y-8 px-5 pt-20 pb-44" data-layout="chat" data-label={`会話の欄 ${settings.chatWidth}px`}>
                    {shown.map((m, idx) =>
                      m.role === "user" ? (
                        <motion.div
                          key={m.id}
                          layout="position"
                          initial={{ opacity: 0, y: 18, scale: 0.94 }}
                          animate={{ opacity: 1, y: 0, scale: 1 }}
                          transition={spring}
                          style={{ transformOrigin: "100% 100%" }}
                          className="flex flex-col items-end gap-1.5"
                        >
                          {!!m.attachments?.length && (
                            <ul className="flex max-w-[80%] flex-wrap justify-end gap-1.5" aria-label="添えたもの">
                              {m.attachments.map((a) => (
                                <li key={a.path} title={a.path} className="glass flex max-w-[240px] items-center gap-1.5 rounded-[10px] px-2 py-1 text-[12.5px]">
                                  {a.kind === "folder" ? <Folder className="size-3.5 shrink-0 text-accent" /> : <FileIcon className="size-3.5 shrink-0 text-accent" />}
                                  <span className="truncate font-medium">{a.name}</span>
                                </li>
                              ))}
                            </ul>
                          )}
                          <div className="max-w-[80%] rounded-[22px] rounded-br-[8px] bg-gradient-to-b from-[color-mix(in_srgb,var(--accent)_82%,white)] to-accent px-4.5 py-2.5 text-[15.5px] whitespace-pre-line text-white shadow-[inset_0_1px_0_rgba(255,255,255,.3),0_6px_18px_-8px_var(--accent)]">{m.text}</div>
                        </motion.div>
                      ) : (
                        <article key={m.id} className="space-y-3.5">
                          {m.parts.length === 0 && busy && idx === shown.length - 1 && (
                            <Fade className="flex min-h-7 items-center gap-2.5">
                              <span className="stream-dot !ml-0 block" aria-label="考え中" />
                              {m.status && <span className="shimmer text-[14px] font-medium">{m.status}</span>}
                            </Fade>
                          )}
                          {groupParts(m.parts).map((it) =>
                            it.type === "group" ? (
                              <Fade key={it.id}><ToolGroup calls={it.calls} /></Fade>
                            ) : (
                              <Fade key={it.part.id}>
                                {it.part.kind === "thinking" && <ThinkingLoader label={it.part.label} done={it.part.done} ms={it.part.ms} text={it.part.text} />}
                                {it.part.kind === "plan" && <AgentPlan steps={it.part.steps} />}
                                {it.part.kind === "tool" && <ToolCallCard call={it.part.call} />}
                                {it.part.kind === "approval" && <ApprovalCard approval={it.part.approval} onAnswer={(a) => approvals.current.get(it.part.id)?.(a)} />}
                                {it.part.kind === "text" && <ResponseStream text={it.part.text} streaming={it.part.streaming} />}
                              </Fade>
                            ),
                          )}
                          {m.stopped && <Fade><p className="text-[13.5px] text-mute">途中で止めました。</p></Fade>}
                          {!sample && <ModelFiles message={m} ready={!(busy && idx === shown.length - 1)} autoOpen={m.id === justFinished} />}
                          {!sample && !(busy && idx === shown.length - 1) && m.parts.some((p) => p.kind === "text") && (
                            <MessageActions
                              text={m.parts.filter((p) => p.kind === "text").map((p) => (p as { text: string }).text).join("\n\n")}
                              onRetry={() => lastUser && !busy && send(lastUser.text)}
                              onPdf={() => exportAnswer(m.id)}
                            />
                          )}
                        </article>
                      ),
                    )}
                  </motion.div>
                </div>
                <div data-composer-dock className="pointer-events-none absolute inset-x-0 bottom-0 z-20 px-4 pt-6 pb-[max(0.75rem,env(safe-area-inset-bottom))]">
                  <div className="pointer-events-auto relative mx-auto max-w-[calc(var(--chat-w)-40px)]">
                    <AnimatePresence>
                      {!atBottom && (
                        <motion.button
                          key="down"
                          type="button"
                          onClick={toBottom}
                          initial={{ opacity: 0, y: 10, scale: 0.8 }}
                          animate={{ opacity: 1, y: 0, scale: 1 }}
                          exit={{ opacity: 0, y: 10, scale: 0.8 }}
                          whileTap={{ scale: 0.9 }}
                          className="glass-strong sheen absolute -top-14 left-1/2 grid size-9 -translate-x-1/2 place-items-center rounded-full"
                          aria-label="いちばん下へ"
                        >
                          <ArrowDown className="size-4" />
                        </motion.button>
                      )}
                    </AnimatePresence>
                    <motion.div layoutId="composer" transition={soft}>
                      {composer()}
                    </motion.div>
                    <p className="mt-1.5 truncate text-center text-[11.5px] text-mute" title={project?.path ?? (settings.cwd || undefined)}>
                      {agentName
                        ? `${agentName} が${project ? "プロジェクト" : ""}「${workFolder}」フォルダで作業します。${AGENT_MODES.find((x) => x.id === settings.agentMode)?.note ?? ""}`
                        : `${apiName ?? "AI"} と会話します（ファイルは開きません。添えたフォルダは中身を読んで渡します）。使った分は ${apiName ?? "AI"} の残高から引かれます。`}
                    </p>
                  </div>
                </div>
              </>
            )}
          </LayoutGroup>
        </main>

        <PreviewPanel />
        {/* ファイルをドラッグしてきたときの案内 */}
        <AnimatePresence>
          {dropping && (
            <motion.div key="drop" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} className="pointer-events-none absolute inset-0 z-[60] grid place-items-center bg-black/10 p-6 backdrop-blur-[4px]">
              <motion.div initial={{ scale: 0.94, y: 8 }} animate={{ scale: 1, y: 0 }} transition={spring} className="glass-strong sheen flex flex-col items-center gap-2 rounded-[22px] border-2 border-dashed border-accent/50 px-10 py-8">
                {dropping === "preview" ? <Box className="size-8 text-accent" /> : <Folder className="size-8 text-accent" />}
                <p className="text-[15px] font-semibold">{dropping === "preview" ? "ここで離すと 3D プレビューで開きます" : "ここで離すと、次の依頼に添えます"}</p>
                <p className="text-[12.5px] text-mute">{dropping === "preview" ? "glb・gltf・stl・obj・ply・3mf" : "フォルダもファイルも添えられます"}</p>
              </motion.div>
            </motion.div>
          )}
        </AnimatePresence>
        <LayoutEditor open={layoutOpen} onClose={() => setLayoutOpen(false)} />
        <Toaster />
        <SettingsDialog open={settingsOpen} onClose={() => setSettingsOpen(false)} onCustomizeLayout={() => { setSettingsOpen(false); setLayoutOpen(true); }} />
        <PrintView />
      </motion.div>
      </div>
    </MotionConfig>
  );
}
