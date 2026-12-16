// ACP（Agent Client Protocol）でエージェントとやりとりする小さなつなぎ役。
// 変換ツールの起動と1行ずつの受け渡しは Rust 側（src-tauri/src/agents.rs）。
// ここでは JSON-RPC 2.0 の「頼む（request）・知らせる（notify）・答える」を受け持つ。
import { Channel, invoke } from "@tauri-apps/api/core";
import type { AgentKind } from "./types";

type Output = { type: "line"; line: string } | { type: "log"; line: string } | { type: "exit"; code: number | null };
type Message = {
  jsonrpc?: "2.0";
  id?: number | string | null;
  method?: string;
  params?: unknown;
  result?: unknown;
  error?: { code: number; message: string; data?: unknown };
};

export class AcpError extends Error {
  constructor(message: string, readonly code?: number, readonly data?: unknown) {
    super(message);
    this.name = "AcpError";
  }
}

export class AcpConnection {
  private pid = 0;
  private seq = 1;
  private pending = new Map<number, { resolve: (v: unknown) => void; reject: (e: unknown) => void }>();
  private logs: string[] = [];
  // 書き込みの順番が入れ替わらないよう、1つずつ順に送る
  private writing: Promise<unknown> = Promise.resolve();
  closed = false;
  /** エージェントからの知らせ（session/update など） */
  onNotification: (method: string, params: any) => void = () => {};
  /** エージェントからの頼みごと（session/request_permission など）。投げたエラーはそのまま返す */
  onRequest: (method: string, params: any) => Promise<unknown> = async () => { throw new AcpError("Method not found", -32601); };
  /** 止まったとき（自分で止めたときは呼ばない） */
  onClose: (reason: string) => void = () => {};

  static async start(kind: AgentKind): Promise<AcpConnection> {
    const conn = new AcpConnection();
    const channel = new Channel<Output>();
    channel.onmessage = (m) => conn.receive(m);
    conn.pid = await invoke<number>("agent_start", { kind, onOutput: channel });
    return conn;
  }

  private receive(m: Output) {
    if (m.type === "log") { this.remember(m.line); return; }
    if (m.type === "exit") { this.fail(`止まりました（終了コード ${m.code ?? "なし"}）`); return; }
    let msg: Message;
    try { msg = JSON.parse(m.line); } catch { this.remember(m.line); return; }
    if (msg.method && msg.id != null) void this.answer(msg);
    else if (msg.method) {
      try { this.onNotification(msg.method, msg.params); } catch (e) { console.error("知らせの処理でエラー", e); }
    } else if (msg.id != null) {
      const p = this.pending.get(Number(msg.id));
      if (!p) return;
      this.pending.delete(Number(msg.id));
      if (msg.error) p.reject(new AcpError(msg.error.message, msg.error.code, msg.error.data));
      else p.resolve(msg.result);
    }
  }

  private remember(line: string) {
    if (!line.trim()) return;
    this.logs.push(line);
    if (this.logs.length > 80) this.logs.shift();
  }

  private async answer(msg: Message) {
    try {
      const result = await this.onRequest(msg.method!, msg.params);
      this.write({ jsonrpc: "2.0", id: msg.id, result: result ?? null });
    } catch (e) {
      const err = e instanceof AcpError ? e : new AcpError(String(e), -32603);
      this.write({ jsonrpc: "2.0", id: msg.id, error: { code: err.code ?? -32603, message: err.message } });
    }
  }

  private write(msg: object) {
    if (this.closed) return;
    const line = JSON.stringify(msg);
    this.writing = this.writing.then(() => invoke("agent_send", { id: this.pid, line })).catch((e) => this.fail(String(e)));
  }

  request<T = any>(method: string, params: unknown): Promise<T> {
    if (this.closed) return Promise.reject(new AcpError("エージェントが止まっています"));
    const id = this.seq++;
    return new Promise<T>((resolve, reject) => {
      this.pending.set(id, { resolve: resolve as (v: unknown) => void, reject });
      this.write({ jsonrpc: "2.0", id, method, params });
    });
  }

  notify(method: string, params: unknown) {
    this.write({ jsonrpc: "2.0", method, params });
  }

  /** うまく動かないときの手がかり（標準エラー出力の最後の数行） */
  recentLogs(n = 8) {
    return this.logs.slice(-n);
  }

  private fail(reason: string) {
    if (this.closed) return;
    this.closed = true;
    const tail = this.recentLogs(5).join("\n");
    const err = new AcpError(tail ? `${reason}\n${tail}` : reason);
    this.pending.forEach((p) => p.reject(err));
    this.pending.clear();
    this.onClose(err.message);
  }

  async close() {
    if (this.closed) return;
    this.closed = true;
    this.pending.forEach((p) => p.reject(new AcpError("止めました")));
    this.pending.clear();
    await invoke("agent_stop", { id: this.pid }).catch(() => {});
  }
}
