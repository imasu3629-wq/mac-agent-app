// DeepSeek の API で会話する。
// API キーは Rust 側（src-tauri/src/deepseek.rs）がキーチェーンから読んで使い、画面側には戻ってこない。
// 画面側が覚えておくのは、見分けるための「sk-…末尾4文字」だけ。
import { useSyncExternalStore } from "react";
import { Channel, invoke } from "@tauri-apps/api/core";
import { isTauri } from "./env";
import { getSettings } from "./settings";
import type { AgentContext, Attachment, Message } from "./types";

export const DEEPSEEK_NAME = "DeepSeek";
/** キーを作るページ */
export const DEEPSEEK_KEYS_URL = "https://platform.deepseek.com/api_keys";

/** Rust 側から届く知らせ（deepseek.rs の DeepSeekEvent） */
type DeepSeekEvent =
  | { type: "thinking"; delta: string }
  | { type: "text"; delta: string }
  | { type: "usage"; prompt: number; completion: number; total: number }
  | { type: "done"; finish: string | null }
  | { type: "error"; message: string; status: number | null };

export type ChatMessage = { role: "system" | "user" | "assistant"; content: string };

// ---- キーの登録状態 ----

/** undefined = まだわからない（読み込み中・ブラウザ）/ null = 未登録 / 文字列 = 登録済み（「sk-…末尾4文字」。わからなければ空文字） */
export type KeyState = string | null | undefined;

const MASK_KEY = "mac-agent-app:deepseek";
let keyState: KeyState = undefined;
const listeners = new Set<() => void>();

function savedMask(): string {
  try {
    const v = JSON.parse(localStorage.getItem(MASK_KEY) ?? "null") as { masked?: unknown } | null;
    return typeof v?.masked === "string" ? v.masked : "";
  } catch {
    return "";
  }
}

function setKeyState(v: KeyState) {
  keyState = v;
  try {
    if (v) localStorage.setItem(MASK_KEY, JSON.stringify({ masked: v }));
    else if (v === null) localStorage.removeItem(MASK_KEY);
  } catch { /* 保存できなくても、その回は使える */ }
  listeners.forEach((l) => l());
}

/** キーチェーンに登録してあるかを確かめ直す。中身は読まないので、Mac の許可の画面は出ない */
export async function refreshDeepSeekKey(): Promise<KeyState> {
  if (!isTauri) return undefined;
  try {
    const has = await invoke<boolean>("deepseek_key_status");
    setKeyState(has ? savedMask() : null);
  } catch { /* わからないときは、送ったときに Rust 側が確かめる */ }
  return keyState;
}
if (isTauri) void refreshDeepSeekKey();

export const getDeepSeekKey = () => keyState;
const subscribe = (fn: () => void) => { listeners.add(fn); return () => { listeners.delete(fn); }; };
export const useDeepSeekKey = () => useSyncExternalStore(subscribe, getDeepSeekKey, getDeepSeekKey);

/** キーが使えるか DeepSeek に確かめてから、キーチェーンに保存する。返すのは「sk-…末尾4文字」 */
export async function saveDeepSeekKey(key: string): Promise<string> {
  const masked = await invoke<string>("deepseek_set_key", { key });
  setKeyState(masked);
  return masked;
}

export async function deleteDeepSeekKey(): Promise<void> {
  await invoke("deepseek_delete_key");
  setKeyState(null);
}

// ---- 会話 ----

/** 指示（システムプロンプト）。DeepSeek が見られるのはこの会話の文章だけだと伝える */
function systemPrompt(): string {
  const today = new Date().toLocaleDateString("ja-JP", { year: "numeric", month: "long", day: "numeric", weekday: "long" });
  return [
    `あなたは Mac のアプリ「Agent」の中で動くアシスタントです。今日は ${today} です。`,
    "ユーザーと同じ言語で、わかりやすく答えてください。答えは Markdown で表示されます。",
    "あなたが見られるのは、この会話の文章だけです。ユーザーの Mac のファイルを自分で開いたり、コマンドを実行したり、インターネットで調べたりはできません。",
    "数式は LaTeX で書けます（文中は $…$、別の行は $$…$$）。画面で数式として表示されます。",
    "ユーザーがフォルダやファイルを添えたときは、その中身を文章で渡します（「## 添付したフォルダ」のところ）。それを読んで答えてください。",
    "ファイルを書き換えたり、コマンドを実行したりする作業を頼まれたら、そのことを伝え、入力欄のメニューで Claude Code か Codex に切り替えると頼めることを案内してください。",
  ].join("\n");
}

/** 答えの代わりにアプリが入れたエラーの文（App.tsx）。AI へは送らない */
const isErrorNote = (t: string) => t.startsWith("エラーが起きました: ");
const answerOf = (m: Message) =>
  m.role === "assistant" ? m.parts.flatMap((p) => (p.kind === "text" && !isErrorNote(p.text) ? [p.text] : [])).join("\n\n").trim() : "";

/**
 * これまでの会話を、DeepSeek に送る形にする。
 * 答えが届かなかったやりとり（エラーや、すぐ止めたとき）は送らない。「もう一度」を押したときに同じ依頼が重ならないように。
 * ほかの AI（Claude Code など）とのやりとりも、文章の部分だけ渡す。
 */
export function toChatMessages(history: Message[], prompt: string, attached?: Attached): ChatMessage[] {
  const out: ChatMessage[] = [{ role: "system", content: systemPrompt() }];
  const withFiles = (text: string, key: string, list?: Attachment[]) => {
    if (!list?.length) return text;
    const body = attached?.get(key);
    return `${text}\n\n${body ?? `（添えたもの: ${list.map((a) => a.path).join("、")}）`}`;
  };
  history.forEach((m, i) => {
    if (m.role !== "user") return;
    const next = history[i + 1];
    const answer = next ? answerOf(next) : "";
    const ask = m.text.trim();
    if (!answer || !ask) return;
    out.push({ role: "user", content: withFiles(ask, m.id, m.attachments) }, { role: "assistant", content: answer });
  });
  out.push({ role: "user", content: withFiles(prompt, CURRENT, attached?.list) });
  return out;
}

/** 添えたフォルダやファイルの中身（依頼ごと）。CURRENT は今回の依頼 */
type Attached = Map<string, string> & { list?: Attachment[] };
const CURRENT = "__current__";
/** 中身を入れる量の上限（文字数）。古い依頼の分から削る */
const ATTACH_BUDGET = 800_000;
type Bundle = { text: string; files: number; bytes: number; skipped: number; truncated: boolean };

/** 添えたものの中身を読む（新しい依頼から順に。上限を超えたら、それより古いものは場所だけ伝える） */
async function readAttachments(history: Message[], current: Attachment[] | undefined): Promise<Attached> {
  const map = new Map<string, string>() as Attached;
  map.list = current;
  const jobs: [string, Attachment[]][] = [];
  if (current?.length) jobs.push([CURRENT, current]);
  for (const m of [...history].reverse()) if (m.role === "user" && m.attachments?.length) jobs.push([m.id, m.attachments]);
  let used = 0;
  const seen = new Set<string>();
  for (const [key, list] of jobs) {
    const fresh = list.filter((a) => !seen.has(a.path));
    list.forEach((a) => seen.add(a.path));
    if (!fresh.length) { map.set(key, `（添えたもの: ${list.map((a) => a.path).join("、")}。中身はあとの依頼で渡しています）`); continue; }
    if (used >= ATTACH_BUDGET) continue;
    const b = await invoke<Bundle>("attach_read", { paths: fresh.map((a) => a.path) });
    used += b.text.length;
    map.set(key, b.text);
  }
  return map;
}

/** 途中で終わったときに、答えの下へ添える一言（finish_reason ごと） */
const NOTES = new Map([
  ["length", "長くなったので、ここで止まりました。続けるときは「続けて」と送ってください。"],
  ["content_filter", "この依頼には答えられませんでした。"],
  ["insufficient_system_resource", "DeepSeek 側が混み合っていて、途中で止まりました。もう一度送ってください。"],
]);

/** 細かく届く文字をまとめて画面へ渡す間隔（1文字ずつ描き直すと、長い答えで重くなる） */
const FLUSH_MS = 50;

/** DeepSeek に1回頼む。考えた中身と答えを少しずつ画面へ流す */
export async function runDeepSeek(model: string, size: number, prompt: string, history: Message[], ctx: AgentContext): Promise<void> {
  if (!isTauri) throw new Error(`${DEEPSEEK_NAME} は Mac アプリの中でだけ使えます。`);
  if (ctx.signal.aborted) throw new DOMException("aborted", "AbortError");
  const hasFiles = !!ctx.attachments?.length || history.some((m) => m.role === "user" && m.attachments?.length);
  let attached: Attached | undefined;
  if (hasFiles) {
    ctx.emit({ type: "status", label: "添えたフォルダやファイルを読んでいます…" });
    try {
      attached = await readAttachments(history, ctx.attachments);
    } catch (e) {
      throw new Error(`添えたものを読めませんでした: ${e instanceof Error ? e.message : String(e)}`);
    }
    if (ctx.signal.aborted) throw new DOMException("aborted", "AbortError");
  }
  ctx.emit({ type: "status", label: `${DEEPSEEK_NAME} に送っています…` });
  const messages = toChatMessages(history, prompt, attached);

  await new Promise<void>((resolve, reject) => {
    let id: number | null = null;
    let over = false;
    let started = false;
    let thinking = false;
    let thinkStart = 0;
    let textOpen = false;
    let gotText = false;
    let pending: { kind: "thinking" | "text"; text: string } | null = null;
    let timer: ReturnType<typeof setTimeout> | undefined;

    const flush = () => {
      clearTimeout(timer);
      timer = undefined;
      if (!pending) return;
      const { kind, text } = pending;
      pending = null;
      ctx.emit(kind === "text" ? { type: "text", delta: text } : { type: "thinking-text", delta: text });
    };
    const queue = (kind: "thinking" | "text", delta: string) => {
      if (pending && pending.kind !== kind) flush();
      pending = { kind, text: (pending?.text ?? "") + delta };
      timer ??= setTimeout(flush, FLUSH_MS);
    };
    const begin = () => {
      if (started) return;
      started = true;
      ctx.emit({ type: "status", label: null });
    };
    const endThinking = () => {
      if (!thinking) return;
      flush();
      thinking = false;
      ctx.emit({ type: "thinking-done", ms: Math.round(performance.now() - thinkStart) });
    };
    const endText = () => {
      if (!textOpen) return;
      flush();
      textOpen = false;
      ctx.emit({ type: "text-end" });
    };
    const note = (t: string) => {
      ctx.emit({ type: "text", delta: `> ${t}` });
      ctx.emit({ type: "text-end" });
    };
    // 止めたあとに遅れて届いた知らせは、もう使わない
    const cancel = () => { if (id !== null) invoke("deepseek_cancel", { id }).catch(() => {}); };
    const finish = (err?: unknown) => {
      if (over) return;
      over = true;
      ctx.signal.removeEventListener("abort", onAbort);
      flush();
      endThinking();
      endText();
      if (err === undefined) resolve();
      else reject(err);
    };
    const onAbort = () => { cancel(); finish(new DOMException("aborted", "AbortError")); };
    ctx.signal.addEventListener("abort", onAbort, { once: true });

    const channel = new Channel<DeepSeekEvent>();
    channel.onmessage = (e) => {
      if (over) return;
      switch (e.type) {
        case "thinking":
          begin();
          endText();
          if (!thinking) {
            thinking = true;
            thinkStart = performance.now();
            ctx.emit({ type: "thinking", label: "考えています" });
          }
          queue("thinking", e.delta);
          return;
        case "text":
          begin();
          endThinking();
          textOpen = true;
          gotText = true;
          queue("text", e.delta);
          return;
        case "usage":
          if (e.total > 0) ctx.emit({ type: "usage", used: e.total, size });
          return;
        case "done": {
          begin();
          endThinking();
          endText();
          const extra = e.finish ? NOTES.get(e.finish) : undefined;
          if (extra) note(extra);
          else if (!gotText) note("答えが空でした。もう一度送ってみてください。");
          finish();
          return;
        }
        case "error":
          finish(new Error(e.message));
          return;
      }
    };

    const effort = getSettings().deepseekEffort;
    invoke<number>("deepseek_chat", { model, messages, thinking: effort !== "off", effort: effort === "off" ? null : effort, onEvent: channel })
      .then((n) => {
        id = n;
        if (over) cancel();
      })
      .catch((e) => finish(new Error(String(e))));
  });
}
