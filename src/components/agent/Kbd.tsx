import { cn } from "../../lib/utils";

// キーボードのキーを小さな札で見せる（例: <Kbd>⌘ ,</Kbd>）
export function Kbd({ children, className }: { children: React.ReactNode; className?: string }) {
  return (
    <kbd className={cn("inline-flex min-w-5 items-center justify-center rounded-[6px] bg-hover px-1.5 font-mono text-[11.5px] leading-5 font-medium text-mute shadow-[inset_0_-1px_0_var(--line)]", className)}>
      {children}
    </kbd>
  );
}
