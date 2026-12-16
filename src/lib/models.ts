import { runAgent } from "./acpProvider";
import { runDeepSeek } from "./deepseek";
import type { AgentContext, Message, Model } from "./types";

// ひとりで動く AI（チームの席にも置ける）。
// Claude Code と Codex はこの Mac にログイン済みのアカウントで動き、使った分はそれぞれのプランの利用枠から引かれる。
// DeepSeek は設定で登録した API キーで動き、使った分は DeepSeek の残高から引かれる。
export const BASE_MODELS: Model[] = [
  { id: "claude", name: "Claude Code", note: "この Mac の Claude Code", contextWindow: 1_000_000, group: "この Mac の AI", agent: "claude" },
  { id: "codex", name: "Codex", note: "この Mac の Codex（ChatGPT）", contextWindow: 258_400, group: "この Mac の AI", agent: "codex" },
  // id は DeepSeek のモデル名そのまま（https://api-docs.deepseek.com/quick_start/pricing）
  { id: "deepseek-flash", name: "DeepSeek Flash", note: "会話だけ・速くて安い", contextWindow: 1_000_000, group: "API キーで使う AI", api: "deepseek" },
  { id: "deepseek-v4-pro", name: "DeepSeek V4 Pro", note: "会話だけ・より賢い", contextWindow: 1_000_000, group: "API キーで使う AI", api: "deepseek" },
];

export const baseModel = (id: string | undefined) => BASE_MODELS.find((m) => m.id === id);

/** ひとりの AI に1回頼む */
export function runModel(m: Model, prompt: string, history: Message[], ctx: AgentContext): Promise<void> {
  if (m.agent) return runAgent(m.agent, prompt, history, ctx);
  if (m.api === "deepseek") return runDeepSeek(m.id, m.contextWindow, prompt, history, ctx);
  return Promise.reject(new Error("この AI は使えません。入力欄の「＋」の横のメニューで選び直してください。"));
}
