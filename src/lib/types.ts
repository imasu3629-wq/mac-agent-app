// エージェントの会話を表すデータの形。本物のモデルにつなぐときもこの形のまま使えます。
// ツールの種類や中身の分け方は、ACP（Agent Client Protocol）の tool_call に合わせてある。

export type StepStatus = "pending" | "running" | "done" | "skipped";
export type PlanStep = { id: string; title: string; status: StepStatus };

export type ToolStatus = "running" | "done" | "error" | "denied";
/** 何をする道具か。まとめて1行にするか、変更点や結果を見せるかをこれで決める */
export type ToolKind = "read" | "edit" | "delete" | "move" | "search" | "execute" | "think" | "fetch" | "other";
/** ツールの中身。変更点（diff）とコマンドの結果（terminal）は専用の見た目で出す */
export type ToolContent =
  | { type: "text"; text: string }
  | { type: "diff"; path: string; oldText?: string | null; newText: string }
  | { type: "terminal"; command: string; output: string; exitCode?: number };
export type ToolCall = {
  id: string;
  name: string; // 例: web_search, read_file
  label: string; // 画面に出す説明
  args: Record<string, string>;
  status: ToolStatus;
  result?: string;
  ms?: number;
  kind?: ToolKind;
  /** 触ったファイル */
  locations?: { path: string; line?: number }[];
  content?: ToolContent[];
};

/** waiting=答え待ち / approved=今回だけ許可 / always=今後も許可 / denied=やめた */
export type ApprovalState = "waiting" | "approved" | "always" | "denied";
/** 許可カードで見せる「実際に起きること」 */
export type ApprovalPreview =
  | { type: "command"; command: string; cwd?: string }
  | { type: "diff"; path: string; oldText?: string | null; newText: string }
  | { type: "text"; text: string };
export type Approval = {
  id: string;
  title: string;
  detail: string;
  risk: "low" | "medium" | "high";
  state: ApprovalState;
  preview?: ApprovalPreview;
  /** 「次からは同じ操作を確認しない」を出すか */
  allowAlways?: boolean;
};
/** 許可カードの答え。false=やめる */
export type ApprovalAnswer = "once" | "always" | false;

export type Part =
  | { kind: "thinking"; id: string; label: string; done: boolean; ms?: number; /** AI が考えた中身（本物の AI のときだけ） */ text?: string }
  | { kind: "plan"; id: string; steps: PlanStep[] }
  | { kind: "tool"; id: string; call: ToolCall }
  | { kind: "approval"; id: string; approval: Approval }
  | { kind: "text"; id: string; text: string; streaming: boolean }
  /** チームで動かすとき、司令塔やサブエージェント1人分の作業。中に、その AI の考え中・ツール・許可カード・答えが入る */
  | { kind: "delegate"; id: string; role: "lead" | "sub"; name: string; provider: string; title: string; task?: string; status: DelegateStatus; /** 「起動しています…」などの短い知らせ */ note?: string; error?: string; parts: Part[] };

/** waiting=順番待ち / running=作業中 / done=終わった / error=失敗 / stopped=止めた */
export type DelegateStatus = "waiting" | "running" | "done" | "error" | "stopped";

/** 会話に添えたフォルダやファイル（Mac の中の場所） */
export type Attachment = { path: string; name: string; kind: "folder" | "file" };

export type Message =
  | { id: string; role: "user"; text: string; at: number; attachments?: Attachment[] }
  | { id: string; role: "assistant"; parts: Part[]; at: number; model: string; stopped?: boolean; /** 最初の返事が来るまでの「準備しています」など */ status?: string };

/** AI から届いた、コンテキストの実際の使用量（トークン） */
export type Usage = { used: number; size: number };
export type Conversation = { id: string; title: string; messages: Message[]; updatedAt: number; usage?: Usage; /** どのプロジェクトの会話か */ projectId?: string };

/** フォルダごとに会話をまとめる単位。AI はそのフォルダで作業する */
export type Project = { id: string; name: string; path: string; createdAt: number; collapsed?: boolean };

/** ACP で動かす AI エージェント（src-tauri/src/agents.rs の AGENTS と同じ名前） */
export type AgentKind = "claude" | "codex" | "gemini" | "copilot" | "kiro" | "devin" | "agy";

/** contextWindow: 一度に覚えていられる量（トークン）。コンテキストメーターの分母 */
export type Model = {
  id: string;
  name: string;
  note: string;
  contextWindow: number;
  /** メニューの見出し（例: この Mac の AI / API キーで使う AI） */
  group?: string;
  /** AI エージェントのとき */
  agent?: AgentKind;
  /** API キーで使う AI のとき。接続の id（openai・custom-… など）。会話だけで、ファイルの操作やコマンドの実行はしない */
  api?: string;
  /** API のとき、いま選んでいるモデル */
  apiModel?: string;
  /** 司令塔とサブエージェントで分担する「チーム」のとき */
  team?: boolean;
};

/**
 * チームの席（司令塔か、サブエージェント1人分）。provider は接続の id（claude・openai・custom-… など）。
 * 同じ AI を何度置いてもよい。席ごとに id が違うので、それぞれ別の会話（セッション）として動く
 */
export type TeamSlot = { id: string; provider: string; /** API のとき、この席だけで使うモデル（空なら接続で選んでいるモデル） */ model?: string; /** 役割のメモ（任意）。司令塔が分担を決めるときに読む */ role?: string };
export type TeamConfig = { lead: TeamSlot | null; subs: TeamSlot[]; /** サブを同時に動かすか（false なら1人ずつ順番に） */ parallel: boolean };

// エージェントから画面への知らせ
export type AgentEvent =
  | { type: "thinking"; label: string }
  | { type: "thinking-done"; ms: number }
  | { type: "thinking-text"; delta: string }
  /** 最初の返事が来るまでの短い知らせ。null で消す */
  | { type: "status"; label: string | null }
  | { type: "usage"; used: number; size: number }
  | { type: "notice"; kind: "info" | "error"; title: string; detail?: string }
  // 計画は送られるたびに全体を置き換える（本物の AI は進み具合も一緒に送ってくる）
  | { type: "plan"; steps: { id: string; title: string; status?: StepStatus }[] }
  | { type: "step"; id: string; status: StepStatus }
  | { type: "tool"; call: ToolCall }
  | { type: "text"; delta: string }
  | { type: "text-end" }
  /** チームの作業カードを作る・変える（同じ id ならあとから来た値で上書き） */
  | { type: "delegate"; id: string; role?: "lead" | "sub"; name?: string; provider?: string; title?: string; task?: string; status?: DelegateStatus; error?: string }
  /** 作業カードの中への知らせ */
  | { type: "delegate-event"; id: string; event: AgentEvent };

export type AgentContext = {
  /** どの会話か（本物の AI は会話ごとにセッションを分ける） */
  conversationId: string;
  /** 作業フォルダ（プロジェクトの会話ならそのフォルダ。なければ設定の作業フォルダ） */
  cwd?: string;
  /** 今回の依頼に添えたフォルダやファイル */
  attachments?: Attachment[];
  emit: (e: AgentEvent) => void;
  // 画面に承認カードを出し、押されるまで待つ。"once" / "always" = 許可、false = やめる
  // scope に作業カードの id を渡すと、そのカードの中に出す（チームのサブエージェント用）
  requestApproval: (a: Omit<Approval, "id" | "state">, scope?: string) => Promise<ApprovalAnswer>;
  signal: AbortSignal;
};

// 本物のモデルにつなぐときは、これを実装したものを差し替えます（src/lib/provider.ts）
export interface AgentProvider {
  models: Model[];
  run(prompt: string, history: Message[], model: string, ctx: AgentContext): Promise<void>;
}
