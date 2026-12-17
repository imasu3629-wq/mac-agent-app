// 画面の右上に出る小さなお知らせ（エラーや「元に戻す」など）。
// 見た目は Liquid Glass のお知らせ（src/components/liquid-glass/glass-toast.tsx の GlassToaster）。
// 出すのは今までどおり notify() から
import { toast } from "../components/liquid-glass/glass-toast";

export type Toast = {
  kind: "info" | "success" | "error";
  title: string;
  detail?: string;
  /** 「元に戻す」などのボタン。押すとお知らせは消える */
  action?: { label: string; run: () => void };
  /** 自動で消えるまでの時間（ミリ秒） */
  ms?: number;
};

/** お知らせを出す。いくつも出たときは重なり、押すと一覧に開く */
export function notify(t: Toast): string {
  const duration = t.ms ?? (t.action ? 6500 : t.kind === "error" ? 6000 : 3500);
  return toast[t.kind](t.title, {
    description: t.detail,
    duration,
    action: t.action ? { label: t.action.label, onAction: () => { t.action!.run(); } } : undefined,
  });
}

export const dismiss = (id: string) => toast.dismiss(id);
