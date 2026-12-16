// コンテキスト（AI が一度に覚えていられる量）の目安を数える。
// 本物のモデルは文字を「トークン」に区切って数える。ここではおおよその数で、
// 日本語は1文字 ≒ 1トークン、英数字は4文字 ≒ 1トークンとみなす。
// 本物の AI につないだら、AI から届く実際の使用量（ACP の usage_update など）に置き換える。
import { flatParts } from "./parts";
import type { Message, ToolContent } from "./types";

const WIDE = /[\u3000-\u30ff\u3400-\u9fff\uf900-\ufaff\uff00-\uffef]/;

export function estimateTokens(text: string): number {
  let wide = 0, narrow = 0;
  for (const ch of text) WIDE.test(ch) ? wide++ : narrow++;
  return Math.ceil(wide * 1.1 + narrow / 4);
}

/** 指示（システムプロンプト）とツールの説明の分の目安 */
export const BASE_TOKENS = 900;

const contentText = (c: ToolContent) => (c.type === "text" ? c.text : c.type === "diff" ? (c.oldText ?? "") + c.newText : `${c.command}\n${c.output}`);

export type Usage = { base: number; chat: number; tools: number; total: number };

export function conversationUsage(messages: Message[]): Usage {
  let chat = 0, tools = 0;
  for (const m of messages) {
    if (m.role === "user") { chat += estimateTokens(m.text) + 4; continue; }
    for (const p of flatParts(m.parts)) {
      if (p.kind === "text") chat += estimateTokens(p.text);
      else if (p.kind === "tool") tools += estimateTokens(JSON.stringify(p.call.args) + (p.call.result ?? "") + (p.call.content ?? []).map(contentText).join("\n")) + 12;
      else if (p.kind === "approval") tools += estimateTokens(p.approval.title + p.approval.detail);
      else if (p.kind === "plan") tools += estimateTokens(p.steps.map((s) => s.title).join("\n"));
    }
  }
  return { base: BASE_TOKENS, chat, tools, total: BASE_TOKENS + chat + tools };
}

/** 16000 → "1.6万" のように短く書く */
export function formatTokens(n: number): string {
  if (n >= 10_000) { const v = n / 10_000; return `${v >= 10 ? Math.round(v) : +v.toFixed(1)}万`; }
  return n.toLocaleString("ja-JP");
}
