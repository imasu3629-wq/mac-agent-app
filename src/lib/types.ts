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
  | { kind: "text"; id: string; text: string; streaming: boolean };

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

/** この Mac で動かす本物の AI */
export type AgentKind = "claude" | "codex";
/** API キーで使う AI（会話だけ。ファイルの操作やコマンドの実行はしない） */
export type ApiKind = "deepseek";

/** contextWindow: 一度に覚えていられる量（トークン）。コンテキストメーターの分母 */
export type Model = {
  id: string;
  name: string;
  note: string;
  contextWindow: number;
  /** メニューの見出し（例: この Mac の AI / API キーで使う AI） */
  group?: string;
  /** 本物の AI のとき */
  agent?: AgentKind;
  /** API キーで使う AI のとき */
  api?: ApiKind;
};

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
  | { type: "text-end" };

export type AgentContext = {
  /** どの会話か（本物の AI は会話ごとにセッションを分ける） */
  conversationId: string;
  /** 作業フォルダ（プロジェクトの会話ならそのフォルダ。なければ設定の作業フォルダ） */
  cwd?: string;
  /** 今回の依頼に添えたフォルダやファイル */
  attachments?: Attachment[];
  emit: (e: AgentEvent) => void;
  // 画面に承認カードを出し、押されるまで待つ。"once" / "always" = 許可、false = やめる
  requestApproval: (a: Omit<Approval, "id" | "state">) => Promise<ApprovalAnswer>;
  signal: AbortSignal;
};

// 本物のモデルにつなぐときは、これを実装したものを差し替えます（src/lib/provider.ts）
export interface AgentProvider {
  models: Model[];
  run(prompt: string, history: Message[], model: string, ctx: AgentContext): Promise<void>;
}
