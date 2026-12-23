import { useLayoutEffect, useRef, useState } from "react";
import { AnimatePresence, motion } from "motion/react";
import { ArrowUp, File, FilePlus2, Folder, FolderPlus, Mic, Plus, Users, X } from "lucide-react";
import type { AgentKind, Attachment, Model, Usage as RealUsage } from "../../lib/types";
import type { Usage } from "../../lib/tokens";
import { useSettings } from "../../lib/settings";
import { notify } from "../../lib/notify";
import { MOD } from "../../lib/env";
import { cn } from "../../lib/utils";
import { snappy } from "../../lib/motion";
import { ModelPicker } from "./ModelPicker";
import { ContextMeter } from "./ContextMeter";
import { Tooltip } from "./Tooltip";
import { ModeSwitch } from "./ModeSwitch";
import { AgentModelPicker } from "./AgentModelPicker";
import { ApiModelPicker } from "./ApiModelPicker";
import { GlassPicker } from "./GlassPicker";
import { AgyAccountPicker } from "./AgyAccountPicker";
import { ProviderBadge } from "./ProviderBadge";

// 丸い入力欄。下の列は「＋（添付）・AI の選択・モデル・任せる範囲・コンテキストメーター」と「音声・送る」。
// 送るキーは設定で選べる（Enter か ⌘ + Enter）。日本語の変換中の Enter では送らない
export function ChatComposer({ busy, onSend, onStop, autoFocus, models, model, onModelChange, usage, realUsage, attachments, onAttach, onRemoveAttachment, agent, team, onOpenTeam, onAddProvider }: {
  busy: boolean;
  onSend: (t: string) => void;
  onStop: () => void;
  autoFocus?: boolean;
  models: Model[];
  model: string;
  onModelChange: (id: string) => void;
  usage: Usage;
  /** 本物の AI から届いた実際の使用量（あればこちらを出す） */
  realUsage?: RealUsage;
  /** 添えるフォルダやファイル */
  attachments: Attachment[];
  onAttach: (kind: "folder" | "file") => void;
  onRemoveAttachment: (path: string) => void;
  /** Claude Code・Codex を選んでいるとき（モデルと任せる範囲を出す） */
  agent?: AgentKind;
  /** チームを選んでいるとき（司令塔の AI・サブの人数・ファイルを扱える AI がいるか） */
  team?: { lead?: string; subs: number; hasAgent: boolean };
  /** チームの編成を開く */
  onOpenTeam?: () => void;
  /** 「プロバイダーを追加」を開く */
  onAddProvider?: () => void;
}) {
  const [text, setText] = useState("");
  const [focus, setFocus] = useState(false);
  const { sendWithMod } = useSettings();
  const ta = useRef<HTMLTextAreaElement>(null);
  const can = text.trim().length > 0 || attachments.length > 0;
  const cur = models.find((m) => m.id === model) ?? models[0];
  const limit = cur?.contextWindow ?? 128_000;

  useLayoutEffect(() => {
    const el = ta.current;
    if (!el) return;
    el.style.height = "0px";
    el.style.height = Math.min(el.scrollHeight, 220) + "px";
  }, [text]);

  const send = () => {
    const t = text.trim();
    if ((!t && !attachments.length) || busy) return;
    onSend(t);
    setText("");
  };
  const soon = (what: string) => notify({ kind: "info", title: `${what}は準備中です`, detail: "この試作ではまだ使えません。" });

  return (
    <motion.form
      onSubmit={(e) => { e.preventDefault(); send(); }}
      animate={{ scale: focus ? 1.005 : 1 }}
      transition={snappy}
      className="glass-strong sheen @container rounded-[26px] p-2"
    >
      <label htmlFor="composer" className="sr-only">エージェントへの指示</label>
      {/* 添えたフォルダやファイル */}
      <AnimatePresence initial={false}>
        {attachments.length > 0 && (
          <motion.ul key="att" initial={{ height: 0, opacity: 0 }} animate={{ height: "auto", opacity: 1 }} exit={{ height: 0, opacity: 0 }} className="flex flex-wrap gap-1.5 overflow-hidden px-1 pt-0.5 pb-1.5" aria-label="添付">
            {attachments.map((a) => (
              <motion.li key={a.path} layout initial={{ scale: 0.9, opacity: 0 }} animate={{ scale: 1, opacity: 1 }} exit={{ scale: 0.9, opacity: 0 }} className="flex max-w-[260px] items-center gap-1.5 rounded-[10px] bg-hover py-1 pr-1 pl-2 text-[12.5px]" title={a.path}>
                {a.kind === "folder" ? <Folder className="size-3.5 shrink-0 text-accent" /> : <File className="size-3.5 shrink-0 text-accent" />}
                <span className="truncate font-medium">{a.name}</span>
                <button type="button" onClick={() => onRemoveAttachment(a.path)} className="grid size-5 shrink-0 place-items-center rounded-full text-faint hover:bg-active hover:text-ink" aria-label={`${a.name} を外す`}>
                  <X className="size-3" />
                </button>
              </motion.li>
            ))}
          </motion.ul>
        )}
      </AnimatePresence>
      <textarea
        id="composer"
        ref={ta}
        rows={1}
        value={text}
        autoFocus={autoFocus}
        onFocus={() => setFocus(true)}
        onBlur={() => setFocus(false)}
        onChange={(e) => setText(e.target.value)}
        onKeyDown={(e) => {
          if (e.key !== "Enter" || e.nativeEvent.isComposing || e.keyCode === 229) return;
          const mod = e.metaKey || e.ctrlKey;
          // 返事を待っている間の ⌘ + Enter は、許可カードの「許可する」に渡す（ここでは止めない）
          if (busy && mod) return;
          // ⌘ + Enter で送る設定のときは、Enter だけなら改行
          if (sendWithMod ? mod : !e.shiftKey && !mod) {
            e.preventDefault();
            send();
          }
        }}
        placeholder={attachments.length ? "添えたものについて頼んでください" : "何でも頼んでください"}
        className="block max-h-[220px] w-full resize-none bg-transparent px-2.5 pt-1.5 pb-1 text-[16px] leading-6 outline-none transition-[height] duration-150 placeholder:text-faint"
      />
      {/* とても狭いとき（小さなウィンドウで大きな表示にしたときなど）は、ボタンを縮めたり切ったりせずに 2 行に折り返す。
          460px より狭いとチップはどれも丸い 36px になり、縮むものがなくなるので、入りきらないときだけ折り返す */}
      <div className="mt-1.5 flex items-center gap-1 @max-[460px]:flex-wrap @max-[460px]:gap-y-1.5">
        {/* ほかのチップと同じ見た目と開き方。選ぶと、フォルダかファイルを選ぶ画面が出る */}
        <GlassPicker
          label="フォルダやファイルを添える"
          value={null}
          onChange={(v) => onAttach(v as "folder" | "file")}
          groups={[{
            label: "添える",
            items: [
              { value: "folder", label: "フォルダを添える…", note: "AI がフォルダの中を見て答えます", icon: <FolderPlus className="size-4 shrink-0 text-accent" /> },
              { value: "file", label: "ファイルを添える…", note: "文書・画像・コードなど", icon: <FilePlus2 className="size-4 shrink-0 text-accent" /> },
            ],
          }]}
          width={260}
          icon
          chevron={false}
          className="shrink-0 text-ink/80"
          trigger={<Plus className="size-5" />}
        />
        <ModelPicker models={models} value={model} onChange={onModelChange} onAddProvider={onAddProvider} />
        {agent === "agy" && <AgyAccountPicker />}
        {agent && <AgentModelPicker kind={agent} />}
        {cur?.api && <ApiModelPicker id={cur.api} />}
        {team && (
          <Tooltip label="チームの編成" side="top">
            {/* AI・モデル・Effort・任せる範囲と同じチップ */}
            <button type="button" onClick={onOpenTeam} aria-label={`チームの編成（サブ ${team.subs} 人）`} data-compact="460" className="chip min-w-0 shrink-0 gap-1.5 px-2.5 text-[13px] font-medium text-mute hover:text-ink">
              {team.lead ? <ProviderBadge provider={team.lead} size={20} /> : <Users className="size-4" />}
              <span className="whitespace-nowrap">サブ {team.subs}</span>
            </button>
          </Tooltip>
        )}
        {/* 任せる範囲を合わせられるのは Claude Code・Codex・Antigravity だけ（ほかの AI は、操作の前に許可を求めてくる） */}
        {(agent === "claude" || agent === "codex" || agent === "agy" || team?.hasAgent) && <ModeSwitch />}
        <ContextMeter usage={usage} limit={limit} real={realUsage} />
        {/* 音声入力と送るボタンは、いつも右端に並べる（折り返したときも） */}
        <div className="ml-auto flex shrink-0 items-center gap-1">
          {/* 入力欄がとても狭いとき（小さなウィンドウで大きな表示にしたときなど）は、まだ使えない音声入力を隠す */}
          <Tooltip label="音声入力（準備中）" side="top">
            <button type="button" onClick={() => soon("音声入力")} className="grid size-9 place-items-center rounded-full text-mute hover:bg-hover hover:text-ink @max-[320px]:hidden" aria-label="音声入力（準備中）">
              <Mic className="size-[18px]" />
            </button>
          </Tooltip>
          <AnimatePresence mode="popLayout" initial={false}>
            {busy ? (
              <motion.span key="stop" initial={{ scale: 0.4, opacity: 0, rotate: -90 }} animate={{ scale: 1, opacity: 1, rotate: 0 }} exit={{ scale: 0.4, opacity: 0 }} transition={snappy} className="inline-flex">
                <Tooltip label="止める" side="top">
                  <motion.button
                    type="button"
                    onClick={onStop}
                    whileTap={{ scale: 0.88 }}
                    className="grid size-9 place-items-center rounded-full bg-accent text-white shadow-[inset_0_1px_0_rgba(255,255,255,.35),0_4px_12px_-4px_var(--accent)]"
                    aria-label="止める"
                  >
                    <span className="size-3 rounded-[3px] bg-white" />
                  </motion.button>
                </Tooltip>
              </motion.span>
            ) : (
              <motion.span key="send" initial={{ scale: 0.4, opacity: 0 }} animate={{ scale: 1, opacity: 1 }} exit={{ scale: 0.4, opacity: 0 }} transition={snappy} className="inline-flex">
                <Tooltip label="送る" keys={sendWithMod ? [MOD, "⏎"] : ["⏎"]} side="top">
                  <motion.button
                    type="submit"
                    disabled={!can}
                    animate={{ opacity: can ? 1 : 0.25 }}
                    whileTap={can ? { scale: 0.88 } : undefined}
                    transition={snappy}
                    className={cn("grid size-9 place-items-center rounded-full bg-gradient-to-b from-[color-mix(in_srgb,var(--accent)_75%,white)] to-accent text-white", can && "shadow-[inset_0_1px_0_rgba(255,255,255,.35),0_4px_12px_-4px_var(--accent)]")}
                    aria-label="送る"
                  >
                    <motion.span animate={{ y: can ? 0 : 1 }}><ArrowUp className="size-[18px]" strokeWidth={2.5} /></motion.span>
                  </motion.button>
                </Tooltip>
              </motion.span>
            )}
          </AnimatePresence>
        </div>
      </div>
    </motion.form>
  );
}
