import { useEffect, useRef, useState } from "react";
import { AnimatePresence, motion } from "motion/react";
import { revealItemInDir } from "@tauri-apps/plugin-opener";
import { ChevronRight, FileDown, Folder, FolderMinus, FolderOpen, FolderPlus, MoreHorizontal, PanelLeft, Pencil, Plus, Search, Settings, SquarePen, Trash2, X } from "lucide-react";
import type { Conversation, Project } from "../../lib/types";
import { cn } from "../../lib/utils";
import { TrafficLights } from "./TrafficLights";
import { spring } from "../../lib/motion";
import { MOD } from "../../lib/env";
import { useSettings } from "../../lib/settings";
import { renameProject, toggleProject, useProjects } from "../../lib/projects";
import { notify } from "../../lib/notify";
import { Tooltip } from "./Tooltip";
import { MenuItem, MenuLabel, MenuSeparator, Popover } from "./Popover";

function group(ts: number) {
  const d = new Date(ts), n = new Date();
  const day = (x: Date) => new Date(x.getFullYear(), x.getMonth(), x.getDate()).getTime();
  const diff = (day(n) - day(d)) / 864e5;
  return diff < 1 ? "今日" : diff < 2 ? "昨日" : diff < 7 ? "この7日間" : "それより前";
}

type Actions = {
  onSelect: (id: string) => void;
  onNew: (projectId?: string) => void;
  onDelete: (id: string) => void;
  onMove: (id: string, projectId: string | undefined) => void;
  onExport: (id: string) => void;
  onNewProject: () => void;
  onRemoveProject: (id: string) => void;
};

export function Sidebar({ conversations, activeId, onClose, onOpenSettings, framed, status, width, ...act }: Actions & {
  conversations: Conversation[];
  activeId: string;
  onClose: () => void;
  onOpenSettings: () => void;
  framed?: boolean;
  /** 名前の下に出す、いまの状態（例: Claude Code で作業中） */
  status: string;
  /** パネルの幅（px） */
  width: number;
}) {
  const [q, setQ] = useState("");
  const { name } = useSettings();
  const projects = useProjects();
  const shownName = name.trim() || "名前なし";
  const initial = [...(name.trim() || "?")][0].toUpperCase();
  const [hover, setHover] = useState<string | null>(null);
  const query = q.trim().toLowerCase();
  const match = (c: Conversation) => !query || c.title.toLowerCase().includes(query);
  const sorted = [...conversations].sort((a, b) => b.updatedAt - a.updatedAt);
  const known = new Set(projects.map((p) => p.id));
  const loose = sorted.filter((c) => (!c.projectId || !known.has(c.projectId)) && match(c));
  const groups = loose.reduce<Record<string, Conversation[]>>((g, c) => ((g[group(c.updatedAt)] ??= []).push(c), g), {});
  const shownProjects = projects
    .map((p) => ({ p, items: sorted.filter((c) => c.projectId === p.id && match(c)) }))
    .filter(({ p, items }) => !query || items.length || p.name.toLowerCase().includes(query));
  const row = { activeId, hover, setHover, projects, ...act };

  return (
    <nav className="glass-side sheen flex h-full flex-col overflow-hidden rounded-[18px]" style={{ width }} aria-label="会話の一覧">
      {/*
        上の列。中心はウィンドウの上から 28px（Mac の信号機ボタンの中心と同じ高さ）。
        開閉ボタンと新しい会話ボタンは、サイドバーの右の端にそろえる（信号機ボタンは左の端）
      */}
      <div data-tauri-drag-region className={cn("drag flex h-[var(--side-head-h)] shrink-0 items-center px-2", framed && "pl-4")}>
        {framed && <TrafficLights />}
        <span data-tauri-drag-region className="flex-1" />
        <Tooltip label="新しい会話" keys={[MOD, "N"]}>
          <motion.button whileTap={{ scale: 0.9 }} type="button" onClick={() => act.onNew()} className="no-drag grid size-8 place-items-center rounded-full text-mute hover:bg-hover hover:text-ink" aria-label="新しい会話">
            <SquarePen className="size-[17px]" />
          </motion.button>
        </Tooltip>
        <Tooltip label="サイドバーを閉じる" keys={[MOD, "\\"]}>
          <motion.button whileTap={{ scale: 0.9 }} type="button" onClick={onClose} className="no-drag grid size-8 place-items-center rounded-full text-mute hover:bg-hover hover:text-ink" aria-label="サイドバーを閉じる">
            <PanelLeft className="size-[17px]" />
          </motion.button>
        </Tooltip>
      </div>
      <div className="px-2.5 pb-2">
        <label className="flex min-h-9 items-center gap-2 rounded-full bg-hover px-3 text-mute ring-accent/40 focus-within:bg-bg/60 focus-within:ring-2">
          <Search className="size-4 shrink-0" />
          <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="検索" aria-label="会話を検索" className="w-full bg-transparent py-1.5 text-[16px] text-ink outline-none placeholder:text-faint md:text-[14px]" />
          {q && <button type="button" onClick={() => setQ("")} className="-mr-1.5 grid size-6 place-items-center rounded-full text-faint hover:text-ink" aria-label="検索を消す"><X className="size-3.5" /></button>}
        </label>
      </div>
      <div className="scroll-soft flex-1 overflow-y-auto px-2.5 pb-2" onMouseLeave={() => setHover(null)}>
        <section className="mb-3" aria-label="プロジェクト">
          <div className="flex items-center px-2.5 pt-1 pb-1">
            <h2 className="flex-1 text-[11.5px] font-semibold text-mute/80">プロジェクト</h2>
            <Tooltip label="新しいプロジェクト（フォルダを選ぶ）">
              <button type="button" onClick={act.onNewProject} className="-mr-1.5 grid size-6 place-items-center rounded-md text-mute hover:bg-hover hover:text-ink" aria-label="新しいプロジェクト">
                <Plus className="size-3.5" />
              </button>
            </Tooltip>
          </div>
          {projects.length === 0 && (
            <button type="button" onClick={act.onNewProject} className="flex w-full items-center gap-2 rounded-[10px] border border-dashed border-line px-2.5 py-2 text-left text-[12.5px] leading-snug text-mute hover:bg-hover hover:text-ink">
              <FolderPlus className="size-4 shrink-0" />
              フォルダを選んで、会話をプロジェクトごとにまとめる
            </button>
          )}
          {shownProjects.map(({ p, items }) => <ProjectBlock key={p.id} project={p} items={items} searching={!!query} {...row} />)}
        </section>
        <section aria-label="チャット">
          <h2 className="px-2.5 pt-1 pb-1 text-[11.5px] font-semibold text-mute/80">チャット</h2>
          {Object.entries(groups).map(([label, items]) => (
            <div key={label} className="mb-2">
              <h3 className="px-2.5 pt-1 pb-0.5 text-[11px] text-faint">{label}</h3>
              <ul>
                <AnimatePresence initial={false}>
                  {items.map((c) => <ConversationRow key={c.id} c={c} {...row} />)}
                </AnimatePresence>
              </ul>
            </div>
          ))}
          {loose.length === 0 && <p className="px-2.5 py-2 text-[12.5px] text-faint">{query ? "見つかりません" : "プロジェクトに入っていない会話はありません"}</p>}
        </section>
      </div>
      {/* 押すと設定が開く（右上の歯車と同じ） */}
      <button type="button" onClick={onOpenSettings} aria-label={`設定を開く（${shownName}）`} title={`設定 (${MOD},)`} className="group m-2 flex items-center gap-2.5 rounded-[14px] px-2.5 py-2 text-left hover:bg-hover">
        <span className="grid size-8 shrink-0 place-items-center rounded-full bg-gradient-to-b from-[#5ac8fa] to-[#007aff] text-[13px] font-semibold text-white shadow-[inset_0_1px_0_rgba(255,255,255,.35)]" aria-hidden>{initial}</span>
        <span className="min-w-0 flex-1 leading-tight">
          <span className="block truncate text-[13.5px] font-medium">{shownName}</span>
          <span className="block truncate text-[11.5px] text-mute">{status}</span>
        </span>
        <Settings className="size-4 text-faint transition-[color,rotate] duration-300 group-hover:rotate-45 group-hover:text-ink" />
      </button>
    </nav>
  );
}

type RowProps = Actions & { activeId: string; hover: string | null; setHover: (id: string | null) => void; projects: Project[] };

function ProjectBlock({ project: p, items, searching, ...row }: RowProps & { project: Project; items: Conversation[]; searching: boolean }) {
  const [menu, setMenu] = useState(false);
  const [editing, setEditing] = useState(false);
  const [confirm, setConfirm] = useState(false);
  const [draft, setDraft] = useState(p.name);
  const more = useRef<HTMLButtonElement>(null);
  const input = useRef<HTMLInputElement>(null);
  const open = searching || !p.collapsed;
  useEffect(() => { if (editing) setTimeout(() => input.current?.select(), 20); }, [editing]);
  const commit = () => { renameProject(p.id, draft); setEditing(false); };
  const reveal = () => revealItemInDir(p.path).catch((e) => notify({ kind: "error", title: "Finder で表示できませんでした", detail: String(e) }));

  return (
    <div className="mb-0.5">
      <div className="group relative flex items-center rounded-[10px] hover:bg-hover">
        {editing ? (
          <div className="flex min-h-9 flex-1 items-center gap-1.5 px-2">
            <Folder className="size-4 shrink-0 text-accent" />
            <input
              ref={input}
              value={draft}
              onChange={(e) => setDraft(e.target.value)}
              onKeyDown={(e) => { if (e.key === "Enter") commit(); else if (e.key === "Escape") { e.stopPropagation(); setDraft(p.name); setEditing(false); } }}
              onBlur={commit}
              aria-label="プロジェクトの名前"
              maxLength={60}
              className="min-w-0 flex-1 rounded-md bg-bg/80 px-1.5 py-0.5 text-[13.5px] outline-none ring-2 ring-accent/40"
            />
          </div>
        ) : (
          <button
            type="button"
            onClick={() => toggleProject(p.id)}
            aria-expanded={open}
            title={p.path}
            className="flex min-h-9 min-w-0 flex-1 items-center gap-1.5 px-2 pr-16 text-left text-[13.5px] font-medium"
          >
            <motion.span animate={{ rotate: open ? 90 : 0 }} transition={spring} className="shrink-0 text-faint"><ChevronRight className="size-3.5" /></motion.span>
            <Folder className="size-4 shrink-0 text-accent" />
            <span className="truncate">{p.name}</span>
            <span className="shrink-0 text-[11.5px] font-normal text-faint tabular-nums">{items.length || ""}</span>
          </button>
        )}
        {!editing && (
          <span className={cn("absolute right-1 flex items-center opacity-0 transition-opacity group-hover:opacity-100 focus-within:opacity-100", menu && "opacity-100")}>
            <Tooltip label="このプロジェクトで新しい会話">
              <button type="button" onClick={() => row.onNew(p.id)} className="grid size-7 place-items-center rounded-lg text-mute hover:text-ink" aria-label={`「${p.name}」で新しい会話`}>
                <SquarePen className="size-3.5" />
              </button>
            </Tooltip>
            <button ref={more} type="button" onClick={() => { setConfirm(false); setMenu((m) => !m); }} className="grid size-7 place-items-center rounded-lg text-mute hover:text-ink" aria-label={`「${p.name}」のメニュー`} aria-haspopup="menu" aria-expanded={menu}>
              <MoreHorizontal className="size-4" />
            </button>
          </span>
        )}
        <Popover anchor={more} open={menu} onClose={() => setMenu(false)} side="bottom" align="end" width={250} label={`「${p.name}」のメニュー`}>
          <MenuItem icon={SquarePen} label="このプロジェクトで新しい会話" onClick={() => { setMenu(false); row.onNew(p.id); }} />
          <MenuItem icon={Pencil} label="名前を変える" onClick={() => { setMenu(false); setDraft(p.name); setEditing(true); }} />
          <MenuItem icon={FolderOpen} label="Finder で表示" description={p.path.replace(/^\/Users\/[^/]+/, "~")} onClick={() => { setMenu(false); reveal(); }} />
          <MenuSeparator />
          {confirm ? (
            <MenuItem icon={FolderMinus} danger label="本当に一覧から外す" description="中の会話は「チャット」に移ります。フォルダとファイルは消しません。" onClick={() => { setMenu(false); row.onRemoveProject(p.id); }} />
          ) : (
            <MenuItem icon={FolderMinus} danger label="一覧から外す…" onClick={() => setConfirm(true)} />
          )}
        </Popover>
      </div>
      <AnimatePresence initial={false}>
        {open && (
          <motion.ul initial={{ height: 0, opacity: 0 }} animate={{ height: "auto", opacity: 1 }} exit={{ height: 0, opacity: 0 }} transition={spring} className="overflow-hidden pl-4">
            <AnimatePresence initial={false}>
              {items.map((c) => <ConversationRow key={c.id} c={c} {...row} />)}
            </AnimatePresence>
            {items.length === 0 && (
              <li>
                <button type="button" onClick={() => row.onNew(p.id)} className="flex min-h-8 w-full items-center gap-1.5 rounded-[10px] px-2.5 text-left text-[12.5px] text-faint hover:bg-hover hover:text-ink">
                  <Plus className="size-3.5" />会話を始める
                </button>
              </li>
            )}
          </motion.ul>
        )}
      </AnimatePresence>
    </div>
  );
}

function ConversationRow({ c, activeId, hover, setHover, projects, onSelect, onDelete, onMove, onExport }: RowProps & { c: Conversation }) {
  const [menu, setMenu] = useState(false);
  const more = useRef<HTMLButtonElement>(null);
  const active = c.id === activeId;
  const empty = c.messages.length === 0;
  return (
    <motion.li
      layout="position"
      initial={{ opacity: 0, height: 0 }}
      animate={{ opacity: 1, height: "auto" }}
      exit={{ opacity: 0, height: 0, x: -20 }}
      transition={spring}
      className="group relative"
      onMouseEnter={() => setHover(c.id)}
    >
      {active && <motion.span layoutId="side-active" transition={spring} className="absolute inset-0 rounded-[10px] bg-accent/15 shadow-[inset_0_0_0_0.5px_color-mix(in_srgb,var(--accent)_25%,transparent)]" />}
      {hover === c.id && !active && <motion.span layoutId="side-hover" transition={spring} className="absolute inset-0 rounded-[10px] bg-hover" />}
      <button
        type="button"
        onClick={() => onSelect(c.id)}
        aria-current={active}
        className={cn("relative flex min-h-9 w-full items-center rounded-[10px] px-2.5 pr-9 text-left text-[13.5px]", active && "font-medium text-accent")}
      >
        <span className="truncate">{c.title}</span>
      </button>
      <button
        ref={more}
        type="button"
        onClick={() => setMenu((m) => !m)}
        className={cn("absolute top-1/2 right-1 grid size-7 -translate-y-1/2 place-items-center rounded-lg text-mute opacity-0 transition-opacity group-hover:opacity-100 focus:opacity-100 hover:text-ink", menu && "opacity-100")}
        aria-label={`「${c.title}」のメニュー`}
        aria-haspopup="menu"
        aria-expanded={menu}
      >
        <MoreHorizontal className="size-4" />
      </button>
      <Popover anchor={more} open={menu} onClose={() => setMenu(false)} side="bottom" align="end" width={250} label={`「${c.title}」のメニュー`}>
        {projects.length > 0 && <MenuLabel>プロジェクトに移す</MenuLabel>}
        {projects.map((p) => (
          <MenuItem key={p.id} icon={Folder} label={p.name} checked={c.projectId === p.id} onClick={() => { setMenu(false); onMove(c.id, p.id); }} />
        ))}
        {c.projectId && projects.some((p) => p.id === c.projectId) && (
          <MenuItem icon={FolderMinus} label="プロジェクトから外す" onClick={() => { setMenu(false); onMove(c.id, undefined); }} />
        )}
        {projects.length > 0 && <MenuSeparator />}
        <MenuItem icon={FileDown} label="PDF で保存…" disabled={empty} onClick={() => { setMenu(false); onExport(c.id); }} />
        <MenuItem icon={Trash2} danger label="削除" onClick={() => { setMenu(false); onDelete(c.id); }} />
      </Popover>
    </motion.li>
  );
}
