// エージェントからの知らせ（AgentEvent）を、答えの部品（Part）の並びに反映する。
// チームの作業カード（delegate）の中にも同じ部品が入るので、ここでまとめて扱う。
import type { AgentEvent, Approval, Part } from "./types";
import { uid } from "./utils";

/** 知らせ1つを部品の並びに反映する。status・usage・notice は呼ぶ側で扱う */
export function applyEvent(parts: Part[], e: AgentEvent): Part[] {
  switch (e.type) {
    case "thinking":
      return [...parts, { kind: "thinking", id: uid(), label: e.label, done: false }];
    case "thinking-done":
      return parts.map((p) => (p.kind === "thinking" && !p.done ? { ...p, done: true, ms: e.ms } : p));
    case "thinking-text": {
      const i = parts.map((p) => p.kind === "thinking" && !p.done).lastIndexOf(true);
      if (i < 0) return parts;
      const t = parts[i] as Extract<Part, { kind: "thinking" }>;
      return [...parts.slice(0, i), { ...t, text: (t.text ?? "") + e.delta }, ...parts.slice(i + 1)];
    }
    case "plan": {
      const steps = e.steps.map((s) => ({ ...s, status: s.status ?? ("pending" as const) }));
      return parts.some((p) => p.kind === "plan")
        ? parts.map((p) => (p.kind === "plan" ? { ...p, steps } : p))
        : [...parts, { kind: "plan", id: uid(), steps }];
    }
    case "step":
      return parts.map((p) => (p.kind === "plan" ? { ...p, steps: p.steps.map((s) => (s.id === e.id ? { ...s, status: e.status } : s)) } : p));
    case "tool": {
      const has = parts.some((p) => p.kind === "tool" && p.call.id === e.call.id);
      return has
        ? parts.map((p) => (p.kind === "tool" && p.call.id === e.call.id ? { ...p, call: e.call } : p))
        : [...parts, { kind: "tool", id: e.call.id, call: e.call }];
    }
    case "text": {
      const last = parts[parts.length - 1];
      if (last?.kind === "text" && last.streaming) return [...parts.slice(0, -1), { ...last, text: last.text + e.delta }];
      return [...parts, { kind: "text", id: uid(), text: e.delta, streaming: true }];
    }
    case "text-end":
      return parts.map((p) => (p.kind === "text" ? { ...p, streaming: false } : p));
    case "delegate": {
      const { type: _t, ...patch } = e;
      const clean = Object.fromEntries(Object.entries(patch).filter(([, v]) => v !== undefined)) as typeof patch;
      if (parts.some((p) => p.kind === "delegate" && p.id === e.id)) {
        // 作業が終わったら、「送っています…」などの知らせは消す
        const settled = clean.status && clean.status !== "running" && clean.status !== "waiting";
        return parts.map((p) => (p.kind === "delegate" && p.id === e.id ? { ...p, ...clean, ...(settled ? { note: undefined } : {}) } : p));
      }
      return [...parts, { kind: "delegate", role: "sub", name: "", provider: "", title: "", status: "waiting", parts: [], ...clean }];
    }
    case "delegate-event":
      return parts.map((p) => {
        if (p.kind !== "delegate" || p.id !== e.id) return p;
        const ev = e.event;
        if (ev.type === "status") return { ...p, note: ev.label ?? undefined };
        if (ev.type === "usage" || ev.type === "notice") return p;
        return { ...p, parts: applyEvent(p.parts, ev) };
      });
    default:
      return parts;
  }
}

/** 作業カードの中まで含めて、部品を1つずつ置き換える */
export function mapDeep(parts: Part[], fn: (p: Part) => Part): Part[] {
  return parts.map((p) => {
    const q = fn(p);
    return q.kind === "delegate" ? { ...q, parts: mapDeep(q.parts, fn) } : q;
  });
}

/** 作業カードの中まで含めた、すべての部品 */
export function flatParts(parts: Part[]): Part[] {
  return parts.flatMap((p) => (p.kind === "delegate" ? [p, ...flatParts(p.parts)] : [p]));
}

/** 許可カードを、指定した作業カードの中（なければいちばん外）に足す */
export function addApproval(parts: Part[], approval: Approval, scope?: string): Part[] {
  const part: Part = { kind: "approval", id: approval.id, approval };
  if (scope && parts.some((p) => p.kind === "delegate" && p.id === scope)) {
    return parts.map((p) => (p.kind === "delegate" && p.id === scope ? { ...p, parts: [...p.parts, part] } : p));
  }
  return [...parts, part];
}

/** 止めたときやエラーのとき、動いたままの部品を「終わった」形にそろえる */
export function settleParts(parts: Part[], stopped: boolean): Part[] {
  return mapDeep(parts, (p): Part =>
    p.kind === "text" ? { ...p, streaming: false }
    : p.kind === "thinking" ? (p.done ? p : { ...p, done: true, ms: p.ms ?? 0 })
    : p.kind === "approval" && p.approval.state === "waiting" ? { ...p, approval: { ...p.approval, state: "denied" } }
    : p.kind === "tool" && p.call.status === "running" ? { ...p, call: { ...p.call, status: "error", result: "止めました" } }
    : p.kind === "plan" ? { ...p, steps: p.steps.map((s) => (s.status === "running" || s.status === "pending" ? { ...s, status: "skipped" } : s)) }
    : p.kind === "delegate" && (p.status === "running" || p.status === "waiting") ? { ...p, status: stopped ? "stopped" : "error", note: undefined }
    : p);
}
