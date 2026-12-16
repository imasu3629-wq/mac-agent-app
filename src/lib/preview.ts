// 3D モデルのプレビュー。会話に出てきたモデルのファイルを見つけて、右のパネルで開く。
// ファイルの中身は Rust 側（src-tauri/src/preview.rs）が agent-preview:// で渡す。
import { flatParts } from "./parts";
import { useEffect, useState, useSyncExternalStore } from "react";
import { invoke } from "@tauri-apps/api/core";
import { homeDir } from "@tauri-apps/api/path";
import { isTauri } from "./env";
import { getSettings } from "./settings";
import { notify } from "./notify";
import type { Message } from "./types";

export const MODEL_EXTS = ["glb", "gltf", "stl", "obj", "ply", "3mf"] as const;
/** プレビューで開けるもの：3D モデルと PDF */
export const PREVIEW_EXTS = [...MODEL_EXTS, "pdf"] as const;
export type ModelExt = (typeof PREVIEW_EXTS)[number];
/** Rust 側の preview_info が返すもの */
export type ModelFile = { path: string; name: string; ext: ModelExt; size: number; modified: number; url: string };

export const FORMAT_NAMES: Record<ModelExt, string> = { glb: "GLB", gltf: "glTF", stl: "STL", obj: "OBJ", ply: "PLY", "3mf": "3MF", pdf: "PDF" };
export const isPdf = (f: { ext: string }) => f.ext === "pdf";
/** 上が Z の向きで作られることが多い形式（3D プリンター・CAD 向け） */
export const Z_UP: ReadonlySet<string> = new Set(["stl", "3mf"]);

const X = PREVIEW_EXTS.join("|");
const STOP = "\\s`'\"()<>\\[\\]{}|,;:*?「」『』（）［］【】〈〉《》、。，．：；！？・…“”‘’";
/** 文の中の「models/robot.glb」「~/Downloads/a.stl」「/Users/…/b.obj」のようなところ */
const PATH_RE = new RegExp(`(?:~?/)?(?:[^${STOP}/]+/)*[^${STOP}/]+\\.(?:${X})(?!\\.?[A-Za-z0-9_])`, "gi");
/** `…` や「…」で囲まれたところ（空白の入った名前も拾う） */
const QUOTED_RE = new RegExp(`[\`「『"“]([^\`」』"”\\n]+?\\.(?:${X}))[\`」』"”]`, "gi");
const URL_RE = /[a-z][\w+.-]*:\/\/\S+/gi;
const EXT_END = new RegExp(`\\.(?:${X})$`, "i");
const MODEL_END = new RegExp(`\\.(?:${MODEL_EXTS.join("|")})$`, "i");

/** プレビューで開けるファイル（3D モデルか PDF）の名前か */
export const isPreviewPath = (p: string) => EXT_END.test(p.trim());
/** 3D モデルのファイルの名前か（ドラッグで落としたときに、添付ではなくプレビューにする） */
export const isModelPath = (p: string) => MODEL_END.test(p.trim());

export const formatBytes = (n: number) =>
  n >= 1024 * 1024 ? `${(n / 1024 / 1024).toFixed(n >= 100 * 1024 * 1024 ? 0 : 1)} MB` : n >= 1024 ? `${Math.round(n / 1024)} KB` : `${n} B`;

export function findModelPaths(text: string): string[] {
  const s = text.replace(URL_RE, " ");
  const out: string[] = [];
  for (const m of s.matchAll(QUOTED_RE)) out.push(m[1].trim());
  for (const m of s.match(PATH_RE) ?? []) out.push(m);
  return [...new Set(out)];
}

let home = "";
if (isTauri) homeDir().then((h) => { home = h.replace(/\/$/, ""); }).catch(() => {});

/** 会話に出てきたパスを、Mac の中の場所にする（作業フォルダからの道のり・~/…・/…） */
export function resolveModelPath(p: string): string | null {
  let t = p.trim();
  if (/^file:\/\//i.test(t)) {
    try { t = decodeURIComponent(new URL(t).pathname); } catch { return null; }
  }
  if (t.startsWith("/")) return t;
  if (t.startsWith("~/")) return home ? home + t.slice(1) : null;
  const cwd = getSettings().cwd || (home ? `${home}/Documents/Agent` : "");
  if (!cwd) return null;
  return `${cwd.replace(/\/$/, "")}/${t.replace(/^\.\//, "")}`;
}

/** ファイルがあるか確かめて、開くための URL をもらう */
export const inspectModel = (path: string) => invoke<ModelFile>("preview_info", { path });

/** その答えの中で作ったり触れたりした 3D モデルのファイル（まだあるかは確かめていない） */
export function modelCandidates(m: Message): string[] {
  if (m.role !== "assistant") return [];
  const found: string[] = [];
  const add = (p?: string) => { if (p && isPreviewPath(p) && !found.includes(p)) found.push(p); };
  for (const part of flatParts(m.parts)) {
    if (part.kind === "tool") {
      const c = part.call;
      c.locations?.forEach((l) => add(l.path));
      for (const x of c.content ?? []) {
        if (x.type === "diff") add(x.path);
        else findModelPaths(x.type === "terminal" ? `${x.command}\n${x.output}` : x.text).forEach(add);
      }
      findModelPaths([c.label, c.result ?? "", ...Object.values(c.args)].join("\n")).forEach(add);
    } else if (part.kind === "text") findModelPaths(part.text).forEach(add);
  }
  return found.slice(0, 8);
}

// ---- 会話の中のカード用：答えごとに、実際にあるモデルを確かめて覚えておく ----

const checked = new Map<string, Promise<ModelFile[]>>();

async function checkAll(m: Message): Promise<ModelFile[]> {
  const files: ModelFile[] = [];
  for (const p of modelCandidates(m)) {
    const abs = resolveModelPath(p);
    if (!abs) continue;
    const f = await inspectModel(abs).catch(() => null);
    if (f && !files.some((x) => x.path === f.path)) files.push(f);
  }
  return files;
}

/** 答えが出そろったら（ready）、その中の 3D モデルのうち、実際にあるものを返す */
export function useModelFiles(m: Message, ready: boolean): ModelFile[] {
  const [files, setFiles] = useState<ModelFile[]>([]);
  const cwd = getSettings().cwd;
  useEffect(() => {
    if (!ready || !isTauri || m.role !== "assistant") return;
    const key = `${m.id}|${cwd}`;
    let job = checked.get(key);
    if (!job) {
      job = checkAll(m);
      checked.set(key, job);
    }
    let alive = true;
    job.then((f) => { if (alive) setFiles(f); });
    return () => { alive = false; };
  }, [m, ready, cwd]);
  return files;
}

// ---- 右のパネルで開いているモデル ----

let current: ModelFile | null = null;
const listeners = new Set<() => void>();
const emit = () => listeners.forEach((l) => l());

export const getPreview = () => current;
export const usePreview = () => useSyncExternalStore(
  (fn) => { listeners.add(fn); return () => { listeners.delete(fn); }; },
  getPreview,
  getPreview,
);

export function closePreview() {
  current = null;
  emit();
}

/** 会話に出てきたパス（作業フォルダからの道のりなど）で開く。開けなければお知らせを出す */
export async function openModelPath(p: string): Promise<boolean> {
  if (!isTauri) {
    notify({ kind: "info", title: "3D プレビューは Mac アプリの中でだけ使えます" });
    return false;
  }
  const abs = resolveModelPath(p);
  if (!abs) {
    notify({ kind: "error", title: "3D モデルの場所がわかりません", detail: p });
    return false;
  }
  try {
    // 開くたびに確かめ直す（AI が作り直していたら、新しい方を出す）
    current = await inspectModel(abs);
    emit();
    return true;
  } catch (e) {
    notify({ kind: "error", title: "3D モデルを開けませんでした", detail: String(e) });
    return false;
  }
}
