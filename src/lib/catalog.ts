// つなげる AI の一覧（「プロバイダーを追加」に出すもの）。
// エージェント（ファイルの読み書きやコマンドの実行ができる）と、API（会話だけ）に分かれる。
// API の送り先は Rust 側（src-tauri/src/api.rs の PRESETS）に固定してあり、ここの id と同じものを使う。
// アイコンは LobeHub Icons（MIT。THIRD_PARTY_NOTICES.md）の SVG を src/assets/providers に入れて使う。
import type { AgentKind } from "./types";
import claude from "../assets/providers/claude.svg?raw";
import codex from "../assets/providers/codex.svg?raw";
import geminiCli from "../assets/providers/gemini-cli.svg?raw";
import copilot from "../assets/providers/copilot.svg?raw";
import kiro from "../assets/providers/kiro.svg?raw";
import antigravity from "../assets/providers/antigravity.svg?raw";
import devin from "../assets/providers/devin.svg?raw";
import openai from "../assets/providers/openai.svg?raw";
import anthropic from "../assets/providers/anthropic.svg?raw";
import gemini from "../assets/providers/gemini.svg?raw";
import deepseek from "../assets/providers/deepseek.svg?raw";
import xai from "../assets/providers/xai.svg?raw";
import mistral from "../assets/providers/mistral.svg?raw";
import groq from "../assets/providers/groq.svg?raw";
import openrouter from "../assets/providers/openrouter.svg?raw";
import together from "../assets/providers/together.svg?raw";
import perplexity from "../assets/providers/perplexity.svg?raw";
import moonshot from "../assets/providers/moonshot.svg?raw";
import qwen from "../assets/providers/qwen.svg?raw";
import zhipu from "../assets/providers/zhipu.svg?raw";
import ollama from "../assets/providers/ollama.svg?raw";
import lmstudio from "../assets/providers/lmstudio.svg?raw";

export type ProviderGroup = "agent" | "cloud" | "api" | "local";
export const GROUP_NAMES: Record<ProviderGroup, string> = {
  agent: "この Mac の AI エージェント",
  cloud: "クラウドの AI エージェント",
  api: "API キーで使う AI",
  local: "この Mac で動くモデル",
};

export type ProviderDef = {
  id: string;
  name: string;
  group: ProviderGroup;
  note: string;
  /** SVG の文字列 */
  icon: string;
  /** エージェントのとき（ACP で動かす） */
  agent?: AgentKind;
  /** API キーがいるか（エージェントの Devin もキーを使う） */
  needsKey?: boolean;
  /** キーを作るページ */
  keyUrl?: string;
  /** キーの入力欄の見本 */
  keyHint?: string;
  /** 入れ方・ログインのしかた（つながらなかったときに見せる） */
  setup?: string;
  /** 覚えていられる量の目安（トークン）。AI から実際の値が届けばそちらを使う */
  contextWindow: number;
  /** モデルの一覧を聞けない API のときに出すモデル */
  suggested?: string[];
  /** 最初に選ぶモデル（一覧にあれば） */
  prefer?: string[];
  /** まだ確かめきれていないつなぎ方 */
  experimental?: boolean;
};

export const CATALOG: ProviderDef[] = [
  // ---- この Mac のエージェント ----
  { id: "claude", name: "Claude Code", group: "agent", agent: "claude", icon: claude, contextWindow: 1_000_000, note: "ファイルの読み書き・コマンド。claude.ai のプランで動く", setup: "ターミナルで claude を開いて /login でログインしてください（Node.js 22 以上が必要です）。" },
  { id: "codex", name: "Codex", group: "agent", agent: "codex", icon: codex, contextWindow: 258_400, note: "ファイルの読み書き・コマンド。ChatGPT のプランで動く", setup: "ターミナルで codex login を実行してログインしてください（Node.js 22 以上が必要です）。" },
  { id: "antigravity", name: "Antigravity", group: "agent", agent: "agy", icon: antigravity, contextWindow: 1_048_576, note: "ファイルの読み書き・コマンド。Google アカウントのプランで動く。アカウントを複数登録して切り替えられる", setup: "ターミナルで curl -fsSL https://antigravity.google/cli/install.sh | bash を実行して agy を入れ、agy login でサインインしてください（Antigravity のアプリでサインイン済みなら、そのまま使えます）。" },
  { id: "gemini-cli", name: "Gemini CLI", group: "agent", agent: "gemini", icon: geminiCli, contextWindow: 1_000_000, note: "Google Cloud のプロジェクト向け。個人の Google アカウントは Antigravity を使う", setup: "個人の Google アカウントでは、Gemini CLI にサインインできなくなりました（Google が Antigravity に移しました）。Antigravity をつないでください。Google Cloud のプロジェクトで使うときは、GOOGLE_CLOUD_PROJECT を設定してから gemini を開いてください。" },
  { id: "copilot", name: "GitHub Copilot CLI", group: "agent", agent: "copilot", icon: copilot, contextWindow: 200_000, note: "ファイルの読み書き・コマンド。GitHub Copilot のプランで動く", setup: "ターミナルで npm install -g @github/copilot を実行し、copilot を開いて /login でログインしてください。" },
  { id: "kiro", name: "Kiro CLI", group: "agent", agent: "kiro", icon: kiro, contextWindow: 200_000, note: "ファイルの読み書き・コマンド。Kiro のアカウントで動く", setup: "Kiro のサイトの手順で kiro-cli を入れ、ターミナルで kiro-cli login を実行してください。" },
  // ---- クラウドのエージェント ----
  { id: "devin", name: "Devin", group: "cloud", agent: "devin", icon: devin, contextWindow: 200_000, needsKey: true, keyUrl: "https://app.devin.ai/settings", keyHint: "cog_ で始まる個人用アクセストークン", experimental: true, note: "クラウドで作業する AI エンジニア。ACU（Devin の利用枠）を使う", setup: "Devin の設定で個人用アクセストークン（Personal Access Token、cog_ で始まる）を作って貼り付けてください。サービスユーザーのキーは使えません。" },
  // ---- API ----
  { id: "openai", name: "OpenAI", group: "api", icon: openai, contextWindow: 400_000, needsKey: true, keyUrl: "https://platform.openai.com/api-keys", keyHint: "sk- で始まるキー", note: "GPT のモデル", prefer: ["gpt-5.2", "gpt-5.1", "gpt-5"] },
  { id: "anthropic", name: "Anthropic（Claude API）", group: "api", icon: anthropic, contextWindow: 200_000, needsKey: true, keyUrl: "https://console.anthropic.com/settings/keys", keyHint: "sk-ant- で始まるキー", note: "Claude のモデルを API で" },
  { id: "gemini", name: "Google Gemini", group: "api", icon: gemini, contextWindow: 1_000_000, needsKey: true, keyUrl: "https://aistudio.google.com/apikey", keyHint: "AI Studio で作ったキー", note: "Gemini のモデル" },
  { id: "deepseek", name: "DeepSeek", group: "api", icon: deepseek, contextWindow: 1_000_000, needsKey: true, keyUrl: "https://platform.deepseek.com/api_keys", keyHint: "sk- で始まるキー", note: "速くて安い。考える深さを選べる", suggested: ["deepseek-flash", "deepseek-v4-pro"], prefer: ["deepseek-flash"] },
  { id: "xai", name: "xAI（Grok）", group: "api", icon: xai, contextWindow: 256_000, needsKey: true, keyUrl: "https://console.x.ai/", keyHint: "xai- で始まるキー", note: "Grok のモデル" },
  { id: "mistral", name: "Mistral", group: "api", icon: mistral, contextWindow: 128_000, needsKey: true, keyUrl: "https://console.mistral.ai/api-keys", note: "Mistral のモデル" },
  { id: "groq", name: "Groq", group: "api", icon: groq, contextWindow: 128_000, needsKey: true, keyUrl: "https://console.groq.com/keys", keyHint: "gsk_ で始まるキー", note: "とても速い。オープンなモデル" },
  { id: "openrouter", name: "OpenRouter", group: "api", icon: openrouter, contextWindow: 200_000, needsKey: true, keyUrl: "https://openrouter.ai/settings/keys", keyHint: "sk-or- で始まるキー", note: "1 つのキーで多くの会社のモデル" },
  { id: "together", name: "Together AI", group: "api", icon: together, contextWindow: 128_000, needsKey: true, keyUrl: "https://api.together.ai/settings/api-keys", note: "オープンなモデル" },
  { id: "perplexity", name: "Perplexity", group: "api", icon: perplexity, contextWindow: 128_000, needsKey: true, keyUrl: "https://www.perplexity.ai/account/api/keys", keyHint: "pplx- で始まるキー", note: "Web を調べて答える", suggested: ["sonar", "sonar-pro", "sonar-reasoning-pro"] },
  { id: "moonshot", name: "Moonshot（Kimi）", group: "api", icon: moonshot, contextWindow: 256_000, needsKey: true, keyUrl: "https://platform.moonshot.ai/console/api-keys", note: "Kimi のモデル" },
  { id: "qwen", name: "Qwen（Alibaba Cloud）", group: "api", icon: qwen, contextWindow: 128_000, needsKey: true, keyUrl: "https://modelstudio.console.alibabacloud.com/", note: "Qwen のモデル（国際版の入り口）" },
  { id: "zhipu", name: "Z.ai（GLM）", group: "api", icon: zhipu, contextWindow: 128_000, needsKey: true, keyUrl: "https://z.ai/manage-apikey/apikey-list", note: "GLM のモデル" },
  // ---- この Mac で動くモデル（キーはいらない） ----
  { id: "ollama", name: "Ollama", group: "local", icon: ollama, contextWindow: 32_000, note: "この Mac で動かすモデル（http://localhost:11434）", setup: "Ollama を入れて起動し、ollama pull でモデルを入れてから、もう一度つないでください。" },
  { id: "lmstudio", name: "LM Studio", group: "local", icon: lmstudio, contextWindow: 32_000, note: "この Mac で動かすモデル（http://localhost:1234）", setup: "LM Studio の「Developer」でサーバーを起動し、モデルを読み込んでから、もう一度つないでください。" },
];

export const providerDef = (id: string | undefined) => CATALOG.find((p) => p.id === id);
export const isCustomId = (id: string | undefined) => !!id?.startsWith("custom-");
