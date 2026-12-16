// 画面の右上に出る小さなお知らせ（エラーや「元に戻す」など）
import { useSyncExternalStore } from "react";
import { uid } from "./utils";

export type Toast = {
  id: string;
  kind: "info" | "success" | "error";
  title: string;
  detail?: string;
  /** 「元に戻す」などのボタン。押すとお知らせは消える */
  action?: { label: string; run: () => void };
  /** 自動で消えるまでの時間（ミリ秒） */
  ms: number;
};

let toasts: Toast[] = [];
const listeners = new Set<() => void>();
const emit = () => listeners.forEach((l) => l());

/** お知らせを出す。同時に出すのは3つまで（古いものから消える） */
export function notify(t: Omit<Toast, "id" | "ms"> & { ms?: number }) {
  const toast: Toast = { id: uid(), ms: t.action ? 6500 : t.kind === "error" ? 6000 : 3500, ...t };
  toasts = [...toasts, toast].slice(-3);
  emit();
  return toast.id;
}

export function dismiss(id: string) {
  toasts = toasts.filter((t) => t.id !== id);
  emit();
}

const subscribe = (fn: () => void) => { listeners.add(fn); return () => { listeners.delete(fn); }; };
const snapshot = () => toasts;
export const useToasts = () => useSyncExternalStore(subscribe, snapshot, snapshot);
