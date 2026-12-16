import { useEffect, useId, useRef, useState } from "react";
import { AnimatePresence, motion } from "motion/react";
import { ArrowUpRight, Check, FlaskConical, Plug, Search, Server, X } from "lucide-react";
import { CATALOG, GROUP_NAMES, type ProviderDef, type ProviderGroup } from "../../lib/catalog";
import { connectCustom, connectProvider, useConnections, type ApiFormat } from "../../lib/connections";
import { verifyAgent } from "../../lib/acpProvider";
import { isTauri } from "../../lib/env";
import { notify } from "../../lib/notify";
import { openExternal } from "../../lib/openExternal";
import { cn } from "../../lib/utils";
import { ease, spring } from "../../lib/motion";
import { ProviderBadge } from "./ProviderBadge";

const GROUPS: ProviderGroup[] = ["agent", "cloud", "api", "local"];
const errText = (e: unknown) => (e instanceof Error ? e.message : String(e));

/**
 * 「プロバイダーを追加」。つなげる AI の一覧を出し、左の「接続」ボタンでつなぐ。
 * キーがいるものは、押すとその下にキーの入力欄が開く。いちばん下はカスタム API（OpenAI 互換・Anthropic 互換）。
 * つないだものだけが、設定の「接続済みプロバイダ」と入力欄のメニューに出る。
 */
export function AddProviderDialog({ open, onClose }: { open: boolean; onClose: () => void }) {
  const titleId = useId();
  const panel = useRef<HTMLDivElement>(null);
  const [query, setQuery] = useState("");
  const [openRow, setOpenRow] = useState<string | null>(null);
  const closeRef = useRef(onClose);
  closeRef.current = onClose;
  const connections = useConnections();

  // esc で閉じる。設定の画面の上に重なるので、先に受け取って設定まで閉じないようにする
  useEffect(() => {
    if (!open) return;
    const before = document.activeElement as HTMLElement | null;
    const t = setTimeout(() => panel.current?.querySelector<HTMLInputElement>("input[type=search]")?.focus(), 40);
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== "Escape") return;
      e.preventDefault();
      e.stopPropagation();
      closeRef.current();
    };
    window.addEventListener("keydown", onKey, true);
    return () => { clearTimeout(t); window.removeEventListener("keydown", onKey, true); before?.focus?.(); };
  }, [open]);
  useEffect(() => { if (!open) { setQuery(""); setOpenRow(null); } }, [open]);

  const q = query.trim().toLowerCase();
  const match = (d: ProviderDef) => !q || `${d.name} ${d.id} ${d.note}`.toLowerCase().includes(q);

  return (
    <AnimatePresence>
      {open && (
        <motion.div key="add-provider" className="absolute inset-0 z-[78] grid place-items-center p-6" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} transition={{ duration: 0.18 }}>
          <div className="absolute inset-0 bg-black/20 backdrop-blur-[6px]" onClick={onClose} aria-hidden />
          <motion.div
            ref={panel}
            role="dialog"
            aria-modal="true"
            aria-labelledby={titleId}
            tabIndex={-1}
            initial={{ opacity: 0, scale: 0.94, y: 14, filter: "blur(8px)" }}
            animate={{ opacity: 1, scale: 1, y: 0, filter: "blur(0px)" }}
            exit={{ opacity: 0, scale: 0.96, y: 8, filter: "blur(6px)" }}
            transition={spring}
            className="glass-strong sheen relative flex max-h-full w-[min(600px,100%)] flex-col overflow-hidden rounded-[26px] outline-none"
          >
            <div className="px-5 pt-5 pb-3">
              <div className="mb-3 flex items-center gap-2">
                <Plug className="size-5 text-accent" aria-hidden />
                <h2 id={titleId} className="flex-1 text-[17px] font-semibold tracking-tight">プロバイダーを追加</h2>
                <motion.button whileTap={{ scale: 0.88 }} type="button" onClick={onClose} className="grid size-8 place-items-center rounded-full text-mute hover:bg-hover hover:text-ink" aria-label="閉じる">
                  <X className="size-[17px]" />
                </motion.button>
              </div>
              <label className="flex min-h-10 items-center gap-2 rounded-[12px] bg-hover px-3 focus-within:ring-2 focus-within:ring-accent/45">
                <Search className="size-4 text-mute" aria-hidden />
                <input type="search" value={query} onChange={(e) => setQuery(e.target.value)} placeholder="AI を探す（例: openai、ローカル）" aria-label="AI を探す" className="w-full bg-transparent text-[14px] outline-none placeholder:text-faint" />
              </label>
              {!isTauri && <p className="mt-2 text-[12px] text-mute">ブラウザでは見るだけです。つなぐのは Mac アプリの中でできます。</p>}
            </div>
            <div className="scroll-soft flex-1 overflow-y-auto px-5 pb-5">
              {GROUPS.map((g) => {
                const list = CATALOG.filter((d) => d.group === g && match(d));
                if (!list.length) return null;
                return (
                  <section key={g} className="mb-4">
                    <h3 className="mb-1.5 px-1 text-[12.5px] font-semibold text-mute">{GROUP_NAMES[g]}</h3>
                    <ul className="overflow-hidden rounded-[18px] bg-hover">
                      {list.map((d, i) => (
                        <li key={d.id} className={cn(i > 0 && "border-t border-line")}>
                          <ProviderRow def={d} connected={connections.some((c) => c.id === d.id)} open={openRow === d.id} onOpen={(v) => setOpenRow(v ? d.id : null)} />
                        </li>
                      ))}
                    </ul>
                  </section>
                );
              })}
              <CustomApiCard />
            </div>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}

/** 1 つの AI の行。左が「接続」ボタン */
function ProviderRow({ def, connected, open, onOpen }: { def: ProviderDef; connected: boolean; open: boolean; onOpen: (v: boolean) => void }) {
  const [key, setKey] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const inputId = useId();

  const run = async (k: string) => {
    setBusy(true);
    setError("");
    try {
      const c = await connectProvider(def, k, (d) => verifyAgent(d.agent!));
      setKey("");
      onOpen(false);
      const needsModel = !def.agent && !c.model && (c.models?.length ?? 0) > 1;
      notify({ kind: "success", title: `${def.name} につなぎました`, detail: needsModel ? "使うモデルを、設定の「接続済みプロバイダ」か入力欄で選んでください。" : undefined });
    } catch (e) {
      setError(errText(e));
    } finally {
      setBusy(false);
    }
  };
  const press = () => {
    if (def.needsKey) { onOpen(!open); setError(""); return; }
    void run("");
  };

  return (
    <div className="px-3 py-2.5">
      <div className="flex items-center gap-3">
        {connected ? (
          <span className="flex min-h-8 w-[76px] shrink-0 items-center justify-center gap-1 rounded-full text-[12.5px] font-medium text-ok"><Check className="size-3.5" strokeWidth={2.6} />接続済み</span>
        ) : (
          <button
            type="button"
            onClick={press}
            disabled={busy || !isTauri}
            aria-expanded={def.needsKey ? open : undefined}
            className={cn("flex min-h-8 w-[76px] shrink-0 items-center justify-center gap-1 rounded-full text-[12.5px] font-semibold disabled:opacity-50", open ? "bg-bg/80 text-ink shadow-[0_0_0_0.5px_var(--line)]" : "bg-accent text-white")}
          >
            {busy && !def.needsKey ? <span className="spinner !size-3 !border-white/40 !border-t-white" aria-hidden /> : null}
            {busy && !def.needsKey ? "確認中" : "接続"}
          </button>
        )}
        <ProviderBadge provider={def.id} size={34} />
        <div className="min-w-0 flex-1">
          <p className="flex items-center gap-1.5 text-[14px] font-medium">
            <span className="truncate">{def.name}</span>
            {def.experimental && <span className="flex shrink-0 items-center gap-0.5 rounded-full bg-[color-mix(in_srgb,var(--warn,#ff9f0a)_18%,transparent)] px-1.5 text-[10.5px] font-semibold text-[#c77700]"><FlaskConical className="size-3" />試験的</span>}
          </p>
          <p className="truncate text-[12px] text-mute" title={def.note}>{def.note}</p>
        </div>
      </div>
      {busy && def.agent && !def.needsKey && <p className="mt-2 pl-[88px] text-[12px] text-mute">起動して確かめています…（初めては少し時間がかかります）</p>}
      <AnimatePresence initial={false}>
        {open && !connected && (
          <motion.form
            key="form"
            onSubmit={(e) => { e.preventDefault(); if (key.trim() && !busy) void run(key); }}
            initial={{ height: 0, opacity: 0 }}
            animate={{ height: "auto", opacity: 1 }}
            exit={{ height: 0, opacity: 0 }}
            transition={{ duration: 0.25, ease }}
            className="overflow-hidden"
          >
            <div className="mt-2.5 space-y-2 pl-[88px]">
              <label htmlFor={inputId} className="sr-only">{def.name} の API キー</label>
              <div className="flex items-center gap-2">
                <span className="flex min-h-9 min-w-0 flex-1 items-center rounded-[10px] bg-bg/70 px-2.5 shadow-[0_0_0_0.5px_var(--line)] focus-within:ring-2 focus-within:ring-accent/45">
                  <input
                    id={inputId}
                    type="password"
                    value={key}
                    onChange={(e) => { setKey(e.target.value); setError(""); }}
                    placeholder={def.keyHint ?? "API キーを貼り付け"}
                    autoComplete="off"
                    autoCapitalize="off"
                    autoCorrect="off"
                    spellCheck={false}
                    autoFocus
                    disabled={busy}
                    className="w-full bg-transparent py-1.5 font-mono text-[13px] outline-none placeholder:font-sans placeholder:text-faint"
                  />
                </span>
                <button type="submit" disabled={!key.trim() || busy} className="min-h-9 shrink-0 rounded-full bg-accent px-3.5 text-[13px] font-medium text-white disabled:opacity-40">
                  {busy ? "確かめています…" : "つなぐ"}
                </button>
              </div>
              <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[12px] text-mute">
                <span>キーは Mac のキーチェーンに入れ、画面には末尾の4文字だけを出します。</span>
                {def.keyUrl && (
                  <button type="button" onClick={() => void openExternal(def.keyUrl!)} className="flex items-center gap-0.5 font-medium text-accent">
                    キーを作る<ArrowUpRight className="size-3.5" />
                  </button>
                )}
              </div>
            </div>
          </motion.form>
        )}
      </AnimatePresence>
      {error && (
        <div role="alert" className="mt-2 space-y-1 pl-[88px] text-[12px] leading-snug">
          <p className="text-bad">{error}</p>
          {def.setup && <p className="text-mute">{def.setup}</p>}
        </div>
      )}
    </div>
  );
}

const FORMATS: { id: ApiFormat; name: string; note: string; example: string }[] = [
  { id: "openai", name: "OpenAI 互換", note: "/chat/completions で受け付ける API（vLLM・LiteLLM・多くのサービス）", example: "https://api.example.com/v1" },
  { id: "anthropic", name: "Anthropic 互換", note: "/messages で受け付ける API", example: "https://api.example.com/v1" },
];

/** いちばん下の、カスタム API の入力欄 */
function CustomApiCard() {
  const [name, setName] = useState("");
  const [format, setFormat] = useState<ApiFormat>("openai");
  const [base, setBase] = useState("");
  const [key, setKey] = useState("");
  const [model, setModel] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const fmt = FORMATS.find((f) => f.id === format)!;
  const field = "min-h-9 w-full rounded-[10px] bg-bg/70 px-2.5 text-[13px] shadow-[0_0_0_0.5px_var(--line)] outline-none placeholder:text-faint focus:ring-2 focus:ring-accent/45 disabled:opacity-50";

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!base.trim() || busy) return;
    setBusy(true);
    setError("");
    try {
      const c = await connectCustom({ name, base, format, key, model });
      notify({ kind: "success", title: `${c.name} につなぎました`, detail: c.model ? `モデル: ${c.model}` : "使うモデルを、設定の「接続済みプロバイダ」か入力欄で選んでください。" });
      setName(""); setBase(""); setKey(""); setModel("");
    } catch (err) {
      setError(errText(err));
    } finally {
      setBusy(false);
    }
  };

  return (
    <section aria-labelledby="custom-api-title">
      <h3 id="custom-api-title" className="mb-1.5 px-1 text-[12.5px] font-semibold text-mute">カスタム API</h3>
      <form onSubmit={submit} className="space-y-2.5 rounded-[18px] bg-hover px-4 py-3.5">
        <div className="flex items-center gap-2.5">
          <span className="grid size-[34px] shrink-0 place-items-center rounded-[28%] bg-[light-dark(#fff,#2c2c2e)] text-mute shadow-[0_0_0_0.5px_var(--line)]"><Server className="size-[17px]" /></span>
          <p className="min-w-0 flex-1 text-[12px] leading-snug text-mute">一覧にない API や、自分で動かしているサーバー（vLLM・LiteLLM など）をつなぎます。</p>
        </div>
        <div className="relative grid grid-cols-2 rounded-full bg-bg/50 p-0.5" role="radiogroup" aria-label="API の形">
          {FORMATS.map((f) => (
            <button key={f.id} type="button" role="radio" aria-checked={format === f.id} onClick={() => setFormat(f.id)} className={cn("relative h-8 rounded-full text-[12.5px]", format === f.id ? "font-semibold" : "text-mute hover:text-ink")}>
              {format === f.id && <motion.span layoutId="custom-format" transition={spring} className="glass-strong absolute inset-0 rounded-full" />}
              <span className="relative">{f.name}</span>
            </button>
          ))}
        </div>
        <p className="px-1 text-[11.5px] text-mute">{fmt.note}</p>
        <div className="grid gap-2 sm:grid-cols-[1fr_1.6fr]">
          <input value={name} onChange={(e) => setName(e.target.value)} placeholder="名前（例: 会社の AI）" aria-label="名前" maxLength={30} disabled={busy} className={field} />
          <input value={base} onChange={(e) => { setBase(e.target.value); setError(""); }} placeholder={`エンドポイント（例: ${fmt.example}）`} aria-label="エンドポイントの URL" inputMode="url" autoCapitalize="off" autoCorrect="off" spellCheck={false} disabled={busy} className={cn(field, "font-mono")} />
          <input type="password" value={key} onChange={(e) => { setKey(e.target.value); setError(""); }} placeholder="API キー（いらなければ空）" aria-label="API キー" autoComplete="off" spellCheck={false} disabled={busy} className={cn(field, "font-mono")} />
          <input value={model} onChange={(e) => setModel(e.target.value)} placeholder="モデル（一覧を聞けない API のときだけ）" aria-label="モデル" autoCapitalize="off" spellCheck={false} disabled={busy} className={cn(field, "font-mono")} />
        </div>
        {error && <p role="alert" className="px-1 text-[12px] leading-snug text-bad">{error}</p>}
        <div className="flex items-center gap-2">
          <p className="flex-1 text-[11.5px] leading-snug text-faint">https:// の URL だけ（この Mac の中なら http://localhost も可）。キーは送り先と一緒にキーチェーンへ入れ、ほかの場所へは送りません。</p>
          <button type="submit" disabled={!base.trim() || busy || !isTauri} className="min-h-9 shrink-0 rounded-full bg-accent px-4 text-[13px] font-medium text-white disabled:opacity-40">
            {busy ? "確かめています…" : "接続"}
          </button>
        </div>
      </form>
    </section>
  );
}
