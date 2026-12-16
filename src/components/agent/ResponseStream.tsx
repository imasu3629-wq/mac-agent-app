import { Markdown } from "./Markdown";

// AI の答え。Markdown として表示し、流れている間は文字がふわっと出て、最後に点が呼吸する
export function ResponseStream({ text, streaming }: { text: string; streaming: boolean }) {
  return (
    <div aria-live={streaming ? "polite" : undefined}>
      <Markdown text={text} streaming={streaming} />
    </div>
  );
}
