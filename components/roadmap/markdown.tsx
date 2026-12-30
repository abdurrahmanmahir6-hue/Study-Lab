import { Fragment } from "react";

// Render the common Markdown blocks used by topic notes as React text.
function inline(text: string) {
  return text.split(/(`[^`]+`|\*\*[^*]+\*\*)/g).map((part, i) =>
    part.startsWith("`") && part.endsWith("`") ? <code key={i} className="rounded bg-surface-muted px-1 font-mono">{part.slice(1, -1)}</code> :
    part.startsWith("**") && part.endsWith("**") ? <strong key={i}>{part.slice(2, -2)}</strong> : <Fragment key={i}>{part}</Fragment>);
}

export function Markdown({ text }: { text: string }) {
  const blocks = text.split(/(```[^\n]*\n[\s\S]*?```)/g).filter(Boolean);
  return <div className="space-y-3 break-words leading-relaxed">
    {blocks.map((block, index) => {
      if (block.startsWith("```")) return <pre key={index} className="overflow-x-auto rounded-lg bg-surface-muted p-4 font-mono text-sm"><code>{block.replace(/^```[^\n]*\n/, "").replace(/```$/, "").trimEnd()}</code></pre>;
      return <Fragment key={index}>{block.split(/\n\s*\n/).filter(s => s.trim()).map((paragraph, j) => {
        const lines = paragraph.trim().split("\n");
        if (lines.every(line => /^\s*[-*] /.test(line))) return <ul key={j} className="list-disc space-y-1 pl-5">{lines.map((line, k) => <li key={k}>{inline(line.replace(/^\s*[-*] /, ""))}</li>)}</ul>;
        if (/^#{1,6} /.test(paragraph.trim())) return <h3 key={j} className="font-semibold">{inline(paragraph.trim().replace(/^#{1,6} /, ""))}</h3>;
        return <p key={j} className="whitespace-pre-wrap">{inline(paragraph.trim())}</p>;
      })}</Fragment>;
    })}
  </div>;
}
