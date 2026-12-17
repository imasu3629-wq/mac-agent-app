// プレビュー版（`npm run build:demo`）だけに入る、作りものの裏側。
// Mac アプリの裏側（Rust）の代わりに、決まった返事を少しずつ返す。本物の AI・キー・ファイルには一切さわらない。
// アプリの JavaScript より先に動く必要があるので、vite.config.ts が <head> にそのまま書き込む（ふつうのスクリプト）。
(() => {
  const wait = (ms) => new Promise((r) => setTimeout(r, ms));
  const pieces = (s) => s.match(/[\s\S]{1,5}/g) ?? [];

  // 初めて開いた人にも中身が見えるように、いくつかつないだことにしておく
  try {
    if (!localStorage.getItem("mac-agent-app:connections")) {
      const at = Date.now();
      localStorage.setItem(
        "mac-agent-app:connections",
        JSON.stringify([
          { id: "claude", at },
          { id: "codex", at },
          { id: "openai", masked: "…demo", models: ["gpt-5.2", "gpt-5.2-mini"], model: "gpt-5.2", at },
          { id: "deepseek", masked: "…demo", models: ["deepseek-flash", "deepseek-v4-pro"], model: "deepseek-flash", at },
        ]),
      );
    }
    // チームも、司令塔とサブ 2 人がいる形にしておく（試す人が自分で組み替えられる）
    if (!localStorage.getItem("mac-agent-app:prefs")) {
      localStorage.setItem(
        "mac-agent-app:prefs",
        JSON.stringify({
          team: {
            lead: { id: "demo-lead", provider: "claude" },
            subs: [
              { id: "demo-sub1", provider: "codex", role: "コードを書く係" },
              { id: "demo-sub2", provider: "deepseek", role: "調べてまとめる係" },
            ],
            parallel: true,
          },
        }),
      );
    }
  } catch {}

  const MODELS = {
    openai: ["gpt-5.2", "gpt-5.2-mini"],
    anthropic: ["claude-opus-5-5", "claude-sonnet-5-5", "claude-haiku-5-5"],
    gemini: ["gemini-3-pro", "gemini-3-flash"],
    deepseek: ["deepseek-flash", "deepseek-v4-pro"],
    xai: ["grok-5", "grok-5-mini"],
    mistral: ["mistral-large", "mistral-small"],
  };
  const modelsOf = (id) => MODELS[id] ?? [`${id}-chat`];

  // ---- 返事の中身 ----
  const PLAN_MARK = "いまは計画を立てる段階です";
  const SUB_MARK = "あなたは AI チームのサブエージェント";
  const SUMMARY_MARK = "サブエージェントからの報告がそろいました";
  /** 送られた文から、ユーザーの依頼のところを取り出す（チームの中の指示は、依頼を「ユーザーの依頼:」などの下に書く） */
  function askOf(text) {
    const m = text.match(/(?:ユーザーの依頼|ユーザーのもともとの依頼):\n([\s\S]*?)(?:\n\n|$)/);
    return (m ? m[1] : text).trim().split("\n")[0].slice(0, 80);
  }
  /** 送られた文に合う、作りものの返事 */
  function replyFor(text) {
    if (text.includes(PLAN_MARK)) return planReply(text);
    if (text.includes(SUB_MARK)) {
      const title = text.match(/\n作業: (.+)/)?.[1] ?? "任された作業";
      return [`「${title}」を終えました（プレビュー版の作りものの報告です）。`, "", "- したこと: 依頼の中身を読み、必要なところを洗い出しました", "- わかったこと: 本物の AI なら、ここに調べた結果や作ったファイルが並びます"].join("\n");
    }
    if (text.includes(SUMMARY_MARK)) {
      const done = [...text.matchAll(/^### (.+)$/gm)].map((m) => `- ${m[1]}`);
      return [`「${askOf(text)}」について、チームの報告をまとめました（プレビュー版の作りものです）。`, "", "サブエージェントの作業:", ...done, "", "Mac アプリでは、ここに司令塔がまとめた本物の答えが出ます。"].join("\n");
    }
    return answerText(askOf(text));
  }
  /** チームの司令塔が計画を立てるとき：名簿から最大 2 人を選んで JSON を返す */
  function planReply(text) {
    const ids = [...text.matchAll(/- id: (\S+) ／ 名前: ([^／（\n]+)/g)].map((m) => ({ id: m[1], name: m[2].trim() }));
    const ask = askOf(text);
    const jobs = [
      ["下調べ", `次の依頼について、必要なことを調べて短くまとめてください: ${ask}`],
      ["たたき台を作る", `次の依頼について、答えのたたき台を作ってください: ${ask}`],
    ];
    const tasks = ids.slice(0, 2).map((m, i) => ({ agent: m.id, title: jobs[i][0], task: jobs[i][1] }));
    const plan = tasks.length ? { tasks, answer: "" } : { tasks: [], answer: answerText(ask) };
    return "```json\n" + JSON.stringify(plan, null, 2) + "\n```";
  }
  function answerText(ask) {
    const q = ask.replace(/\s+/g, " ").trim().slice(0, 80) || "（空の依頼）";
    return [
      `「${q}」について、プレビュー版の作りものの返事です。`,
      "",
      "このページは見た目と動きを試すためのもので、**本物の AI にはつながっていません**。Mac アプリでは、ここに選んだ AI の答えが出ます。",
      "",
      "試せること:",
      "- 入力欄のチップで、AI・モデル・Effort を選ぶ",
      "- Claude Code か Codex を選んで送ると、ツールの実行と**許可カード**が出ます",
      "- AI のメニューで「チーム」を選ぶと、司令塔がサブエージェントに作業を分けます",
      "- 設定（⌘ ,）の外観やプロバイダーを追加",
      "",
      "```ts",
      `const reply = await agent.ask(${JSON.stringify(q.slice(0, 30))});`,
      "```",
    ].join("\n");
  }

  // ---- API（OpenAI 形式・Anthropic 形式の代わり） ----
  let job = 0;
  const stopped = new Set();
  async function apiChat(args) {
    const id = ++job;
    const ch = args.onEvent;
    const last = [...(args.messages ?? [])].reverse().find((m) => m.role === "user")?.content ?? "";
    (async () => {
      await wait(350);
      if (!last.includes(PLAN_MARK)) {
        for (const p of pieces("依頼の中身を読んで、答えの組み立てを考えています。プレビュー版なので、考えた中身も作りものです。")) {
          if (stopped.has(id)) return;
          ch.onmessage({ type: "thinking", delta: p });
          await wait(25);
        }
      }
      const text = replyFor(last);
      for (const p of pieces(text)) {
        if (stopped.has(id)) return;
        ch.onmessage({ type: "text", delta: p });
        await wait(18);
      }
      ch.onmessage({ type: "usage", prompt: 1800, completion: 420, total: 2220 });
      ch.onmessage({ type: "done", finish: "stop" });
    })();
    return id;
  }

  // ---- エージェント（ACP の代わり） ----
  const OPTIONS = [
    { id: "model", name: "Model", category: "model", type: "select", currentValue: "default", options: [
      { value: "default", name: "Default (recommended)" },
      { value: "strong", name: "Strong", description: "Most capable for complex work" },
      { value: "balanced", name: "Balanced", description: "Best for everyday tasks" },
      { value: "fast", name: "Fast", description: "Fastest for quick answers" },
    ] },
    { id: "effort", name: "Effort", category: "thought_level", type: "select", currentValue: "default", options: [
      { value: "default", name: "Default" }, { value: "low", name: "Low" }, { value: "medium", name: "Medium" },
      { value: "high", name: "High" }, { value: "xhigh", name: "Extra high" }, { value: "max", name: "Max" },
    ] },
  ];
  let pidSeq = 100, reqSeq = 9000, sessSeq = 0;
  /** pid → { out, turn } */
  const procs = new Map();

  function agentStart(args) {
    const pid = ++pidSeq;
    procs.set(pid, { out: args.onOutput, turn: null, waits: new Map() });
    return pid;
  }

  async function runTurn(proc, msg) {
    const send = (o) => proc.out.onmessage({ type: "line", line: JSON.stringify(o) });
    const sid = msg.params.sessionId;
    const up = (update) => send({ jsonrpc: "2.0", method: "session/update", params: { sessionId: sid, update } });
    const text = (msg.params.prompt ?? []).map((b) => b.text ?? "").join("\n");
    const turn = { cancelled: false };
    proc.turn = turn;
    const end = (stopReason) => { if (proc.turn === turn) proc.turn = null; send({ jsonrpc: "2.0", id: msg.id, result: { stopReason } }); };
    const say = async (s, kind = "agent_message_chunk", gap = 18) => {
      for (const p of pieces(s)) { if (turn.cancelled) return; up({ sessionUpdate: kind, content: { type: "text", text: p } }); await wait(gap); }
    };

    await wait(300);
    // 計画とまとめは、ツールを使わずに文だけ返す
    if (text.includes(PLAN_MARK) || text.includes(SUMMARY_MARK)) {
      await say(replyFor(text));
      return end(turn.cancelled ? "cancelled" : "end_turn");
    }
    await say("まず作業フォルダの様子を見て、それから確かめのコマンドを動かします。", "agent_thought_chunk", 25);
    if (turn.cancelled) return end("cancelled");
    up({ sessionUpdate: "tool_call", toolCallId: "read-" + msg.id, title: "README.md を読む", kind: "read", status: "in_progress", locations: [{ path: "README.md" }], rawInput: { file_path: "README.md" } });
    await wait(500);
    up({ sessionUpdate: "tool_call_update", toolCallId: "read-" + msg.id, status: "completed", content: [{ type: "content", content: { type: "text", text: "# demo\nプレビュー版の作りもののファイルです。" } }] });
    await wait(250);
    const tid = "run-" + msg.id;
    up({ sessionUpdate: "tool_call", toolCallId: tid, title: "npm test", kind: "execute", status: "pending", rawInput: { command: "npm test" } });
    // 許可を求める（答えは agentSend で受け取る）
    const rid = ++reqSeq;
    const answer = new Promise((resolve) => proc.waits.set(rid, resolve));
    turn.release = () => proc.waits.get(rid)?.({ outcome: { outcome: "cancelled" } });
    send({ jsonrpc: "2.0", id: rid, method: "session/request_permission", params: { sessionId: sid, toolCall: { toolCallId: tid }, options: [
      { optionId: "allow", kind: "allow_once", name: "Allow" },
      { optionId: "always", kind: "allow_always", name: "Always allow" },
      { optionId: "reject", kind: "reject_once", name: "Reject" },
    ] } });
    const res = await answer;
    proc.waits.delete(rid);
    if (turn.cancelled) return end("cancelled");
    const ok = res?.outcome?.outcome === "selected" && res.outcome.optionId !== "reject";
    if (ok) {
      up({ sessionUpdate: "tool_call_update", toolCallId: tid, status: "in_progress" });
      await wait(700);
      up({ sessionUpdate: "tool_call_update", toolCallId: tid, status: "completed", rawOutput: { output: "> demo@1.0.0 test\n> vitest run\n\n ✓ 12 tests passed (作りもの)" }, content: [{ type: "content", content: { type: "text", text: " ✓ 12 tests passed (作りもの)" } }] });
    } else {
      up({ sessionUpdate: "tool_call_update", toolCallId: tid, status: "failed", content: [{ type: "content", content: { type: "text", text: "許可されなかったので、動かしませんでした。" } }] });
    }
    await wait(250);
    await say(replyFor(text));
    up({ sessionUpdate: "usage_update", used: 24000, size: 200000 });
    end(turn.cancelled ? "cancelled" : "end_turn");
  }

  function agentSend(args) {
    const proc = procs.get(args.id);
    if (!proc) throw "AI が止まっています";
    const m = JSON.parse(args.line);
    const send = (o) => proc.out.onmessage({ type: "line", line: JSON.stringify(o) });
    const ok = (result) => send({ jsonrpc: "2.0", id: m.id, result });
    setTimeout(() => {
      if (m.id != null && !m.method) { proc.waits.get(m.id)?.(m.result); return; } // 許可の答え
      switch (m.method) {
        case "initialize": return ok({ protocolVersion: 1, agentCapabilities: { loadSession: false } });
        case "session/options": return ok({ configOptions: OPTIONS });
        case "session/new": return ok({ sessionId: "demo-" + ++sessSeq, configOptions: OPTIONS });
        case "session/set_config_option": return ok({ configOptions: OPTIONS.map((o) => (o.id === m.params.configId ? { ...o, currentValue: m.params.value } : o)) });
        case "session/prompt": return void runTurn(proc, m);
        case "session/cancel":
          if (proc.turn) { proc.turn.cancelled = true; proc.turn.release?.(); }
          return;
        default: if (m.id != null) ok({});
      }
    }, 20);
    return null;
  }

  // ---- Tauri の橋の代わり ----
  let cb = 0;
  window.__TAURI_INTERNALS__ = {
    metadata: { currentWindow: { label: "main" }, currentWebview: { windowLabel: "main", label: "main" } },
    transformCallback: (fn) => { const id = ++cb; window["_" + id] = fn; return id; },
    unregisterCallback: () => {},
    convertFileSrc: (p) => p,
    invoke: async (cmd, args = {}) => {
      switch (cmd) {
        case "agent_start": await wait(250); return agentStart(args);
        case "agent_send": return agentSend(args);
        case "agent_stop": procs.delete(args.id); return null;
        case "agent_default_cwd": return "~/Documents/Agent";
        case "agent_check_cwd": return args.path;
        case "api_connect": await wait(400); return { masked: "…" + String(args.key ?? "").slice(-4), models: modelsOf(args.id) };
        case "api_connect_custom": await wait(400); return { masked: args.key ? "…" + String(args.key).slice(-4) : null, models: ["custom-model"] };
        case "api_models": await wait(300); return modelsOf(args.id);
        case "api_chat": return apiChat(args);
        case "api_cancel": stopped.add(args.id); return null;
        default: return null; // Mac だけの機能（ファイル・Finder など）は、プレビュー版では何もしない
      }
    },
  };
})();
