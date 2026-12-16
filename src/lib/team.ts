// チーム：司令塔の AI が依頼を分けてサブエージェントに任せ、報告をまとめて答える。
//
//   1. 計画   司令塔に、だれに何を任せるかを JSON で出してもらう（作業カード「司令塔」の中に見せる）
//   2. 分担   サブエージェントがそれぞれの作業をする（1人ずつ作業カードを出す）
//   3. まとめ 司令塔が報告を読んで、ユーザーへの答えを書く（いちばん外に答えとして流す）
//
// 席ごとに会話（セッション）を分けるので、司令塔とサブに同じ AI を置いても、サブに同じ AI を何人置いても動く。
// AI エージェントはセッションのキーに「会話の id#席の id」を使い、API の AI は毎回の依頼が別々なので、そのまま並べて動かせる。
import { baseModel, runModel } from "./models";
import { connectionName } from "./connections";
import { getSettings } from "./settings";
import type { AgentContext, AgentEvent, DelegateStatus, Message, Model, TeamConfig, TeamSlot } from "./types";
import { uid } from "./utils";

export const TEAM_MODEL: Model = {
  id: "team",
  name: "チーム",
  note: "司令塔が計画し、サブエージェントに分担",
  contextWindow: 1_000_000,
  group: "チーム",
  team: true,
};

/** 席の呼び名。同じ AI が何度も出てくるときは「Claude Code 2」のように番号を付ける */
export function slotNames(team: TeamConfig): Map<string, string> {
  const all = [...(team.lead ? [team.lead] : []), ...team.subs];
  const total = new Map<string, number>();
  for (const s of all) total.set(s.provider, (total.get(s.provider) ?? 0) + 1);
  const seen = new Map<string, number>();
  const out = new Map<string, string>();
  for (const s of all) {
    const n = (seen.get(s.provider) ?? 0) + 1;
    seen.set(s.provider, n);
    const base = connectionName(s.provider) || s.provider;
    out.set(s.id, (total.get(s.provider) ?? 0) > 1 ? `${base} ${n}` : base);
  }
  return out;
}

/** ファイルを扱える AI か */
const canUseFiles = (m: Model) => !!m.agent;
const abilityOf = (m: Model) =>
  canUseFiles(m) ? "作業フォルダのファイルを読み書きし、コマンドを実行できる" : "文章で考えて答えるだけ（ファイルやコマンドは使えない。添えたファイルの中身は読める）";
/** 席で使うモデルの名前（API のときだけ） */
const modelOf = (slot: TeamSlot, m: Model) => (m.api ? slot.model || m.apiModel : undefined);

type Member = { key: string; slot: TeamSlot; model: Model; name: string };
type Task = { member: Member; title: string; task: string };
type Report = { member: Member; title: string; ok: boolean; text: string };

const isAbort = (e: unknown) => e instanceof DOMException && e.name === "AbortError";
const clip = (t: string, n: number) => (t.length > n ? t.slice(0, n) + "\n…（長いので省きました）" : t);

/** 司令塔への「計画を立てて」の依頼 */
function planPrompt(prompt: string, members: Member[]): string {
  const roster = members
    .map((m) => `- id: ${m.key} ／ 名前: ${m.name}${modelOf(m.slot, m.model) ? `（モデル: ${modelOf(m.slot, m.model)}）` : ""} ／ できること: ${abilityOf(m.model)}${m.slot.role ? ` ／ 役割: ${m.slot.role}` : ""}`)
    .join("\n");
  return [
    "あなたは AI チームの司令塔です。いまは計画を立てる段階です。ユーザーの依頼を、下のサブエージェントに分けて任せる計画を立ててください。",
    "この段階では、ファイルを書き換えたりコマンドを実行したりしないでください（様子を知るために読むのはかまいません）。",
    "",
    "サブエージェント:",
    roster,
    "",
    "決まり:",
    "- サブエージェントは、ユーザーとのこれまでの会話を知りません。task は、それだけ読めば作業できるように具体的に書いてください。",
    "- ファイルの読み書きやコマンドが必要な作業は、それができるサブエージェントにだけ任せてください。",
    "- 役割が書いてあるサブエージェントには、なるべくその役割に合う作業を任せてください。",
    "- 全員を使う必要はありません。同じサブエージェントに 2 つ以上の作業を任せてもかまいません（その場合は順番に行います）。",
    "- 分ける必要がないほど簡単な依頼なら、tasks を空にして、answer にユーザーへの答えをそのまま書いてください。",
    "",
    "返事は、次の形の JSON だけを ```json で囲んで出してください。ほかの文は書かないでください。",
    "```json",
    '{"tasks":[{"agent":"s1","title":"短い見出し","task":"具体的な指示"}],"answer":""}',
    "```",
    "",
    "ユーザーの依頼:",
    prompt,
  ].join("\n");
}

/** サブエージェントへの依頼 */
function taskPrompt(prompt: string, t: Task): string {
  return [
    `あなたは AI チームのサブエージェント「${t.member.name}」です。司令塔から次の作業を任されました。`,
    ...(t.member.slot.role ? [`あなたの役割: ${t.member.slot.role}`] : []),
    "",
    `作業: ${t.title}`,
    t.task,
    "",
    "参考までに、ユーザーのもともとの依頼:",
    prompt,
    "",
    "任された作業だけをしてください。終わったら、何をしたか・わかったこと・作ったファイルを、司令塔がまとめやすいように報告してください。",
  ].join("\n");
}

/** 司令塔への「まとめて」の依頼 */
function summaryPrompt(prompt: string, reports: Report[]): string {
  const body = reports
    .map((r) => `### ${r.member.name}（${r.member.key}）— ${r.title}${r.ok ? "" : "（失敗）"}\n${clip(r.text.trim() || "（報告がありませんでした）", 8000)}`)
    .join("\n\n");
  return [
    "サブエージェントからの報告がそろいました。報告をもとに、ユーザーの依頼への最終的な答えを書いてください。",
    "報告をそのまま並べるのではなく、ユーザーにとってわかりやすくまとめてください。失敗した作業があれば、そのことも伝えてください。",
    "",
    "ユーザーの依頼:",
    prompt,
    "",
    "## 報告",
    body,
  ].join("\n");
}

/** 司令塔の返事から計画を取り出す。読めなければ null */
export function parsePlan(text: string, keys: string[]): { tasks: { agent: string; title: string; task: string }[]; answer: string } | null {
  const fenced = [...text.matchAll(/```(?:json)?\s*([\s\S]*?)```/g)].map((m) => m[1]);
  const loose = text.slice(text.indexOf("{"), text.lastIndexOf("}") + 1);
  for (const raw of [...fenced, loose]) {
    let v: unknown;
    try { v = JSON.parse(raw.trim()); } catch { continue; }
    if (!v || typeof v !== "object") continue;
    const o = v as Record<string, unknown>;
    const tasks = (Array.isArray(o.tasks) ? o.tasks : [])
      .map((t) => (t && typeof t === "object" ? (t as Record<string, unknown>) : {}))
      .map((t) => ({ agent: String(t.agent ?? "").trim(), title: String(t.title ?? "").trim(), task: String(t.task ?? "").trim() }))
      .filter((t) => keys.includes(t.agent) && t.task);
    return { tasks: tasks.map((t) => ({ ...t, title: t.title || t.task.slice(0, 30) })), answer: typeof o.answer === "string" ? o.answer.trim() : "" };
  }
  return null;
}

/**
 * 作業カードの中で AI を動かすための ctx。
 * 知らせはカードの中へ、許可カードもカードの中へ出す。答えの文章は collect にも集める。
 */
function scoped(ctx: AgentContext, card: string, conversationId: string, opts: { showText: boolean; collect: (t: string) => void; usage?: boolean }): AgentContext {
  const inner = (event: AgentEvent) => ctx.emit({ type: "delegate-event", id: card, event });
  return {
    ...ctx,
    conversationId,
    emit: (e) => {
      if (e.type === "text") opts.collect(e.delta);
      if (e.type === "usage") { if (opts.usage) ctx.emit(e); return; }
      if (e.type === "notice") { ctx.emit(e); return; }
      if (!opts.showText && (e.type === "text" || e.type === "text-end")) return;
      inner(e);
    },
    requestApproval: (a) => ctx.requestApproval(a, card),
  };
}

/** チームで1回頼む */
export async function runTeam(prompt: string, history: Message[], ctx: AgentContext): Promise<void> {
  const team = getSettings().team;
  const names = slotNames(team);
  const lead = team.lead;
  const leadModel = baseModel(lead?.provider);
  if (!lead) throw new Error("チームの司令塔が決まっていません。設定の「チーム」で、司令塔の欄に AI を 1 つ置いてください。");
  if (!leadModel) throw new Error(`司令塔の ${connectionName(lead.provider) || lead.provider} がつながっていません。設定の「接続済みプロバイダ」でつなぐか、チームの編成で司令塔を置き直してください。`);
  const runLead = (p: string, h: Message[], c: AgentContext) => runModel(leadModel, p, h, c, lead.model);
  const leadName = names.get(lead.id) ?? leadModel.name;
  const leadConv = `${ctx.conversationId}#${lead.id}`;

  // つながっていない AI の席は飛ばす
  const members: Member[] = team.subs.flatMap((slot, i) => {
    const model = baseModel(slot.provider);
    return model ? [{ key: `s${i + 1}`, slot, model, name: names.get(slot.id) ?? model.name }] : [];
  });
  const skipped = team.subs.filter((s) => !baseModel(s.provider));
  if (skipped.length) ctx.emit({ type: "notice", kind: "info", title: "つながっていないサブを飛ばしました", detail: skipped.map((s) => connectionName(s.provider) || s.provider).join("、") });
  // サブがいなければ、司令塔だけで答える
  if (!members.length) {
    return runLead(prompt, history, { ...ctx, conversationId: leadConv });
  }

  // ---- 1. 計画 ----
  const planCard = `lead-${uid()}`;
  const card = (id: string, patch: Omit<Extract<AgentEvent, { type: "delegate" }>, "type" | "id">) => ctx.emit({ type: "delegate", id, ...patch });
  card(planCard, { role: "lead", name: leadName, provider: leadModel.id, title: "計画を立てています", status: "running" });
  let planText = "";
  try {
    await runLead(planPrompt(prompt, members), history, scoped(ctx, planCard, leadConv, { showText: false, collect: (t) => { planText += t; }, usage: true }));
  } catch (e) {
    card(planCard, { status: isAbort(e) ? "stopped" : "error", error: isAbort(e) ? undefined : e instanceof Error ? e.message : String(e) });
    throw e;
  }
  const plan = parsePlan(planText, members.map((m) => m.key));

  // 分けなかったとき（簡単な依頼・計画が読めなかった）は、司令塔の返事を答えにする
  if (!plan || !plan.tasks.length) {
    const answer = plan ? plan.answer : planText.trim();
    card(planCard, { status: "done", title: "分担せずに答えました" });
    if (answer) {
      ctx.emit({ type: "text", delta: answer });
      ctx.emit({ type: "text-end" });
      return;
    }
    // 何も返ってこなかったら、ふつうに頼み直す
    return runLead(prompt, history, { ...ctx, conversationId: leadConv });
  }

  const tasks: Task[] = plan.tasks.map((t) => ({ member: members.find((m) => m.key === t.agent)!, title: t.title, task: t.task }));
  card(planCard, { status: "done", title: `${tasks.length} つの作業に分けました` });
  ctx.emit({
    type: "delegate-event",
    id: planCard,
    event: { type: "text", delta: tasks.map((t, i) => `${i + 1}. **${t.member.name}** — ${t.title}`).join("\n") },
  });
  ctx.emit({ type: "delegate-event", id: planCard, event: { type: "text-end" } });

  // ---- 2. 分担 ----
  const cards = tasks.map((t) => {
    const id = `sub-${uid()}`;
    card(id, { role: "sub", name: t.member.name, provider: t.member.model.id, title: t.title, task: t.task, status: "waiting" });
    return id;
  });
  const reports: Report[] = new Array(tasks.length);

  const runOne = async (i: number) => {
    const t = tasks[i];
    const id = cards[i];
    let text = "";
    card(id, { status: "running" });
    try {
      await runModel(t.member.model, taskPrompt(prompt, t), [], scoped(ctx, id, `${ctx.conversationId}#${t.member.slot.id}`, { showText: true, collect: (d) => { text += d; } }), t.member.slot.model);
      card(id, { status: "done" });
      reports[i] = { member: t.member, title: t.title, ok: true, text };
    } catch (e) {
      if (isAbort(e)) { card(id, { status: "stopped" }); throw e; }
      const msg = e instanceof Error ? e.message : String(e);
      card(id, { status: "error", error: msg });
      reports[i] = { member: t.member, title: t.title, ok: false, text: `${text}\n\nエラー: ${msg}` };
    }
  };
  // 同じ席の作業は順番に（1つの会話に同時に2つは頼めない）。席どうしは、設定に合わせて同時か順番に
  const bySlot = new Map<string, number[]>();
  tasks.forEach((t, i) => bySlot.set(t.member.slot.id, [...(bySlot.get(t.member.slot.id) ?? []), i]));
  const chains = [...bySlot.values()].map((list) => async () => { for (const i of list) await runOne(i); });
  if (team.parallel) {
    const results = await Promise.allSettled(chains.map((c) => c()));
    const stop = results.find((r) => r.status === "rejected");
    if (stop) throw (stop as PromiseRejectedResult).reason;
  } else {
    for (const c of chains) await c();
  }
  if (ctx.signal.aborted) throw new DOMException("aborted", "AbortError");

  // ---- 3. まとめ ----
  // 最初の知らせが届くまでは「まとめています」を出しておく。
  // 司令塔が考え始めたら、その考えた中身をこの表示に入れる（「考えました」が2つ並ばないように）
  const started = performance.now();
  let waiting = true;
  ctx.emit({ type: "thinking", label: `${leadName}（司令塔）が報告をまとめています` });
  const endWaiting = () => {
    if (!waiting) return;
    waiting = false;
    ctx.emit({ type: "thinking-done", ms: Math.round(performance.now() - started) });
  };
  try {
    await runLead(summaryPrompt(prompt, reports), history, {
      ...ctx,
      conversationId: leadConv,
      attachments: undefined,
      emit: (e) => {
        if (waiting && e.type === "thinking") { waiting = false; return; }
        if (e.type !== "status" && e.type !== "usage") endWaiting();
        ctx.emit(e);
      },
    });
  } finally {
    endWaiting();
  }
}

export const statusName: Record<DelegateStatus, string> = { waiting: "順番待ち", running: "作業中", done: "完了", error: "失敗", stopped: "止めました" };
