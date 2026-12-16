// 答えの中のリンクを、アプリの中ではなく Mac の既定のアプリ（ブラウザやメール）で開く
import { openUrl } from "@tauri-apps/plugin-opener";
import { isTauri } from "./env";

/** 開いてよいのは http / https / mailto / tel だけ（src-tauri/capabilities/default.json と同じ） */
const ALLOWED = /^(https?:\/\/|mailto:|tel:)/i;

export async function openExternal(href: string): Promise<boolean> {
  if (!ALLOWED.test(href.trim())) return false;
  try {
    if (isTauri) await openUrl(href);
    else window.open(href, "_blank", "noopener,noreferrer");
    return true;
  } catch {
    return false;
  }
}
