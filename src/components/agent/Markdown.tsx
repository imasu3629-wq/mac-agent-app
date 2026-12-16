import { memo, useMemo, type ReactNode } from "react";
import ReactMarkdown, { type Components } from "react-markdown";
import remarkGfm from "remark-gfm";
import remarkMath from "remark-math";
import rehypeKatex from "rehype-katex";
import "katex/dist/katex.min.css";
import type { Element, ElementContent, Root, RootContent } from "hast";
import { Box, Image as ImageIcon } from "lucide-react";
import { CodeBlock } from "./CodeBlock";
import { openExternal } from "../../lib/openExternal";
import { notify } from "../../lib/notify";
import { cn } from "../../lib/utils";
import { isTauri } from "../../lib/env";
import { isPreviewPath, openModelPath } from "../../lib/preview";

/*
 * AI の答えを Markdown として表示する。見出し・番号付きリスト・表・チェックリスト・コード・リンクに対応（GFM）。
 * - HTML はそのまま差し込まない（react-markdown の既定）。javascript: などの危ないリンクも取り除かれる
 * - リンクはアプリの中ではなく、Mac の既定のブラウザで開く
 * - 画像は勝手に読み込まない（外のサーバーに見に行かないように）。押すとブラウザで開くリンクにする
 * - 流れている間は、文字のかたまりがふわっと出る（.tok）。最後に点が呼吸する（.stream-dot）
 * - 数式（LaTeX）は KaTeX で描く。$…$・$$…$$・\(…\)・\[…\] に対応。お金の「$5」は数式にしない
 */

// 日本語は1文字ずつ、英語などは単語ごと、空白は空白のまとまりで区切る
const TOKEN = /[\u3000-\u30ff\u3400-\u9fff\uff00-\uffef]|[^\s\u3000-\u30ff\u3400-\u9fff\uff00-\uffef]+|\s+/g;
/** 中に入って最後の文字を探す入れ物 */
const BLOCKISH = new Set(["ul", "ol", "blockquote", "table", "thead", "tbody", "tr", "div", "section"]);
/** 文字が入る入れ物（点はこの最後に置く） */
const TEXTISH = new Set(["p", "li", "h1", "h2", "h3", "h4", "h5", "h6", "td", "th"]);

/** KaTeX が描いた数式（中の文字を区切ると崩れる） */
const isMath = (e: Element) => {
  const cls = e.properties?.className;
  return Array.isArray(cls) && cls.some((c) => typeof c === "string" && c.startsWith("katex"));
};
function tokenize(node: Root | Element) {
  node.children = node.children.flatMap((child): (RootContent | ElementContent)[] => {
    if (child.type === "element") {
      if (child.tagName !== "pre" && !isMath(child)) tokenize(child);
      return [child];
    }
    if (child.type === "text" && child.value.trim()) {
      return (child.value.match(TOKEN) ?? []).map((t) => ({ type: "element", tagName: "span", properties: { className: ["tok"] }, children: [{ type: "text", value: t }] }));
    }
    return [child];
  }) as typeof node.children;
}

function lastTextContainer(node: Root | Element): Element | null {
  for (let i = node.children.length - 1; i >= 0; i--) {
    const c = node.children[i];
    if (c.type === "text" && !c.value.trim()) continue;
    if (c.type !== "element") break;
    if (c.tagName === "pre") return null;
    if (BLOCKISH.has(c.tagName)) return lastTextContainer(c);
    if (TEXTISH.has(c.tagName)) return lastTextContainer(c) ?? c;
    break; // strong や a などの文中の要素：いまの入れ物の最後
  }
  return node.type === "element" && TEXTISH.has(node.tagName) ? node : null;
}

/** 流れている間だけ使う rehype のプラグイン */
const rehypeStreaming = () => (tree: Root) => {
  tokenize(tree);
  const dot: Element = { type: "element", tagName: "span", properties: { className: ["stream-dot"], ariaHidden: "true" }, children: [] };
  const target = lastTextContainer(tree);
  if (target) target.children.push(dot);
  else tree.children.push({ type: "element", tagName: "p", properties: {}, children: [dot] });
};

const textOf = (n: ElementContent | Element): string => (n.type === "text" ? n.value : "children" in n ? n.children.map(textOf).join("") : "");

/** 3D モデルのファイルを指すリンクか（https などの URL ではなく、Mac の中のパス） */
const isModelLink = (href?: string) => !!href && isTauri && isPreviewPath(href) && (!/^[a-z][\w+.-]*:/i.test(href) || /^file:\/\//i.test(href));

const openLink = (href?: string) => {
  if (!href) return;
  if (isModelLink(href)) {
    void openModelPath(href);
    return;
  }
  void openExternal(href).then((ok) => {
    if (!ok) notify({ kind: "error", title: "リンクを開けませんでした", detail: href });
  });
};

const components: Components = {
  h1: ({ node: _n, ...p }) => <h1 className="pt-1 text-[21px] leading-snug font-semibold tracking-tight" {...p} />,
  h2: ({ node: _n, ...p }) => <h2 className="pt-1 text-[18.5px] leading-snug font-semibold tracking-tight" {...p} />,
  h3: ({ node: _n, ...p }) => <h3 className="text-[16.5px] leading-snug font-semibold" {...p} />,
  h4: ({ node: _n, ...p }) => <h4 className="text-[15.5px] font-semibold" {...p} />,
  p: ({ node: _n, ...p }) => <p className="whitespace-pre-line" {...p} />,
  ul: ({ node: _n, className, ...p }) => <ul className={cn("list-disc space-y-1 pl-6 marker:text-faint [&_ul]:mt-1", className?.includes("contains-task-list") && "list-none pl-1")} {...p} />,
  ol: ({ node: _n, ...p }) => <ol className="list-decimal space-y-1 pl-6 marker:text-mute marker:tabular-nums [&_ol]:mt-1" {...p} />,
  li: ({ node: _n, className, ...p }) => <li className={cn("pl-1 whitespace-pre-line [&>p]:my-0", className?.includes("task-list-item") && "flex items-start gap-2 pl-0")} {...p} />,
  input: ({ node: _n, type, checked }) =>
    type === "checkbox" ? <input type="checkbox" checked={!!checked} readOnly disabled className="mt-[.5em] size-3.5 shrink-0 accent-[var(--accent)]" /> : null,
  blockquote: ({ node: _n, ...p }) => <blockquote className="glass space-y-2 rounded-[16px] px-4 py-2.5 text-mute" {...p} />,
  hr: () => <hr className="my-2 border-line" />,
  strong: ({ node: _n, ...p }) => <strong className="font-semibold" {...p} />,
  del: ({ node: _n, ...p }) => <del className="text-mute" {...p} />,
  a: ({ node: _n, href, children }) => (
    <a
      href={href}
      onClick={(e) => { e.preventDefault(); openLink(href); }}
      title={href}
      className="font-medium text-accent underline decoration-accent/35 underline-offset-[3px] hover:decoration-accent"
    >
      {children}
    </a>
  ),
  img: ({ node: _n, src, alt }) => (
    <a
      href={typeof src === "string" ? src : undefined}
      onClick={(e) => { e.preventDefault(); if (typeof src === "string") openLink(src); }}
      className="inline-flex items-center gap-1 rounded-full bg-hover px-2 py-0.5 text-[13px] text-mute hover:text-ink"
      title="押すとブラウザで画像を開きます"
    >
      <ImageIcon className="size-3.5" />{alt || "画像"}
    </a>
  ),
  // 文中のコード。かたまりのコードは pre の方で CodeBlock にする。3D モデルのファイル名なら、押すとプレビューで開く
  code: ({ node, ...p }) => {
    const text = node ? textOf(node).trim() : "";
    if (isTauri && text && !text.includes("\n") && isPreviewPath(text)) {
      return (
        <button
          type="button"
          onClick={() => void openModelPath(text)}
          title="プレビューで開く"
          className="inline-flex items-baseline gap-1 rounded-[6px] bg-accent/10 px-[.35em] py-[.1em] font-mono text-[0.86em] text-accent hover:bg-accent/20"
        >
          <Box className="size-[1em] shrink-0 self-center" aria-hidden />
          {p.children}
        </button>
      );
    }
    return <code className="rounded-[6px] bg-hover px-[.35em] py-[.1em] font-mono text-[0.86em]" {...p} />;
  },
  pre: ({ node }) => {
    const code = node?.children.find((c): c is Element => c.type === "element" && c.tagName === "code");
    const cls = (code?.properties?.className as string[] | undefined) ?? [];
    const lang = cls.find((c) => c.startsWith("language-"))?.slice(9);
    return <CodeBlock code={code ? textOf(code) : ""} language={lang} maxHeight={420} />;
  },
  table: ({ node: _n, ...p }) => (
    <div className="scroll-soft overflow-x-auto rounded-[14px] bg-bg shadow-[0_0_0_0.5px_var(--line),0_1px_2px_rgba(0,0,0,.04)]">
      <table className="w-full border-collapse text-[14px] leading-6" {...p} />
    </div>
  ),
  thead: ({ node: _n, ...p }) => <thead className="bg-hover" {...p} />,
  th: ({ node: _n, style, ...p }) => <th style={style} className="px-3 py-2 text-left font-semibold whitespace-nowrap" {...p} />,
  td: ({ node: _n, style, ...p }) => <td style={style} className="border-t border-line px-3 py-2 align-top" {...p} />,
};

// PDF 用：コードは途中で切らずに全部見せる（スクロールの枠を使わない）
const printComponents: Components = {
  ...components,
  pre: ({ node }) => {
    const code = node?.children.find((c): c is Element => c.type === "element" && c.tagName === "code");
    return <pre className="print-code"><code>{code ? textOf(code) : ""}</code></pre>;
  },
};

/**
 * 数式の書き方をそろえる。\[…\] と \(…\) と $…$ を、remark-math が読める $$…$$ にする。
 * $ 1つの書き方は「開く $ のすぐ後と閉じる $ のすぐ前が空白でなく、閉じる $ のあとが数字でない」ときだけ数式にする（$5 と $10 などを守る）。
 * コードの中は変えない
 */
export function normalizeMath(src: string): string {
  if (!/[$\\]/.test(src)) return src;
  const parts = src.split(/(```[\s\S]*?(?:```|$)|~~~[\s\S]*?(?:~~~|$)|`[^`\n]*`)/g);
  return parts
    .map((seg, i) => {
      if (i % 2) return seg;
      return seg
        .replace(/\\\[([\s\S]+?)\\\]/g, (_m, body: string) => `\n$$\n${body.trim()}\n$$\n`)
        .replace(/\\\(([\s\S]+?)\\\)/g, (_m, body: string) => `$$${body.trim()}$$`)
        .replace(/(^|[^\\$\w])\$(?![\s$])([^$\n]{1,300}?)(?<![\s\\])\$(?![\d$\w])/g, (_m, pre: string, body: string) => `${pre}$$${body}$$`);
    })
    .join("");
}

const remarkPlugins = [remarkGfm, [remarkMath, { singleDollarTextMath: false }]] as NonNullable<Parameters<typeof ReactMarkdown>[0]["remarkPlugins"]>;
const katexOptions = { throwOnError: false, strict: "ignore", output: "htmlAndMathml" } as const;
const stillPlugins = [[rehypeKatex, katexOptions]] as NonNullable<Parameters<typeof ReactMarkdown>[0]["rehypePlugins"]>;
const livePlugins = [[rehypeKatex, katexOptions], rehypeStreaming] as NonNullable<Parameters<typeof ReactMarkdown>[0]["rehypePlugins"]>;

export const Markdown = memo(function Markdown({ text, streaming = false, print = false, className }: { text: string; streaming?: boolean; print?: boolean; className?: string }): ReactNode {
  const rehypePlugins = useMemo(() => (streaming ? livePlugins : stillPlugins), [streaming]);
  const source = useMemo(() => normalizeMath(text), [text]);
  return (
    <div className={cn(print ? "print-md" : "space-y-3 text-[15.5px] leading-[1.75] break-words", className)}>
      <ReactMarkdown remarkPlugins={remarkPlugins} rehypePlugins={rehypePlugins} components={print ? printComponents : components}>
        {source}
      </ReactMarkdown>
    </div>
  );
});
