import { useEffect, useState } from "react";
import { Check, Loader2, Plus, Trash2, UserPlus } from "lucide-react";
import { checkAgyPlan, methodName, planLabel, refreshAgy, removeAgyAccount, saveCurrentAgy, startAgyLogin, useAgy, useAgyAccount, useAgyBusy, type AgyPlan } from "../../lib/agyAccounts";
import { notify } from "../../lib/notify";
import { cn } from "../../lib/utils";

const btn = "min-h-8 shrink-0 rounded-full px-2.5 text-[12.5px] font-medium hover:bg-bg/60 disabled:opacity-40";

/** Google AI のプラン（Pro・Plus・Ultra など）の小さな札 */
export function PlanBadge({ plan, className }: { plan: AgyPlan | null | undefined; className?: string }) {
  const label = planLabel(plan);
  if (!label) return null;
  return (
    <span title={plan!.name} className={cn("shrink-0 rounded-full bg-accent/12 px-1.5 py-px text-[10.5px] leading-4 font-semibold text-accent", className)}>
      {label}
    </span>
  );
}

// 設定の「接続済みプロバイダ」の Antigravity の中：アカウントの一覧・切り替え・追加・登録を外す
export function AgyAccounts() {
  const view = useAgy();
  const busy = useAgyBusy();
  const [confirm, setConfirm] = useState<string | null>(null);
  // 一覧を読んだあと、いまのアカウントのプランを裏で確かめる（このアプリを開いてから 1 回だけ）
  useEffect(() => { void refreshAgy().then(() => checkAgyPlan()); }, []);

  const act = async (fn: () => Promise<unknown>, ok: string, detail?: string) => {
    try {
      await fn();
      notify({ kind: "success", title: ok, detail });
    } catch (e) {
      notify({ kind: "error", title: "うまくいきませんでした", detail: e instanceof Error ? e.message : String(e) });
    }
  };
  const add = () => {
    startAgyLogin().catch((e) => notify({ kind: "error", title: "サインインを始められませんでした", detail: e instanceof Error ? e.message : String(e) }));
  };

  if (!view) return <p className="mt-2 pl-[42px] text-[12px] text-mute">アカウントを読み込んでいます…</p>;
  if (!view.installed) {
    return (
      <p className="mt-2 pl-[42px] text-[12px] leading-snug text-bad">
        agy（Antigravity CLI）が見つかりません。ターミナルで <code className="font-mono">curl -fsSL https://antigravity.google/cli/install.sh | bash</code> を実行して入れてください。
      </p>
    );
  }
  const unsaved = view.live && !view.live.saved ? view.live : null;
  return (
    <div className="mt-2 pl-[42px]">
      <p className="mb-1.5 text-[12px] font-medium text-mute">アカウント</p>
      <ul className="overflow-hidden rounded-[12px] bg-bg/50 shadow-[0_0_0_0.5px_var(--line)]">
        {view.accounts.map((a, i) => (
          <li key={a.id} className={cn("flex items-center gap-2 px-2.5 py-1.5", i > 0 && "border-t border-line")}>
            <span className={cn("grid size-5 shrink-0 place-items-center rounded-full", a.active ? "bg-ok text-white" : "bg-hover text-transparent")}>
              <Check className="size-3" strokeWidth={3} />
            </span>
            <span className="min-w-0 flex-1">
              <span className="flex min-w-0 items-center gap-1.5">
                <span className="truncate text-[13px] font-medium" title={a.email}>{a.email}</span>
                <PlanBadge plan={a.plan} />
              </span>
              <span className="block truncate text-[11.5px] text-mute">{a.active ? "使用中" : a.plan ? methodName(a.authMethod) : "プランは切り替えると出ます"}</span>
            </span>
            {confirm === a.id ? (
              <>
                <button type="button" disabled={!!busy} onClick={() => { setConfirm(null); void act(() => removeAgyAccount(a.id), "登録を外しました", a.active ? "Antigravity のサインインはそのままです。" : undefined); }} className={cn(btn, "bg-bad text-white hover:bg-bad")}>外す</button>
                <button type="button" onClick={() => setConfirm(null)} className={btn}>やめる</button>
              </>
            ) : (
              <>
                {!a.active && (
                  <button type="button" disabled={!!busy} onClick={() => void act(() => useAgyAccount(a.id), `${a.email} に切り替えました`, "次に送ったときから、このアカウントで動きます。Antigravity のアプリも同じアカウントになります。")} className={cn(btn, "text-accent")}>
                    {busy === "use" ? <Loader2 className="size-3.5 animate-spin" /> : "切り替える"}
                  </button>
                )}
                <button type="button" disabled={!!busy} onClick={() => setConfirm(a.id)} className="grid size-8 shrink-0 place-items-center rounded-full text-mute hover:bg-bg/60 hover:text-bad disabled:opacity-40" aria-label={`${a.email} の登録を外す`}>
                  <Trash2 className="size-3.5" />
                </button>
              </>
            )}
          </li>
        ))}
        {unsaved && (
          <li className={cn("flex items-center gap-2 px-2.5 py-1.5", view.accounts.length > 0 && "border-t border-line")}>
            <span className="grid size-5 shrink-0 place-items-center rounded-full bg-ok text-white"><Check className="size-3" strokeWidth={3} /></span>
            <span className="min-w-0 flex-1">
              <span className="flex min-w-0 items-center gap-1.5">
                <span className="truncate text-[13px] font-medium" title={unsaved.email}>{unsaved.email}</span>
                <PlanBadge plan={unsaved.plan} />
              </span>
              <span className="block truncate text-[11.5px] text-mute">使用中・まだ登録していません</span>
            </span>
            <button type="button" disabled={!!busy} onClick={() => void act(saveCurrentAgy, "いまのアカウントを登録しました")} className={cn(btn, "text-accent")}>
              {busy === "save" ? <Loader2 className="size-3.5 animate-spin" /> : <span className="flex items-center gap-1"><Plus className="size-3.5" />登録</span>}
            </button>
          </li>
        )}
        {!view.accounts.length && !unsaved && (
          <li className="px-2.5 py-2 text-[12.5px] text-mute">まだサインインしていません。下の「アカウントを追加」からサインインしてください。</li>
        )}
      </ul>
      <div className="mt-1.5 flex flex-wrap items-center gap-1">
        <button type="button" disabled={!!busy} onClick={add} className={cn(btn, "flex items-center gap-1 text-accent")}>
          {busy === "add" ? <><Loader2 className="size-3.5 animate-spin" />サインインの用意をしています…</> : <><UserPlus className="size-3.5" />アカウントを追加</>}
        </button>
      </div>
      <p className="mt-1 text-[11.5px] leading-snug text-faint">
        Antigravity は、サインインを Mac に1つだけ置きます。切り替えると、Antigravity のアプリと agy も同じアカウントになります。同時に2つのアカウントでは動かせません。
      </p>
    </div>
  );
}
