import { Bot, Plus } from "lucide-react";
import { GlassPicker, type PickGroup } from "./GlassPicker";
import { ProviderBadge } from "./ProviderBadge";
import type { Model } from "../../lib/types";
import { formatTokens } from "../../lib/tokens";

/** 説明に、覚えていられる量を添える */
const noteOf = (m: Model) => `${m.note} · ${formatTokens(m.contextWindow)}`;

// 入力欄の「＋」の横にある AI の選択（Liquid Glass のセレクト）。一覧はボタンからふくらんで上へ開く
export function ModelPicker({ models, value, onChange, onAddProvider }: { models: Model[]; value: string; onChange: (id: string) => void; /** 「プロバイダーを追加」を開く */ onAddProvider?: () => void }) {
  const cur = models.find((m) => m.id === value) ?? models[0];
  // 見出し（AI エージェント / API / チーム）ごとにまとめる
  const groups: PickGroup[] = [];
  for (const m of models) {
    const last = groups[groups.length - 1];
    const item = { value: m.id, label: m.name, note: noteOf(m), icon: <ProviderBadge provider={m.team ? "team" : m.id} size={28} /> };
    if (last && last.label === m.group) last.items.push(item);
    else groups.push({ label: m.group, items: [item] });
  }
  return (
    <GlassPicker
      label={`AI を選ぶ（いまは ${cur?.name ?? "未選択"}）`}
      value={cur?.id ?? null}
      onChange={onChange}
      groups={groups}
      width={320}
      actions={onAddProvider ? [{ label: "プロバイダーを追加…", icon: <Plus />, onSelect: onAddProvider }] : undefined}
      className="max-w-[min(200px,100%)] text-[13.5px]"
      compact={460}
      trigger={
        <>
          {cur ? <ProviderBadge provider={cur.team ? "team" : cur.id} size={18} className="mr-0.5" /> : <Bot className="size-4 shrink-0" />}
          <span className="truncate">{cur?.name ?? "AI を選ぶ"}</span>
        </>
      }
    />
  );
}
