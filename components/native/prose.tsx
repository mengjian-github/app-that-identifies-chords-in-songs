// Tiny shared text renderer: turns the [text](/route/) links the approved
// copy carries into anchors, and a body into paragraphs. Not a layout —
// each page composes its own structure around it.

import type { ReactNode } from "react";

export function Rich({ text }: { text: string }): ReactNode {
  const parts = text.split(/(\[[^\]]+\]\([^)]+\))/g);
  return (
    <>
      {parts.map((part, i) => {
        const m = part.match(/^\[([^\]]+)\]\(([^)]+)\)$/);
        if (!m) return <span key={i}>{part}</span>;
        const external = m[2].startsWith("http");
        return (
          <a
            key={i}
            href={m[2]}
            {...(external ? { target: "_blank", rel: "noopener noreferrer" } : {})}
          >
            {m[1]}
          </a>
        );
      })}
    </>
  );
}

export function Paragraphs({ text, className }: { text: string; className?: string }): ReactNode {
  return (
    <>
      {text
        .split(/\n\n+/)
        .filter((p) => p.trim())
        .map((p, i) => (
          <p key={i} className={className}>
            <Rich text={p.trim()} />
          </p>
        ))}
    </>
  );
}
