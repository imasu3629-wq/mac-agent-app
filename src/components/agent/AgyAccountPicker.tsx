import { useEffect } from "react";
import { UserPlus, UserRound } from "lucide-react";
import { GlassPicker } from "./GlassPicker";
import { checkAgyPlan, planLabel, refreshAgy, shortName, startAgyLogin, useAgy, useAgyAccount, useAgyBusy } from "../../lib/agyAccounts";
import { PlanBadge } from "./AgyAccounts";
import { notify } from "../../lib/notify";

// 入力欄のチップ：Antigravity のアカウントを切り替える（登録は設定の「接続済みプロバイダ」でも）
export function AgyAccountPicker() {
  const view = useAgy();
  const busy = useAgyBusy();
  useEffect(() => { void refreshAgy().then(() => checkAgyPlan()); }, []);
  if (!view?.installed) return null;
  const active = view.accounts.find((a) => a.active);
  const current = active?.email ?? view.live?.email;
  const fail = (e: unknown) => notify({ kind: "error", title: "アカウントを切り替えられませんでした", detail: e instanceof Error ? e.message : String(e) });
  return (
    <GlassPicker
      label={`Antigravity のアカウント（いまは ${current ?? "未サインイン"}）`}
      value={active?.id ?? null}
      onChange={(id) => {
        const a = view.accounts.find((x) => x.id === id);
        useAgyAccount(id).then(() => notify({ kind: "success", title: `${a?.email ?? "アカウント"} に切り替えました`, detail: "次に送ったときから、このアカウントで動きます。" }), fail);
      }}
      groups={[{
        label: "Antigravity のアカウント",
        items: view.accounts.map((a) => ({ value: a.id, label: a.email, note: [planLabel(a.plan), a.active ? "使用中" : null].filter(Boolean).join("・") || undefined, icon: <UserRound className="size-4 shrink-0 opacity-70" /> })),
      }]}
      actions={[{
        label: busy === "add" ? "サインインの用意をしています…" : "アカウントを追加…",
        icon: <UserPlus />,
        disabled: !!busy,
        onSelect: () => { startAgyLogin().catch(fail); },
      }]}
      rows="one"
      width={320}
      footer="切り替えると、Antigravity のアプリも同じアカウントになります。"
      className="shrink-0"
      compact={620}
      trigger={
        <>
          <UserRound className="size-4 shrink-0" />
          <span className="max-w-[9em] truncate">{current ? shortName(current) : "未サインイン"}</span>
          <PlanBadge plan={active?.plan ?? view.live?.plan} />
        </>
      }
    />
  );
}
