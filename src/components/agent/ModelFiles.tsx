import { useEffect } from "react";
import { motion } from "motion/react";
import { Box, ChevronRight, FileText } from "lucide-react";
import { FORMAT_NAMES, formatBytes, getPreview, isPdf, openModelPath, useModelFiles, usePreview } from "../../lib/preview";
import type { Message } from "../../lib/types";
import { spring } from "../../lib/motion";

/** 自動で開いた答え（同じ答えで何度も開かないように） */
const autoOpened = new Set<string>();

// 答えの中で AI が作ったり触れたりした 3D モデルと PDF。押すと右のプレビューで開く
export function ModelFiles({ message, ready, autoOpen }: { message: Message; ready: boolean; autoOpen?: boolean }) {
  const files = useModelFiles(message, ready);
  const open = usePreview();

  // 今回の答えで新しくできたモデルは、プレビューが空いていれば自動で開く
  useEffect(() => {
    if (!autoOpen || !files.length || autoOpened.has(message.id)) return;
    autoOpened.add(message.id);
    if (!getPreview()) void openModelPath(files[0].path);
  }, [autoOpen, files, message.id]);

  if (!files.length) return null;
  return (
    <div className="flex flex-col gap-2" aria-label="プレビューできるファイル">
      {files.map((f, i) => {
        const showing = open?.path === f.path;
        const Icon = isPdf(f) ? FileText : Box;
        return (
          <motion.button
            key={f.path}
            type="button"
            onClick={() => void openModelPath(f.path)}
            initial={{ opacity: 0, y: 6 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ ...spring, delay: 0.05 * i }}
            whileTap={{ scale: 0.985 }}
            title={f.path}
            aria-label={`${f.name} をプレビューで開く`}
            className="glass sheen group flex w-full max-w-[420px] items-center gap-3 rounded-[16px] p-2 pr-3 text-left"
          >
            <span className="grid size-11 shrink-0 place-items-center rounded-[11px] bg-gradient-to-br from-[color-mix(in_srgb,var(--accent)_70%,white)] to-accent text-white shadow-[inset_0_1px_0_rgba(255,255,255,.35)]">
              <Icon className="size-5" strokeWidth={1.8} />
            </span>
            <span className="min-w-0 flex-1">
              <span className="block truncate text-[14px] font-medium">{f.name}</span>
              <span className="block truncate text-[12px] text-mute">{FORMAT_NAMES[f.ext]} · {formatBytes(f.size)} · {showing ? "プレビューで表示中" : isPdf(f) ? "開く" : "3D で見る"}</span>
            </span>
            <ChevronRight className="size-4 shrink-0 text-faint transition-transform group-hover:translate-x-0.5" />
          </motion.button>
        );
      })}
    </div>
  );
}
