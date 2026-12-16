// 入力欄のメニューやチームに出す AI。接続済みのプロバイダ（src/lib/connections.ts）から作る。
import { useMemo } from "react";
import { runAgent } from "./acpProvider";
import { runApi } from "./api";
import { providerDef, type ProviderGroup } from "./catalog";
import { connectionName, getConnections, useConnections, type Connection } from "./connections";
import type { AgentContext, Message, Model } from "./types";

const GROUP: Record<ProviderGroup, string> = { agent: "AI エージェント", cloud: "AI エージェント", api: "API", local: "API" };

export function toModel(c: Connection): Model | null {
  const def = providerDef(c.id);
  const name = connectionName(c);
  if (def?.agent) return { id: c.id, name, note: def.note, contextWindow: def.contextWindow, group: GROUP[def.group], agent: def.agent };
  return {
    id: c.id,
    name,
    note: c.model ? `${c.model}（会話だけ）` : "モデルが未選択です",
    contextWindow: def?.contextWindow ?? 128_000,
    group: GROUP[def?.group ?? "api"],
    api: c.id,
    apiModel: c.model,
  };
}

/** 接続済みのプロバイダから作った AI の一覧（エージェント → API の順） */
export function connectedModels(list: Connection[] = getConnections()): Model[] {
  const all = list.map(toModel).filter((m): m is Model => !!m);
  return [...all.filter((m) => m.agent), ...all.filter((m) => !m.agent)];
}
export const useConnectedModels = () => {
  const list = useConnections();
  return useMemo(() => connectedModels(list), [list]);
};

/** 接続の id から（チームの席など） */
export const baseModel = (id: string | undefined) => connectedModels().find((m) => m.id === id);

/** ひとりの AI に1回頼む。model を渡すと、API のときはそのモデルを使う（チームの席ごとのモデル） */
export function runModel(m: Model, prompt: string, history: Message[], ctx: AgentContext, model?: string): Promise<void> {
  if (m.agent) return runAgent(m.agent, prompt, history, ctx);
  if (m.api) return runApi(m.api, model || m.apiModel, m.contextWindow, prompt, history, ctx);
  return Promise.reject(new Error("この AI は使えません。入力欄のメニューで選び直してください。"));
}
