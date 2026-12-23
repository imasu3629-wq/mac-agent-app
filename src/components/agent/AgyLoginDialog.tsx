import { useEffect, useRef, useState } from "react";
import { AnimatePresence, motion } from "motion/react";
import { ArrowUpRight, ClipboardPaste, Loader2, X } from "lucide-react";
import { cancelAgyLogin, finishAgyLogin, startAgyLogin, useAgy, useAgyBusy, useAgyLogin } from "../../lib/agyAccounts";
import { openExternal } from "../../lib/openExternal";
import { notify } from "../../lib/notify";
import { spring } from "../../lib/motion";

// Antigravity にアカウントを追加するときの画面。ブラウザでサインインしたあとに出るコードを、ここに貼ってもらう
export function AgyLoginDialog() {
  const login = useAgyLogin();
  const busy = useAgyBusy();
  const view = useAgy();
  const [code, setCode] = useState("");
  const input = useRef<HTMLInputElement>(null);
  const current = view?.accounts.find((a) => a.active)?.email ?? view?.live?.email;

  useEffect(() => {
    if (!login) return;
    setCode("");
    const t = setTimeout(() => input.current?.focus(), 80);
    // esc はこの画面だけを閉じる。設定の画面（document で受けている）より先に受け取れるよう、window で受ける
    const onKey = (e: KeyboardEvent) => { if (e.key === "Escape") { e.preventDefault(); e.stopPropagation(); void cancelAgyLogin(); } };
    window.addEventListener("keydown", onKey, true);
    return () => { clearTimeout(t); window.removeEventListener("keydown", onKey, true); };
  }, [login?.attempt]); // eslint-disable-line react-hooks/exhaustive-deps

  const fail = (e: unknown) => notify({ kind: "error", title: "アカウントを追加できませんでした", detail: e instanceof Error ? e.message : String(e) });
  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    const c = code.trim();
    if (!c || busy) return;
    finishAgyLogin(c).then((v) => {
      const a = v.accounts.find((x) => x.active);
      notify({ kind: "success", title: "Antigravity のアカウントを追加しました", detail: `${a?.email ?? ""} に切り替えました。次に送ったときから、このアカウントで動きます。` });
    }, () => {});
  };
  const paste = async () => {
    try { setCode((await navigator.clipboard.readText()).trim()); input.current?.focus(); } catch { input.current?.focus(); }
  };
  const retry = () => { void startAgyLogin().catch(fail); };

  return (
    <AnimatePresence>
      {login && (
        <motion.div key="agy-login" className="absolute inset-0 z-[85] grid place-items-center p-6" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} transition={{ duration: 0.15 }}>
          <div className="absolute inset-0 bg-black/20 backdrop-blur-[4px]" onClick={() => void cancelAgyLogin()} aria-hidden />
          <motion.form
            role="dialog"
            aria-modal="true"
            aria-label="Antigravity にアカウントを追加"
            onSubmit={submit}
            initial={{ opacity: 0, scale: 0.96, y: 10 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={{ opacity: 0, scale: 0.97, y: 6 }}
            transition={spring}
            className="glass-menu relative w-[min(460px,100%)] rounded-[22px] p-5 [backdrop-filter:none]"
          >
            <div className="mb-3 flex items-center">
              <h2 className="flex-1 text-[16px] font-semibold">Antigravity にアカウントを追加</h2>
              <button type="button" onClick={() => void cancelAgyLogin()} className="grid size-8 place-items-center rounded-full text-mute hover:bg-hover hover:text-ink" aria-label="やめる"><X className="size-4" /></button>
            </div>
            <ol className="space-y-2.5 text-[13.5px] leading-snug">
              <li className="flex gap-2.5">
                <span className="grid size-5 shrink-0 place-items-center rounded-full bg-accent text-[11.5px] font-semibold text-white">1</span>
                <span>
                  ブラウザで Google のサインインの画面を開きました。<b>追加したいアカウント</b>を選んでサインインしてください。
                  <button type="button" onClick={() => void openExternal(login.url)} className="ml-1 inline-flex items-center gap-0.5 font-medium text-accent hover:underline">
                    開かないときはこちら<ArrowUpRight className="size-3.5" />
                  </button>
                </span>
              </li>
              <li className="flex gap-2.5">
                <span className="grid size-5 shrink-0 place-items-center rounded-full bg-accent text-[11.5px] font-semibold text-white">2</span>
                <span>サインインのあとに出る<b>コード</b>をコピーして、ここに貼り付けてください。</span>
              </li>
            </ol>
            <div className="mt-3 flex items-center gap-2">
              <span className="flex min-h-10 min-w-0 flex-1 items-center rounded-[12px] bg-bg/70 px-3 shadow-[0_0_0_0.5px_var(--line)] ring-accent/45 focus-within:ring-2">
                <input
                  ref={input}
                  value={code}
                  onChange={(e) => setCode(e.target.value)}
                  placeholder="コードを貼り付け"
                  aria-label="サインインのコード"
                  autoComplete="off"
                  autoCapitalize="off"
                  autoCorrect="off"
                  spellCheck={false}
                  disabled={busy === "add" || !!login.error}
                  className="w-full bg-transparent py-2 font-mono text-[13px] outline-none placeholder:font-sans placeholder:text-faint"
                />
                <button type="button" onClick={() => void paste()} disabled={!!login.error} className="-mr-1.5 grid size-7 shrink-0 place-items-center rounded-full text-faint hover:bg-hover hover:text-ink" aria-label="コピーしたコードを貼り付ける" title="貼り付け">
                  <ClipboardPaste className="size-3.5" />
                </button>
              </span>
              {login.error ? (
                <button type="button" onClick={retry} disabled={!!busy} className="min-h-10 shrink-0 rounded-full bg-accent px-4 text-[13.5px] font-semibold text-white disabled:opacity-50">最初からやり直す</button>
              ) : (
                <button type="submit" disabled={!code.trim() || !!busy} className="flex min-h-10 shrink-0 items-center gap-1.5 rounded-full bg-accent px-4 text-[13.5px] font-semibold text-white disabled:opacity-40">
                  {busy === "add" && <Loader2 className="size-4 animate-spin" />}追加
                </button>
              )}
            </div>
            {login.error && <p role="alert" className="mt-2 text-[12.5px] leading-snug text-bad">{login.error}</p>}
            <p className="mt-3 text-[11.5px] leading-snug text-faint">
              {current ? `いまのアカウント（${current}）も登録したまま残ります。` : ""}追加すると、そのアカウントに切り替わります。Antigravity のアプリも同じアカウントになります。
            </p>
          </motion.form>
        </motion.div>
      )}
    </AnimatePresence>
  );
}
