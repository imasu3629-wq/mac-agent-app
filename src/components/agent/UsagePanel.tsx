import { useEffect } from "react";
import { ExternalLink, Loader2, RefreshCw } from "lucide-react";
import { connectionName, useConnections } from "../../lib/connections";
import { loadUsage, usageSupport, useUsage, windowName, type Meter, type MeterGroup, type Usage } from "../../lib/usage";
import { openExternal } from "../../lib/openExternal";
import { cn } from "../../lib/utils";
import { ProviderBadge } from "./ProviderBadge";

/** 外側の輪（5 時間の枠）と内側の輪（1 週間の枠）の色。少なくなったら黄色・赤 */
const RING = ["var(--accent)", "var(--accent-2)"];
const colorOf = (m: Meter, i: number) => (m.remaining < 0.1 ? "var(--bad)" : m.remaining < 0.25 ? "var(--warn)" : RING[i] ?? RING[1]);
const pct = (n: number) => `${Math.round(n * 100)}%`;

/** リセットまでの時間（1 日より先なら日時） */
function resetText(iso?: string): string | null {
  if (!iso) return null;
  const t = Date.parse(iso);
  if (!Number.isFinite(t)) return null;
  const ms = t - Date.now();
  if (ms <= 60_000) return "まもなくリセット";
  const h = Math.floor(ms / 3_600_000);
  const m = Math.floor((ms % 3_600_000) / 60_000);
  if (h < 24) return `あと ${h ? `${h} 時間 ` : ""}${m} 分でリセット`;
  const d = new Date(t);
  const wd = "日月火水木金土"[d.getDay()];
  return `${d.getMonth() + 1}/${d.getDate()}（${wd}）${String(d.getHours()).padStart(2, "0")}:${String(d.getMinutes()).padStart(2, "0")} にリセット`;
}

/** 残りの量のドーナツ。枠ごとに 1 本の輪（外が 5 時間、内が 1 週間）。真ん中は、いちばん少ない枠の残り */
function Donut({ meters, size = 100, loading }: { meters: Meter[]; size?: number; loading?: boolean }) {
  const stroke = 9;
  const gap = 3.5;
  const rings = meters.slice(0, 3);
  const least = rings.reduce<Meter | null>((a, m) => (!a || m.remaining < a.remaining ? m : a), null);
  return (
    <div className="relative shrink-0" style={{ width: size, height: size }}>
      <svg width={size} height={size} viewBox={`0 0 ${size} ${size}`} className="-rotate-90" aria-hidden>
        {(rings.length ? rings : [null]).map((m, i) => {
          const r = size / 2 - stroke / 2 - i * (stroke + gap);
          const c = 2 * Math.PI * r;
          return (
            <g key={m?.id ?? i}>
              <circle cx={size / 2} cy={size / 2} r={r} fill="none" stroke="var(--line)" strokeWidth={stroke} />
              {m && (
                <circle
                  cx={size / 2}
                  cy={size / 2}
                  r={r}
                  fill="none"
                  stroke={colorOf(m, i)}
                  strokeWidth={stroke}
                  strokeLinecap={m.remaining > 0.005 ? "round" : "butt"}
                  strokeDasharray={c}
                  strokeDashoffset={c * (1 - m.remaining)}
                  style={{ transition: "stroke-dashoffset .6s cubic-bezier(.2,.8,.2,1)" }}
                />
              )}
            </g>
          );
        })}
      </svg>
      <div className="absolute inset-0 grid place-items-center text-center">
        {loading && !least ? (
          <Loader2 className="size-5 animate-spin text-mute" />
        ) : least ? (
          <div className="leading-tight">
            <p className="text-[19px] font-semibold tracking-tight tabular-nums">{pct(least.remaining)}</p>
            <p className="text-[10.5px] text-mute">残り</p>
          </div>
        ) : null}
      </div>
    </div>
  );
}

function GroupRow({ g, loading }: { g: MeterGroup; loading?: boolean }) {
  const least = g.meters.reduce<Meter | null>((a, m) => (!a || m.remaining < a.remaining ? m : a), null);
  const summary = `${g.title}：${g.meters.map((m) => `${windowName(m)}の枠 残り ${pct(m.remaining)}`).join("、")}`;
  return (
    <div className="flex items-center gap-4" role="group" aria-label={summary}>
      <Donut meters={g.meters} loading={loading} />
      <div className="min-w-0 flex-1">
        <p className="text-[13.5px] font-semibold">{g.title}</p>
        {g.note && <p className="mt-0.5 line-clamp-2 text-[11.5px] leading-snug text-faint" title={g.note}>{g.note}</p>}
        <ul className="mt-1.5 space-y-1">
          {g.meters.map((m, i) => {
            const reset = resetText(m.resetsAt);
            return (
              <li key={m.id} className="flex items-start gap-2 text-[12.5px]">
                <span className="mt-[5px] size-2 shrink-0 rounded-full" style={{ background: colorOf(m, i) }} aria-hidden />
                <span className="min-w-0">
                  <span className="font-medium">{windowName(m)}の枠</span>
                  <span className={cn("ml-1.5 tabular-nums", m.remaining < 0.1 ? "font-semibold text-bad" : m.remaining < 0.25 ? "font-semibold text-warn" : "text-ink")}>残り {pct(m.remaining)}</span>
                  {reset && <span className="block text-[11.5px] text-mute">{reset}</span>}
                </span>
              </li>
            );
          })}
        </ul>
      </div>
    </div>
  );
}

function UsageCard({ id, name, usage }: { id: string; name: string; usage: Usage | undefined }) {
  const shown = usage?.status === "loading" ? usage.prev : usage;
  const loading = !usage || usage.status === "loading";
  return (
    <li className="rounded-[18px] bg-hover px-4 py-3.5">
      <div className="mb-3 flex items-center gap-2.5">
        <ProviderBadge provider={id} size={28} />
        <div className="min-w-0 flex-1">
          <p className="truncate text-[14px] font-medium">{name}</p>
          {shown?.status === "ok" && shown.account && <p className="truncate text-[11.5px] text-mute">{shown.account}</p>}
        </div>
        {shown?.status === "ok" && shown.url && (
          <button type="button" onClick={() => void openExternal(shown.url!)} className="flex min-h-8 shrink-0 items-center gap-1 rounded-full px-2.5 text-[12px] font-medium text-accent hover:bg-bg/60">
            詳しく<ExternalLink className="size-3" />
          </button>
        )}
        <button type="button" onClick={() => void loadUsage(id, true)} disabled={loading} title="読み直す" aria-label={`${name} の使用量を読み直す`} className="grid size-8 shrink-0 place-items-center rounded-full text-mute hover:bg-bg/60 hover:text-ink disabled:opacity-40">
          <RefreshCw className={cn("size-3.5", loading && "animate-spin")} />
        </button>
      </div>
      {shown?.status === "ok" ? (
        <div className="space-y-4">
          {shown.groups.map((g) => <GroupRow key={g.id} g={g} loading={loading} />)}
          {shown.extra && <p className="text-[12px] text-mute">{shown.extra}</p>}
        </div>
      ) : shown?.status === "error" ? (
        <div className="flex items-start gap-3">
          <p className="min-w-0 flex-1 text-[12.5px] leading-snug text-bad">{shown.message}</p>
          <button type="button" onClick={() => void loadUsage(id, true)} className="min-h-8 shrink-0 rounded-full bg-bg/80 px-3 text-[12.5px] font-medium shadow-[0_0_0_0.5px_var(--line)] hover:bg-bg">もう一度</button>
        </div>
      ) : (
        <div className="flex items-center gap-4">
          <Donut meters={[]} loading />
          <p className="text-[12.5px] text-mute">残りの量を読んでいます…{id === "claude" || id === "codex" ? "（初めては起動に少し時間がかかります）" : ""}</p>
        </div>
      )}
    </li>
  );
}

// 設定の「使用量」：つないだプロバイダの残りの量を、ドーナツのグラフで出す
export function UsagePanel() {
  const list = useConnections();
  const usage = useUsage();
  const known = list.filter((c) => !usageSupport(c.id));
  const others = list.filter((c) => usageSupport(c.id));
  const ids = known.map((c) => c.id).join(",");
  // 開いたときに読む（1 分以内に読んだものはそのまま）
  useEffect(() => { for (const id of ids.split(",").filter(Boolean)) void loadUsage(id); }, [ids]);
  const anyLoading = known.some((c) => usage.get(c.id)?.status === "loading");

  return (
    <section>
      <div className="mb-2 flex items-baseline gap-2 px-1">
        <h3 className="flex-1 text-[12.5px] font-semibold text-mute">プランの残りの量</h3>
        {known.length > 0 && (
          <button type="button" onClick={() => known.forEach((c) => void loadUsage(c.id, true))} disabled={anyLoading} className="flex min-h-8 items-center gap-1 rounded-full px-2.5 text-[12.5px] font-medium text-accent hover:bg-hover disabled:opacity-40">
            <RefreshCw className={cn("size-3.5", anyLoading && "animate-spin")} />すべて読み直す
          </button>
        )}
      </div>
      {known.length ? (
        <ul className="space-y-2.5">
          {known.map((c) => <UsageCard key={c.id} id={c.id} name={connectionName(c)} usage={usage.get(c.id)} />)}
        </ul>
      ) : (
        <p className="rounded-[18px] bg-hover px-4 py-3 text-[12.5px] leading-snug text-mute">
          残りの量を出せるのは、Claude Code・Codex・Antigravity です。「プロバイダー」のタブでつなぐと、ここに出ます。
        </p>
      )}
      {others.length > 0 && (
        <>
          <h3 className="mt-5 mb-2 px-1 text-[12.5px] font-semibold text-mute">量を出せないプロバイダ</h3>
          <ul className="overflow-hidden rounded-[18px] bg-hover">
            {others.map((c, i) => (
              <li key={c.id} className={cn("flex items-center gap-2.5 px-3.5 py-2", i > 0 && "border-t border-line")}>
                <ProviderBadge provider={c.id} size={24} />
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-[13px] font-medium">{connectionName(c)}</span>
                  <span className="block truncate text-[11.5px] text-mute">{usageSupport(c.id)}</span>
                </span>
              </li>
            ))}
          </ul>
        </>
      )}
      <p className="mt-3 px-1 text-[11.5px] leading-snug text-faint">
        外側の輪が 5 時間の枠、内側の輪が 1 週間の枠です。真ん中は、少ないほうの残りです。Antigravity は、Gemini のモデルと、Claude と GPT のモデルで枠が分かれています。読むときに利用枠は使いません。
      </p>
    </section>
  );
}
