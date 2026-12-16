// 2つの文章を行ごとに比べて、足した行・消した行・そのままの行に分ける（ファイルの変更点の表示用）

export type DiffLine = { type: "add" | "del" | "same"; text: string; oldNo?: number; newNo?: number };
/** 変更のない行が長く続くところは、まとめて「◯行」と省く */
export type DiffItem = DiffLine | { type: "skip"; count: number };

const toLines = (text: string | null | undefined) => {
  if (!text) return [];
  return text.replace(/\r\n?/g, "\n").replace(/\n$/, "").split("\n");
};

/** 比べる行の数の掛け算がこれより大きいときは、細かく比べずに「全部消して全部足した」とみなす（重くならないように） */
const MAX_CELLS = 2_000_000;

export function diffLines(oldText: string | null | undefined, newText: string) {
  const a = toLines(oldText);
  const b = toLines(newText);

  // 前と後ろの同じ部分は先に取り除く（ほとんどの変更はこれで小さくなる）
  let start = 0;
  while (start < a.length && start < b.length && a[start] === b[start]) start++;
  let endA = a.length, endB = b.length;
  while (endA > start && endB > start && a[endA - 1] === b[endB - 1]) { endA--; endB--; }

  const ops: Array<["same" | "add" | "del", string]> = [];
  for (let i = 0; i < start; i++) ops.push(["same", a[i]]);

  const midA = a.slice(start, endA), midB = b.slice(start, endB);
  const n = midA.length, m = midB.length;
  if (n * m > MAX_CELLS) {
    midA.forEach((t) => ops.push(["del", t]));
    midB.forEach((t) => ops.push(["add", t]));
  } else {
    // 最長共通部分列（LCS）の表を後ろから作り、前からたどる
    const w = m + 1;
    const dp = new Uint32Array((n + 1) * w);
    for (let i = n - 1; i >= 0; i--) {
      for (let j = m - 1; j >= 0; j--) {
        dp[i * w + j] = midA[i] === midB[j] ? dp[(i + 1) * w + j + 1] + 1 : Math.max(dp[(i + 1) * w + j], dp[i * w + j + 1]);
      }
    }
    let i = 0, j = 0;
    while (i < n && j < m) {
      if (midA[i] === midB[j]) { ops.push(["same", midA[i]]); i++; j++; }
      else if (dp[(i + 1) * w + j] >= dp[i * w + j + 1]) { ops.push(["del", midA[i]]); i++; }
      else { ops.push(["add", midB[j]]); j++; }
    }
    while (i < n) ops.push(["del", midA[i++]]);
    while (j < m) ops.push(["add", midB[j++]]);
  }
  for (let i = endA; i < a.length; i++) ops.push(["same", a[i]]);

  // 行番号をつける（消した行は元の番号、足した行は新しい番号）
  let oldNo = 0, newNo = 0, added = 0, removed = 0;
  const lines: DiffLine[] = ops.map(([type, text]) => {
    if (type === "same") return { type, text, oldNo: ++oldNo, newNo: ++newNo };
    if (type === "del") { removed++; return { type, text, oldNo: ++oldNo }; }
    added++;
    return { type, text, newNo: ++newNo };
  });
  return { lines, added, removed };
}

/** 変更のまわり context 行だけ残し、離れた「そのままの行」は skip にまとめる */
export function withContext(lines: DiffLine[], context = 3): DiffItem[] {
  const keep = new Array<boolean>(lines.length).fill(false);
  lines.forEach((l, i) => {
    if (l.type === "same") return;
    for (let k = Math.max(0, i - context); k <= Math.min(lines.length - 1, i + context); k++) keep[k] = true;
  });
  const out: DiffItem[] = [];
  let skipped = 0;
  lines.forEach((l, i) => {
    if (keep[i]) {
      if (skipped) { out.push({ type: "skip", count: skipped }); skipped = 0; }
      out.push(l);
    } else skipped++;
  });
  if (skipped) out.push({ type: "skip", count: skipped });
  return out;
}
