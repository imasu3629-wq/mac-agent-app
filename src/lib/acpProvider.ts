// この Mac の Claude Code と Codex を、ACP でつないで動かす。
// エージェントから届く知らせ（session/update）を、画面の部品（考え中・ツール・変更点・許可カード・答え）に置き換える。
import { invoke } from "@tauri-apps/api/core";
import { homeDir } from "@tauri-apps/api/path";
import { AcpConnection, AcpError } from "./acp";
import { getSettings, updateSettings } from "./settings";
import { hasBackend, isTauri } from "./env";
import { MODE_VALUES, choicesOf, rememberOptions, type ConfigOption } from "./agentConfig";
import type { AgentContext, AgentKind, ApprovalAnswer, ApprovalPreview, Approval, Attachment, Message, StepStatus, ToolCall, ToolContent, ToolKind, ToolStatus } from "./types";

export const AGENT_NAMES: Record<AgentKind, string> = { claude: "Claude Code", codex: "Codex", gemini: "Gemini CLI", copilot: "GitHub Copilot CLI", kiro: "Kiro CLI", devin: "Devin", agy: "Antigravity" };
const LOGIN_HELP: Record<AgentKind, string> = {
  claude: "ターミナルで claude を開いて /login でログインしてから、もう一度送ってください。",
  codex: "ターミナルで codex login を実行してログインしてから、もう一度送ってください。",
  gemini: "ターミナルで gemini を開いてログインしてから、もう一度送ってください。",
  copilot: "ターミナルで copilot を開いて /login でログインしてから、もう一度送ってください。",
  kiro: "ターミナルで kiro-cli login を実行してログインしてから、もう一度送ってください。",
  devin: "Devin の個人用アクセストークン（cog_…）を作り直して、設定の「接続済みプロバイダ」でつなぎ直してください。",
  agy: "設定の「接続済みプロバイダ」の Antigravity で「アカウントを追加」からサインインするか、ターミナルで agy login を実行してから、もう一度送ってください。",
};

type Json = Record<string, any>;
type Session = { id: string; kind: AgentKind; cwd: string; mode?: string; modes: string[]; conn: AcpConnection; /** AI が出している設定の選択肢と、いまの値 */ config: ConfigOption[] };
type Handlers = { update: (u: Json) => void; permission: (p: Json) => Promise<unknown> };

const connections = new Map<AgentKind, Promise<AcpConnection>>();
/** 会話ごとのセッション（キーは「エージェント:会話の id」） */
const sessions = new Map<string, Session>();
/** いま返事を待っているセッションの受け取り口 */
const handlers = new Map<string, Handlers>();

let home = "";
void (isTauri ? homeDir().then((h) => { home = h.replace(/\/$/, ""); }).catch(() => {}) : Promise.resolve());

async function connect(kind: AgentKind): Promise<AcpConnection> {
  const existing = connections.get(kind);
  if (existing) {
    const c = await existing.catch(() => null);
    if (c && !c.closed) return c;
  }
  const starting = (async () => {
    const c = await AcpConnection.start(kind);
    c.onNotification = (method, params) => {
      // 残りの量が変わった知らせ（Claude Code は返事のたびに送ってくる）
      if (method === "quota/status_update") {
        if (Array.isArray(params?.pools)) quotaListeners.forEach((fn) => fn(kind, params.pools));
        return;
      }
      if (method !== "session/update") return;
      const u = params?.update ?? {};
      // モデルやモードが変わった知らせ（AI の側で変わることもある）
      if (u.sessionUpdate === "config_option_update" && Array.isArray(u.configOptions)) {
        for (const s of sessions.values()) if (s.id === params.sessionId) s.config = u.configOptions;
        rememberOptions(kind, u.configOptions);
      }
      handlers.get(params?.sessionId)?.update(u);
    };
    c.onRequest = async (method, params) => {
      if (method === "session/request_permission") {
        const h = handlers.get(params?.sessionId);
        return h ? h.permission(params) : { outcome: { outcome: "cancelled" } };
      }
      // ファイルや端末をこちらで代わりに扱う機能は持っていない（初めに伝えてある）
      throw new AcpError("Method not found", -32601);
    };
    c.onClose = () => {
      connections.delete(kind);
      for (const [k, s] of sessions) if (s.conn === c) sessions.delete(k);
    };
    await c.request("initialize", {
      protocolVersion: 1,
      clientCapabilities: { fs: { readTextFile: false, writeTextFile: false }, terminal: false },
      clientInfo: { name: "mac-agent-app", title: "Agent", version: "0.1.0" },
    });
    return c;
  })();
  connections.set(kind, starting);
  try {
    return await starting;
  } catch (e) {
    connections.delete(kind);
    throw e;
  }
}

/** 作業フォルダ。プロジェクトの会話ならそのフォルダ。まだ決めていなければ ~/Documents/Agent を作って使う */
async function workdir(project?: string): Promise<string> {
  let cwd = project || getSettings().cwd;
  if (!cwd) {
    cwd = await invoke<string>("agent_default_cwd");
    updateSettings({ cwd });
  }
  try {
    return await invoke<string>("agent_check_cwd", { path: cwd });
  } catch {
    throw new Error(`作業フォルダ「${cwd}」が見つかりません。設定の「作業フォルダ」で選び直してください。`);
  }
}

function friendly(kind: AgentKind, e: unknown): Error {
  if (e instanceof DOMException && e.name === "AbortError") return e as unknown as Error;
  const msg = e instanceof Error ? e.message : String(e);
  if ((e instanceof AcpError && e.code === -32000) || /authenticat|not logged in|login required/i.test(msg)) {
    return new Error(`${AGENT_NAMES[kind]} にログインしていません。${LOGIN_HELP[kind]}`);
  }
  if (/が見つかりません|作業フォルダ|Devin/.test(msg)) return new Error(msg);
  return new Error(`${AGENT_NAMES[kind]} でエラーが起きました: ${msg}`);
}

/** 待っている間に「止める」を押されたら、すぐにやめる */
function abortable<T>(p: Promise<T>, signal: AbortSignal): Promise<T> {
  if (signal.aborted) return Promise.reject(new DOMException("aborted", "AbortError"));
  return new Promise<T>((resolve, reject) => {
    const onAbort = () => reject(new DOMException("aborted", "AbortError"));
    signal.addEventListener("abort", onAbort, { once: true });
    p.then((v) => { signal.removeEventListener("abort", onAbort); resolve(v); }, (e) => { signal.removeEventListener("abort", onAbort); reject(e); });
  });
}

/** 添えたフォルダやファイルを、依頼の文の終わりに書き足す（AI が場所を確かに読めるように） */
export function attachmentNote(list?: Attachment[]): string {
  if (!list?.length) return "";
  return `\n\n添付:\n${list.map((a) => `- ${a.path}（${a.kind === "folder" ? "フォルダ" : "ファイル"}）`).join("\n")}`;
}

const fileUri = (path: string) => "file://" + path.split("/").map(encodeURIComponent).join("/");

/** 新しいセッションを始めるとき、これまでの会話を最初の依頼に添える（AI 側はこのアプリの過去の会話を知らないため） */
function withHistory(history: Message[], prompt: string): string {
  const lines: string[] = [];
  for (const m of history.slice(-12)) {
    if (m.role === "user") lines.push(`ユーザー: ${m.text}${attachmentNote(m.attachments)}`);
    else {
      const t = m.parts.filter((p) => p.kind === "text").map((p) => (p as { text: string }).text).join("\n").trim();
      if (t) lines.push(`アシスタント: ${t}`);
    }
  }
  if (!lines.length) return prompt;
  let body = lines.join("\n\n");
  if (body.length > 6000) body = "…" + body.slice(-6000);
  return `これまでの会話を下に貼ります。この続きとして、最後の依頼に答えてください。\n\n<これまでの会話>\n${body}\n</これまでの会話>\n\n最後の依頼:\n${prompt}`;
}

const STATUS: Record<string, ToolStatus> = { pending: "running", in_progress: "running", completed: "done", failed: "error" };
const KINDS = new Set<ToolKind>(["read", "edit", "delete", "move", "search", "execute", "think", "fetch", "other"]);
const RISK: Record<ToolKind, Approval["risk"]> = { delete: "high", execute: "high", move: "high", edit: "medium", fetch: "medium", read: "low", search: "low", think: "low", other: "medium" };
const ASK_TITLE: Partial<Record<ToolKind, string>> = {
  edit: "ファイルを書き換えます", delete: "ファイルを消します", move: "ファイルを移動します", execute: "コマンドを実行します",
  fetch: "インターネットにアクセスします", read: "ファイルを読みます", search: "検索します",
};

const textOf = (c: Json | undefined) => (c && c.type === "text" && typeof c.text === "string" ? c.text : "");
const escapeRe = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, (m) => "\\" + m);
/** 文の中の「dir/」を to に置き換える。ただし、パスの途中に出てくるところは置き換えない */
const replaceDir = (text: string, dir: string, to: string) =>
  text.replace(new RegExp("(^|[\\s'\"`(\\[=:])" + escapeRe(dir) + "/", "g"), (_m, before: string) => before + to);
/** ```console ... ``` のような囲みを外す */
const unfence = (t: string) => t.replace(/^\s*```[\w-]*\n?/, "").replace(/\n?```\s*$/, "");
const clip = (t: string, n: number) => (t.length > n ? t.slice(0, n) + "…" : t);

/** 1回の返事の間の状態。届いた知らせを画面の部品へ置き換える */
class Turn {
  private tools = new Map<string, { call: ToolCall; raw: Json; output: string; exit?: number; desc?: string }>();
  private textOpen = false;
  private thinking = false;
  private thinkStart = 0;
  private started = false;

  constructor(private kind: AgentKind, private cwd: string, private ctx: AgentContext) {}

  /** 長い絶対パスを、作業フォルダからの道のり（か ~/…）に縮める */
  private short = (p: string) => {
    if (!p) return p;
    if (p === this.cwd) return ".";
    if (p.startsWith(this.cwd + "/")) return p.slice(this.cwd.length + 1);
    if (home && p.startsWith(home + "/")) return "~" + p.slice(home.length);
    return p;
  };
  /** 文の中のパスも縮める。パスの途中（/private/tmp/… の中の /tmp/… など）では置き換えない */
  private shortText = (t: string) => {
    let out = replaceDir(t, this.cwd, "");
    if (home) out = replaceDir(out, home, "~/");
    return out;
  };

  private begin() {
    if (this.started) return;
    this.started = true;
    this.ctx.emit({ type: "status", label: null });
  }
  private endThinking() {
    if (!this.thinking) return;
    this.thinking = false;
    this.ctx.emit({ type: "thinking-done", ms: Math.round(performance.now() - this.thinkStart) });
  }
  private endText() {
    if (!this.textOpen) return;
    this.textOpen = false;
    this.ctx.emit({ type: "text-end" });
  }
  finish() {
    this.endThinking();
    this.endText();
  }

  update(u: Json) {
    switch (u.sessionUpdate) {
      case "agent_message_chunk": {
        const t = textOf(u.content);
        if (!t) return;
        this.begin();
        this.endThinking();
        this.textOpen = true;
        this.ctx.emit({ type: "text", delta: t });
        return;
      }
      case "agent_thought_chunk": {
        const t = textOf(u.content);
        if (!t) return;
        this.begin();
        this.endText();
        if (!this.thinking) {
          this.thinking = true;
          this.thinkStart = performance.now();
          this.ctx.emit({ type: "thinking", label: "考えています" });
        }
        this.ctx.emit({ type: "thinking-text", delta: t });
        return;
      }
      case "tool_call":
      case "tool_call_update": {
        this.begin();
        this.endThinking();
        this.endText();
        const call = this.mergeTool(u);
        if (call) this.ctx.emit({ type: "tool", call });
        return;
      }
      case "plan": {
        this.begin();
        this.endThinking();
        this.endText();
        const entries: Json[] = Array.isArray(u.entries) ? u.entries : [];
        const status = (s: string): StepStatus => (s === "completed" ? "done" : s === "in_progress" ? "running" : "pending");
        this.ctx.emit({ type: "plan", steps: entries.map((e, i) => ({ id: `plan-${i}`, title: String(e.content ?? ""), status: status(e.status) })) });
        return;
      }
      case "usage_update":
        if (typeof u.used === "number" && typeof u.size === "number" && u.size > 0) this.ctx.emit({ type: "usage", used: u.used, size: u.size });
        return;
      case "notice":
        if (u.title) this.ctx.emit({ type: "notice", kind: u.severity === "error" ? "error" : "info", title: String(u.title), detail: u.description ?? undefined });
        return;
      default:
        return; // 使えるコマンドの一覧・題名・モードの変更などは、いまは使わない
    }
  }

  /** tool_call と tool_call_update を重ねて、画面のツールの形にする */
  private mergeTool(u: Json): ToolCall | null {
    const id = String(u.toolCallId ?? "");
    if (!id) return null;
    const prev = this.tools.get(id);
    const raw: Json = u.rawInput && typeof u.rawInput === "object" && Object.keys(u.rawInput).length ? u.rawInput : prev?.raw ?? {};
    const kind: ToolKind = KINDS.has(u.kind) ? u.kind : prev?.call.kind ?? "other";
    const meta: Json = u._meta ?? {};
    let output = prev?.output ?? "";
    let exit = prev?.exit;
    let desc = prev?.desc;
    // Codex はコマンドの結果を少しずつ _meta で送ってくる
    if (typeof meta.terminal_output_delta?.data === "string") output += meta.terminal_output_delta.data;
    if (typeof meta.terminal_exit?.exit_code === "number") exit = meta.terminal_exit.exit_code;
    // Claude Code は、終わったときに中身へまとめて入れてくる
    const claudeOut = meta.claudeCode?.toolResponse;
    if (claudeOut && typeof claudeOut.stdout === "string") output = [claudeOut.stdout, claudeOut.stderr].filter(Boolean).join("\n");

    let content = prev?.call.content;
    if (Array.isArray(u.content)) {
      const items: ToolContent[] = [];
      for (const c of u.content as Json[]) {
        if (c.type === "diff" && typeof c.path === "string") items.push({ type: "diff", path: this.short(c.path), oldText: c.oldText ?? null, newText: String(c.newText ?? "") });
        else if (c.type === "content") {
          const t = textOf(c.content);
          if (!t) continue;
          if (kind === "execute") {
            // 実行前に届くのはコマンドの説明。結果は ``` で囲まれて届く
            if (/^\s*```/.test(t)) output = output || unfence(t);
            else desc = t;
          } else items.push({ type: "text", text: clip(this.shortText(unfence(t)), 1200) });
        }
      }
      if (kind !== "execute") content = items.length ? items : content;
      else if (items.some((x) => x.type === "diff")) content = items;
    }
    const command = typeof raw.command === "string" ? raw.command : Array.isArray(raw.command) ? raw.command.join(" ") : "";
    if (kind === "execute" && command) content = [{ type: "terminal", command, output, exitCode: exit }];

    const status: ToolStatus = STATUS[u.status] ?? prev?.call.status ?? "running";
    const title = typeof u.title === "string" && u.title ? this.shortText(u.title) : prev?.call.label ?? (u.name || "ツール");
    const locations = Array.isArray(u.locations) ? (u.locations as Json[]).filter((l) => typeof l.path === "string").map((l) => ({ path: this.short(l.path), line: l.line ?? undefined })) : prev?.call.locations;
    const args: Record<string, string> = {};
    for (const [k, v] of Object.entries(raw)) args[k] = clip(typeof v === "string" ? this.shortText(v) : JSON.stringify(v), 300);
    const failure = status === "error" && typeof u.rawOutput === "string" ? clip(u.rawOutput, 600) : undefined;
    const call: ToolCall = {
      id,
      name: String(u.name ?? meta.claudeCode?.toolName ?? prev?.call.name ?? kind),
      label: title,
      kind,
      args,
      status,
      locations,
      content,
      result: desc ?? failure ?? prev?.call.result,
      ms: status === "running" ? undefined : prev?.call.ms ?? undefined,
    };
    this.tools.set(id, { call, raw, output, exit, desc });
    return call;
  }

  /** 許可を求められたら、許可カードを出して答えを返す */
  async permission(p: Json): Promise<unknown> {
    this.begin();
    this.endThinking();
    this.endText();
    const tc: Json = p.toolCall ?? {};
    const call = this.mergeTool({ ...tc, sessionUpdate: "tool_call_update" });
    if (call) this.ctx.emit({ type: "tool", call });
    const kind = call?.kind ?? "other";
    const raw = (tc.toolCallId && this.tools.get(String(tc.toolCallId))?.raw) || tc.rawInput || {};
    const diff = (Array.isArray(tc.content) ? (tc.content as Json[]) : []).find((c) => c.type === "diff");
    const command = typeof raw.command === "string" ? raw.command : Array.isArray(raw.command) ? raw.command.join(" ") : "";
    const rest = Object.entries(raw).filter(([k]) => k !== "content");
    const preview: ApprovalPreview | undefined = diff
      ? { type: "diff", path: this.short(String(diff.path)), oldText: diff.oldText ?? null, newText: String(diff.newText ?? "") }
      : command
        ? { type: "command", command }
        : rest.length
          ? { type: "text", text: rest.map(([k, v]) => `${k}: ${typeof v === "string" ? this.shortText(v) : JSON.stringify(v)}`).join("\n") }
          : undefined;
    const options: Json[] = Array.isArray(p.options) ? p.options : [];
    // 先に書いた種類を優先する（AI が並べた順ではなく）
    const pick = (...kinds: string[]) => kinds.map((k) => options.find((o) => o.kind === k)).find(Boolean);
    // 「すべて許可」なのに確認してくる AI（Antigravity は確認しないモードがない）には、このアプリが代わりに許可する
    if (this.kind === "agy" && getSettings().agentMode === "full") {
      const yes = pick("allow_once", "allow_always");
      if (yes) return { outcome: { outcome: "selected", optionId: yes.optionId } };
    }
    let answer: ApprovalAnswer;
    try {
      answer = await this.ctx.requestApproval({
        title: ASK_TITLE[kind] ?? call?.label ?? "操作の許可",
        detail: `${AGENT_NAMES[this.kind]} が許可を求めています：${call?.label ?? ""}`,
        risk: RISK[kind],
        preview,
        allowAlways: !!pick("allow_always"),
      });
    } catch {
      return { outcome: { outcome: "cancelled" } };
    }
    const opt = answer === "always" ? pick("allow_always", "allow_once") : answer ? pick("allow_once", "allow_always") : pick("reject_once", "reject_always");
    return opt ? { outcome: { outcome: "selected", optionId: opt.optionId } } : { outcome: { outcome: "cancelled" } };
  }
}

/**
 * 設定で選んだモード・モデル・考える深さを、セッションに合わせる。
 * モードを先に変える（Claude Code はモードによってモデルが変わることがあるため、モデルはあとで決める）
 */
async function applyConfig(session: Session, signal: AbortSignal) {
  const s = getSettings();
  // 任せる範囲の値がわかっている AI（Claude Code・Codex）だけモードを合わせる。ほかは AI の標準のまま（操作の前に許可を求めてくる）
  const want = MODE_VALUES[session.kind]?.[s.agentMode];
  const wishes: [(o: ConfigOption) => boolean, string | undefined][] = [
    [(o) => o.category === "mode", want?.mode],
    [(o) => o.id === "collaboration_mode", want?.collaboration],
    [(o) => o.category === "model", s.agentModels[session.kind]],
    [(o) => o.category === "thought_level", s.agentEffort[session.kind]],
  ];
  for (const [match, value] of wishes) {
    if (!value) continue;
    const opt = session.config.find((o) => o.type === "select" && match(o));
    if (!opt || opt.currentValue === value || !choicesOf(opt).some((c) => c.value === value)) continue;
    const res = await abortable(session.conn.request("session/set_config_option", { sessionId: session.id, configId: opt.id, value }), signal);
    if (Array.isArray(res?.configOptions)) {
      session.config = res.configOptions;
      rememberOptions(session.kind, res.configOptions);
    } else opt.currentValue = value;
  }
  // 設定の選択肢でモードを出していない AI は、前からあるモードの仕組みで変える
  if (want && !session.config.some((o) => o.category === "mode") && session.mode !== want.mode && session.modes.includes(want.mode)) {
    await abortable(session.conn.request("session/set_mode", { sessionId: session.id, modeId: want.mode }), signal);
    session.mode = want.mode;
  }
}

/**
 * そのエージェントの接続とセッションを捨てる。次に送ったときに起動し直す
 * （Antigravity のアカウントを切り替えたとき：動いている agy は前のアカウントのまま）
 */
export async function resetAgent(kind: AgentKind) {
  const c = await connections.get(kind)?.catch(() => null);
  connections.delete(kind);
  for (const [k, s] of sessions) if (s.kind === kind) sessions.delete(k);
  await c?.close().catch(() => {});
}

/** 残りの量（ACP の quota/status の pools）。Claude Code と Codex が教えてくれる */
export type QuotaPool = { poolId: string; label?: string; url?: string; state?: string; meters: Json[] };
const quotaListeners = new Set<(kind: AgentKind, pools: QuotaPool[]) => void>();
/** 残りの量が変わった知らせを受け取る */
export function onQuotaUpdate(fn: (kind: AgentKind, pools: QuotaPool[]) => void) {
  quotaListeners.add(fn);
  return () => { quotaListeners.delete(fn); };
}

/**
 * 残りの量を聞く。教えてくれない AI は null。
 * Claude Code は会話（セッション）を始めるまで量を読まないので、空なら会話を始めてから聞き直す。
 * 始めた会話には何も送らないので、料金や利用枠は使わない
 */
export async function loadQuota(kind: AgentKind): Promise<QuotaPool[] | null> {
  if (!hasBackend) throw new Error(`${AGENT_NAMES[kind]} は Mac アプリの中でだけ使えます。`);
  try {
    const conn = await connect(kind);
    const ask = async () => {
      const res = await conn.request("quota/status", {});
      return (Array.isArray(res?.pools) ? res.pools : []) as QuotaPool[];
    };
    let pools = await ask();
    if (!pools.length) {
      // 会話を始めると、少しあとで quota/status_update が届く
      let stop = () => {};
      const pushed = new Promise<QuotaPool[]>((resolve) => {
        const off = onQuotaUpdate((k, p) => { if (k === kind && p.length) resolve(p); });
        const t = setTimeout(() => resolve([]), 8000);
        stop = () => { off(); clearTimeout(t); resolve([]); };
      });
      try {
        await conn.request("session/new", { cwd: await workdir(), mcpServers: [] });
        pools = await ask();
        if (!pools.length) pools = await pushed;
      } finally {
        stop();
      }
    }
    return pools;
  } catch (e) {
    if (e instanceof AcpError && e.code === -32601) return null;
    throw friendly(kind, e);
  }
}

/** メニューに出すため、AI の設定の選択肢（モデル・考える深さなど）を聞く。セッションは作らない */
export async function loadAgentOptions(kind: AgentKind): Promise<ConfigOption[]> {
  if (!hasBackend) throw new Error(`${AGENT_NAMES[kind]} は Mac アプリの中でだけ使えます。`);
  try {
    const conn = await connect(kind);
    const cwd = await workdir();
    // session/options がない AI（Gemini CLI など）は、会話を始めたときの返事から選択肢を読む
    const res = await conn.request("session/options", { cwd, mcpServers: [] }).catch((e) => {
      if (e instanceof AcpError && e.code === -32601) return conn.request("session/new", { cwd, mcpServers: [] });
      throw e;
    });
    const list: ConfigOption[] = Array.isArray(res?.configOptions) ? res.configOptions : [];
    rememberOptions(kind, list);
    return list;
  } catch (e) {
    throw friendly(kind, e);
  }
}

/**
 * つなぐ前の確かめ：起動して、会話（セッション）を始められるか。ログインしていなければここでわかる。
 * 始めたセッションには何も送らないので、料金や利用枠は使わない
 */
export async function verifyAgent(kind: AgentKind): Promise<void> {
  if (!hasBackend) throw new Error(`${AGENT_NAMES[kind]} は Mac アプリの中でだけ使えます。`);
  try {
    const conn = await connect(kind);
    const res = await conn.request("session/new", { cwd: await workdir(), mcpServers: [] });
    if (Array.isArray(res?.configOptions)) rememberOptions(kind, res.configOptions);
  } catch (e) {
    // 一度失敗したつなぎ方は捨てて、次はやり直す
    connections.delete(kind);
    throw friendly(kind, e);
  }
}

/** 本物の AI に1回頼む */
export async function runAgent(kind: AgentKind, prompt: string, history: Message[], ctx: AgentContext): Promise<void> {
  if (!hasBackend) throw new Error(`${AGENT_NAMES[kind]} は Mac アプリの中でだけ使えます。`);
  const name = AGENT_NAMES[kind];
  ctx.emit({ type: "status", label: connections.has(kind) ? `${name} に送っています…` : `${name} を起動しています…（初めては少し時間がかかります）` });

  let session: Session;
  let fresh = false;
  try {
    const cwd = await abortable(workdir(ctx.cwd), ctx.signal);
    const conn = await abortable(connect(kind), ctx.signal);
    const key = `${kind}:${ctx.conversationId}`;
    const known = sessions.get(key);
    if (known && known.cwd === cwd && known.conn === conn && !conn.closed) session = known;
    else {
      const res = await abortable(conn.request("session/new", { cwd, mcpServers: [] }), ctx.signal);
      const config: ConfigOption[] = Array.isArray(res.configOptions) ? res.configOptions : [];
      session = { id: res.sessionId, kind, cwd, conn, mode: res.modes?.currentModeId, modes: (res.modes?.availableModes ?? []).map((m: Json) => m.id), config };
      rememberOptions(kind, config);
      sessions.set(key, session);
      fresh = true;
    }
    await applyConfig(session, ctx.signal);
  } catch (e) {
    throw friendly(kind, e);
  }

  const turn = new Turn(kind, session.cwd, ctx);
  handlers.set(session.id, { update: (u) => turn.update(u), permission: (p) => turn.permission(p) });
  ctx.emit({ type: "status", label: `${name} が考えています…` });

  // 「止める」：エージェントに取り消しを伝え、取り消しの返事を少しだけ待つ
  let cancelled = false;
  // 添えたフォルダやファイルは、場所のリンク（resource_link）としても渡す
  const text = (fresh ? withHistory(history, prompt) : prompt) + attachmentNote(ctx.attachments);
  const links = (ctx.attachments ?? []).map((a) => ({ type: "resource_link", uri: fileUri(a.path), name: a.name, ...(a.kind === "folder" ? { mimeType: "inode/directory" } : {}) }));
  const reply = session.conn.request("session/prompt", { sessionId: session.id, prompt: [{ type: "text", text }, ...links] });
  // 止めたあとに遅れて届いた返事やエラーは、もう使わない
  reply.catch(() => {});
  let giveUp: ReturnType<typeof setTimeout> | undefined;
  let stopWaiting: (e: unknown) => void = () => {};
  const onAbort = () => {
    cancelled = true;
    session.conn.notify("session/cancel", { sessionId: session.id });
    // 取り消しの返事が 8 秒たっても来なければ、待つのをやめる
    giveUp = setTimeout(() => stopWaiting(new DOMException("aborted", "AbortError")), 8000);
  };
  ctx.signal.addEventListener("abort", onAbort, { once: true });
  try {
    const res = await new Promise<Json>((resolve, reject) => {
      stopWaiting = reject;
      reply.then(resolve, reject);
    });
    turn.finish();
    if (cancelled || res?.stopReason === "cancelled") throw new DOMException("aborted", "AbortError");
    if (res?.stopReason === "max_tokens" || res?.stopReason === "max_turn_requests") {
      ctx.emit({ type: "text", delta: "\n\n> 長くなったので、ここで止まりました。続けるときは「続けて」と送ってください。" });
      ctx.emit({ type: "text-end" });
    } else if (res?.stopReason === "refusal") {
      ctx.emit({ type: "text", delta: "\n\n> この依頼には答えられませんでした。" });
      ctx.emit({ type: "text-end" });
    }
  } catch (e) {
    turn.finish();
    if (cancelled || (e instanceof DOMException && e.name === "AbortError")) throw new DOMException("aborted", "AbortError");
    throw friendly(kind, e);
  } finally {
    clearTimeout(giveUp);
    ctx.signal.removeEventListener("abort", onAbort);
    handlers.delete(session.id);
  }
}
