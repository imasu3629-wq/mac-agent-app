// Antigravity（agy）のアカウント。複数を登録して、切り替えて使う。
// サインインの中身は Rust 側（src-tauri/src/agy.rs）がキーチェーンにしまい、画面にはメールアドレスだけが来る。
import { useSyncExternalStore } from "react";
import { invoke } from "@tauri-apps/api/core";
import { hasBackend } from "./env";
import { resetAgent } from "./acpProvider";
import { openExternal } from "./openExternal";

/** Google AI のプラン（name は Google AI Pro など） */
export type AgyPlan = { id: string; name: string };
export type AgyAccount = { id: string; email: string; authMethod: string; addedAt: number; lastUsedAt: number; active: boolean; /** 最後に確かめたプラン */ plan: AgyPlan | null };
export type AgyView = {
  installed: boolean;
  accounts: AgyAccount[];
  /** いま Antigravity でサインインしているアカウント（登録していなくても出る） */
  live: { email: string; authMethod: string; saved: boolean; plan: AgyPlan | null } | null;
};

const TIER_NAMES: Record<string, string> = { "free-tier": "Free", "standard-tier": "Standard", "g1-pro-tier": "Pro", "g1-ultra-tier": "Ultra" };
/** バッジに出す短いプラン名（Google AI Pro → Pro） */
export const planLabel = (p: AgyPlan | null | undefined) => (p ? p.name.replace(/^google\s+ai\s+/i, "").trim() || TIER_NAMES[p.id] || p.name : null);

let view: AgyView | null = null;
/** いま進めていること（ほかの操作を重ねないため） */
let busy: "add" | "use" | "save" | "remove" | null = null;
const listeners = new Set<() => void>();
const emit = () => listeners.forEach((l) => l());
const set = (v: AgyView) => { view = v; emit(); };
const subscribe = (fn: () => void) => { listeners.add(fn); return () => { listeners.delete(fn); }; };
export const getAgy = () => view;
export const useAgy = () => useSyncExternalStore(subscribe, getAgy, getAgy);
const getBusy = () => busy;
export const useAgyBusy = () => useSyncExternalStore(subscribe, getBusy, getBusy);

/** 進んでいるサインイン（コードを貼ってもらう画面を出す） */
export type AgyLogin = { url: string; error?: string; /** 何回目のサインインか（やり直したら入力欄を空にする） */ attempt: number };
let attempts = 0;
let login: AgyLogin | null = null;
const setLogin = (l: AgyLogin | null) => { login = l; emit(); };
const getLogin = () => login;
export const useAgyLogin = () => useSyncExternalStore(subscribe, getLogin, getLogin);

/** 名前の代わりに出す短い呼び方（メールアドレスの @ より前） */
export const shortName = (email: string) => email.split("@")[0] || email;
export const methodName = (m: string) => (m === "consumer" ? "個人の Google アカウント" : m === "gcp" ? "Google Cloud のプロジェクト" : m);

export async function refreshAgy(): Promise<AgyView | null> {
  if (!hasBackend) return null;
  try {
    set(await invoke<AgyView>("agy_accounts"));
  } catch { /* 読めなければ前のまま */ }
  return view;
}

/** このアプリを開いている間に、プランを確かめたアカウント（agy を起動するので、同じアカウントは 1 回だけ） */
const planChecked = new Set<string>();
let planRunning: Promise<void> | null = null;

/**
 * いまのアカウントのプランを、裏で確かめる（agy を少しだけ起動する。1〜3 秒）。
 * force でなければ、このアプリを開いてから確かめたアカウントは聞き直さない
 */
export function checkAgyPlan(force = false): Promise<void> {
  if (!hasBackend) return Promise.resolve();
  // 確かめている途中なら、終わってから（アカウントが替わっていれば）もう一度
  if (planRunning) return planRunning.then(() => checkAgyPlan(force));
  const email = view?.live?.email;
  if (view && (!email || !view.installed)) return Promise.resolve();
  if (!force && email && planChecked.has(email)) return Promise.resolve();
  if (email) planChecked.add(email);
  planRunning = (async () => {
    try {
      const v = await invoke<AgyView>("agy_plan");
      if (v.live?.email) planChecked.add(v.live.email);
      set(v);
    } catch { /* 読めなければ、前のまま（バッジを出さない） */ }
    finally { planRunning = null; }
  })();
  return planRunning;
}

async function run(kind: NonNullable<typeof busy>, cmd: string, args?: Record<string, unknown>): Promise<AgyView> {
  if (busy) throw new Error("ほかのアカウントの操作が終わるまで待ってください");
  busy = kind;
  emit();
  try {
    const v = await invoke<AgyView>(cmd, args);
    set(v);
    return v;
  } catch (e) {
    void refreshAgy();
    throw e instanceof Error ? e : new Error(String(e));
  } finally {
    busy = null;
    emit();
  }
}

/** いまサインインしているアカウントを登録する */
export async function saveCurrentAgy() {
  const v = await run("save", "agy_account_save");
  void checkAgyPlan();
  return v;
}

/** 登録したアカウントに切り替える。動いている agy は前のアカウントのままなので、止めて次に送ったときに起動し直す */
export async function useAgyAccount(id: string) {
  await resetAgent("agy");
  const v = await run("use", "agy_account_use", { id });
  void checkAgyPlan();
  return v;
}

/**
 * 別のアカウントを追加する（1 つめ）：Google のサインインの画面をブラウザで開く。
 * サインインのあとに出るコードを、画面（AgyLoginDialog）に貼ってもらう
 */
export async function startAgyLogin() {
  if (busy) throw new Error("ほかのアカウントの操作が終わるまで待ってください");
  busy = "add";
  emit();
  try {
    const { url } = await invoke<{ url: string }>("agy_login_start");
    setLogin({ url, attempt: ++attempts });
    await openExternal(url);
  } catch (e) {
    throw e instanceof Error ? e : new Error(String(e));
  } finally {
    busy = null;
    emit();
  }
}

/** 別のアカウントを追加する（2 つめ）：コードを agy に渡して登録する。新しいアカウントに切り替わる */
export async function finishAgyLogin(code: string) {
  try {
    const v = await run("add", "agy_login_finish", { code });
    setLogin(null);
    await resetAgent("agy");
    void checkAgyPlan(true);
    return v;
  } catch (e) {
    // コードが違うときは、やり直してもらう（agy は止まっているので、始めからにする）
    setLogin(login ? { ...login, error: e instanceof Error ? e.message : String(e) } : null);
    throw e;
  }
}

/** サインインをやめる（いまのアカウントはそのまま） */
export async function cancelAgyLogin() {
  setLogin(null);
  await invoke("agy_login_cancel").catch(() => {});
}

/** 登録を外す（Antigravity のサインインはそのまま） */
export const removeAgyAccount = (id: string) => run("remove", "agy_account_remove", { id });
