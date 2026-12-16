// 会話や答えを PDF にする。
// 画面の裏に PDF 用の見た目（PrintView.tsx）を用意し、Mac の印刷の仕組みでファイルに保存する（src-tauri/src/pdf.rs）
import { useSyncExternalStore } from "react";
import { invoke } from "@tauri-apps/api/core";
import { homeDir } from "@tauri-apps/api/path";
import { save } from "@tauri-apps/plugin-dialog";
import { revealItemInDir } from "@tauri-apps/plugin-opener";
import { isTauri } from "./env";
import { notify } from "./notify";
import type { Message } from "./types";

export type PrintJob = { title: string; messages: Message[] };

let job: PrintJob | null = null;
const listeners = new Set<() => void>();
const setJob = (j: PrintJob | null) => { job = j; listeners.forEach((l) => l()); };
const getJob = () => job;
export const usePrintJob = () => useSyncExternalStore((fn) => { listeners.add(fn); return () => { listeners.delete(fn); }; }, getJob, getJob);

/** ファイル名に使えない文字を外す */
export const safeName = (s: string) => s.replace(/[/\\:*?"<>|\n\r\t]+/g, " ").replace(/\s+/g, " ").trim().slice(0, 60) || "会話";

/** 描き終わるのを待つ（数式の文字や画像も） */
async function settle() {
  await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));
  await (document as Document & { fonts?: FontFaceSet }).fonts?.ready;
  await new Promise((r) => setTimeout(r, 120));
}

let running = false;

/** 保存先を聞いてから、PDF を作る。保存できたら true */
export async function exportPdf(title: string, messages: Message[]): Promise<boolean> {
  if (!isTauri) {
    notify({ kind: "info", title: "PDF の保存は Mac アプリの中でだけ使えます" });
    return false;
  }
  if (running || !messages.length) return false;
  running = true;
  try {
    const home = await homeDir().catch(() => "");
    const name = `${safeName(title)}.pdf`;
    const picked = await save({ title: "PDF で保存", defaultPath: home ? `${home.replace(/\/$/, "")}/Documents/${name}` : name, filters: [{ name: "PDF", extensions: ["pdf"] }] });
    if (!picked) return false;
    const path = /\.pdf$/i.test(picked) ? picked : `${picked}.pdf`;
    setJob({ title, messages });
    await settle();
    await invoke("pdf_save", { path });
    notify({ kind: "success", title: "PDF を保存しました", detail: path.split("/").pop(), action: { label: "Finder で表示", run: () => void revealItemInDir(path) } });
    return true;
  } catch (e) {
    notify({ kind: "error", title: "PDF を保存できませんでした", detail: e instanceof Error ? e.message : String(e) });
    return false;
  } finally {
    setJob(null);
    running = false;
  }
}
