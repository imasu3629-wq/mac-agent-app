import { createPortal } from "react-dom";
import { usePrintJob } from "../../lib/pdf";
import { provider } from "../../lib/provider";
import type { Message, Part } from "../../lib/types";
import { Markdown } from "./Markdown";

const dateText = (t: number) => new Date(t).toLocaleString("ja-JP", { year: "numeric", month: "long", day: "numeric", hour: "2-digit", minute: "2-digit" });
const modelName = (id: string) => provider.models.find((m) => m.id === id)?.name ?? id;
/** 答えの代わりにアプリが入れたエラーの文は、PDF に入れない */
const isErrorNote = (p: Part) => p.kind === "text" && p.text.startsWith("エラーが起きました: ");

// PDF 用の見た目。ふだんは見えず、印刷（PDF への保存）のときだけ出る（index.css の @media print）
export function PrintView() {
  const job = usePrintJob();
  if (!job) return null;
  return createPortal(
    <div id="print-root" lang="ja">
      <article className="print-doc">
        <header className="print-head">
          <h1>{job.title}</h1>
          <p>{dateText(Date.now())} · Agent で作成</p>
        </header>
        {job.messages.map((m) => <PrintMessage key={m.id} m={m} />)}
      </article>
    </div>,
    document.body,
  );
}

function PrintMessage({ m }: { m: Message }) {
  if (m.role === "user") {
    return (
      <section className="print-q">
        <p className="print-who">あなた</p>
        <p className="print-q-text">{m.text}</p>
        {!!m.attachments?.length && <p className="print-note">添付: {m.attachments.map((a) => a.name).join("、")}</p>}
      </section>
    );
  }
  const parts = m.parts.filter((p) => !isErrorNote(p));
  return (
    <section className="print-a">
      <p className="print-who">{modelName(m.model)}</p>
      {parts.map((p) => {
        if (p.kind === "text") return <Markdown key={p.id} text={p.text} print />;
        if (p.kind === "tool") return <p key={p.id} className="print-note">・{p.call.label}</p>;
        if (p.kind === "delegate") return (
          <div key={p.id} className="print-note">
            <p>・{p.role === "lead" ? "司令塔" : "サブ"} {p.name}：{p.title}</p>
            {p.parts.filter((x) => x.kind === "text" && !isErrorNote(x)).map((x) => <Markdown key={x.id} text={(x as { text: string }).text} print />)}
          </div>
        );
        if (p.kind === "plan") return (
          <ul key={p.id} className="print-plan">
            {p.steps.map((s) => <li key={s.id}>{s.status === "done" ? "☑" : "☐"} {s.title}</li>)}
          </ul>
        );
        return null;
      })}
      {m.stopped && <p className="print-note">（途中で止めました）</p>}
    </section>
  );
}
