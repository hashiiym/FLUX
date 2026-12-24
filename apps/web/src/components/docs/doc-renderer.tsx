"use client";

import React, { useState } from "react";
import { AlertTriangle, Check, Copy, Info, Lightbulb, Link as LinkIcon, ShieldAlert } from "lucide-react";
import { highlightCodeLine, renderInlineFormatting } from "@/lib/docs/highlighter";
import type { DocsBlock, VerificationBadgeKind } from "@/lib/docs/types";
import { DocDiagram } from "./doc-diagrams";

const STATUS_BADGE_MAP: Record<
  VerificationBadgeKind,
  { label: string; className: string }
> = {
  production: {
    label: "Production Verified",
    className: "border-emerald-500/35 bg-emerald-500/10 text-emerald-500",
  },
  "hardware-verified": {
    label: "Hardware Verified (ESP32-WROOM)",
    className: "border-emerald-500/35 bg-emerald-500/10 text-emerald-500",
  },
  preview: {
    label: "Development Preview",
    className: "border-brand/40 bg-brand/10 text-accent-text",
  },
  "pending-hardware": {
    label: "Pending Physical Verification",
    className: "border-amber-500/40 bg-amber-500/10 text-amber-500",
  },
  planned: {
    label: "Planned Roadmap",
    className: "border-border bg-elevated text-secondary",
  },
};

export function DocStatusBadge({ status }: { status?: VerificationBadgeKind }) {
  if (!status) return null;
  const meta = STATUS_BADGE_MAP[status];
  return (
    <span
      className={`inline-flex items-center rounded-md border px-2 py-0.5 font-mono text-[11px] font-medium ${meta.className}`}
    >
      {meta.label}
    </span>
  );
}

function CodeBlock({
  code,
  language,
  filename,
}: {
  code: string;
  language: "cpp" | "ts" | "bash" | "json" | "sql" | "text";
  filename?: string;
}) {
  const [copied, setCopied] = useState(false);

  async function handleCopy() {
    try {
      await navigator.clipboard.writeText(code);
      setCopied(true);
      setTimeout(() => setCopied(false), 1800);
    } catch {
      setCopied(false);
    }
  }

  const lines = code.replace(/\n$/, "").split("\n");

  return (
    <div className="my-5 overflow-hidden rounded-lg border border-border bg-surface">
      <div className="flex items-center justify-between border-b border-border bg-elevated/50 px-3.5 py-2">
        <div className="flex items-center gap-2">
          <span className="font-mono text-[11px] uppercase tracking-wider text-muted">
            {language}
          </span>
          {filename ? (
            <span className="font-mono text-xs text-secondary">{filename}</span>
          ) : null}
        </div>
        <button
          type="button"
          onClick={handleCopy}
          aria-label={`Copy ${filename ?? language} code`}
          className="inline-flex items-center gap-1.5 rounded border border-border bg-background px-2.5 py-1 font-mono text-[11px] text-secondary transition-colors hover:border-brand/50 hover:text-foreground focus-visible:outline-2"
        >
          {copied ? (
            <>
              <Check className="h-3.5 w-3.5 text-emerald-500" aria-hidden="true" />
              <span>Copied</span>
            </>
          ) : (
            <>
              <Copy className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Copy</span>
            </>
          )}
        </button>
      </div>
      <div className="overflow-x-auto p-3.5">
        <pre className="font-mono text-[13px] leading-6 text-foreground">
          <code>
            {lines.map((line, idx) => (
              <div key={idx} className="whitespace-pre">
                {highlightCodeLine(line, language)}
              </div>
            ))}
          </code>
        </pre>
      </div>
    </div>
  );
}

const CALLOUT_STYLE = {
  info: {
    wrapper: "border-border bg-surface",
    title: "text-foreground",
    icon: Info,
  },
  tip: {
    wrapper: "border-emerald-500/35 bg-emerald-500/5",
    title: "text-emerald-500",
    icon: Lightbulb,
  },
  warning: {
    wrapper: "border-amber-500/40 bg-amber-500/5",
    title: "text-amber-500",
    icon: AlertTriangle,
  },
  security: {
    wrapper: "border-brand/40 bg-brand/5",
    title: "text-accent-text",
    icon: ShieldAlert,
  },
};

export function DocBlockRenderer({ blocks }: { blocks: DocsBlock[] }) {
  return (
    <div className="min-w-0 w-full space-y-4">
      {blocks.map((block, index) => {
        if (block.type === "heading") {
          const Tag = block.level === 2 ? "h2" : "h3";
          return (
            <Tag
              key={`${block.id}-${index}`}
              id={block.id}
              className={
                block.level === 2
                  ? "group mt-9 scroll-mt-20 border-b border-border/70 pb-2 font-display text-xl font-semibold tracking-tight text-foreground sm:text-2xl"
                  : "group mt-6 scroll-mt-20 font-display text-base font-semibold tracking-tight text-foreground sm:text-lg"
              }
            >
              <a
                href={`#${block.id}`}
                className="inline-flex items-center gap-2 hover:text-brand focus-visible:outline-2"
              >
                <span>{block.text}</span>
                <LinkIcon
                  className="h-3.5 w-3.5 opacity-0 transition-opacity group-hover:opacity-70"
                  aria-hidden="true"
                />
              </a>
            </Tag>
          );
        }

        if (block.type === "paragraph") {
          return (
            <p key={index} className="text-[15px] leading-7 text-secondary">
              {renderInlineFormatting(block.text)}
            </p>
          );
        }

        if (block.type === "list") {
          const ListTag = block.ordered ? "ol" : "ul";
          return (
            <ListTag
              key={index}
              className={`space-y-2 pl-5 text-[15px] leading-7 text-secondary ${
                block.ordered ? "list-decimal" : "list-disc"
              }`}
            >
              {block.items.map((item, i) => (
                <li key={i}>{renderInlineFormatting(item)}</li>
              ))}
            </ListTag>
          );
        }

        if (block.type === "callout") {
          const style = CALLOUT_STYLE[block.variant];
          const Icon = style.icon;
          return (
            <aside
              key={index}
              className={`my-5 rounded-lg border p-4 ${style.wrapper}`}
            >
              <div className={`flex items-center gap-2 text-sm font-semibold ${style.title}`}>
                <Icon className="h-4 w-4 shrink-0" aria-hidden="true" />
                <span>{block.title}</span>
              </div>
              <p className="mt-1.5 text-sm leading-6 text-secondary">
                {renderInlineFormatting(block.body)}
              </p>
            </aside>
          );
        }

        if (block.type === "code") {
          return (
            <CodeBlock
              key={index}
              code={block.code}
              language={block.language}
              filename={block.filename}
            />
          );
        }

        if (block.type === "table") {
          return (
            <div key={index} className="my-5 overflow-x-auto rounded-lg border border-border">
              <table className="w-full min-w-[460px] border-collapse text-left text-sm">
                <thead className="border-b border-border bg-elevated/60">
                  <tr>
                    {block.headers.map((header, i) => (
                      <th
                        key={i}
                        className="px-3.5 py-2.5 font-mono text-xs font-medium uppercase tracking-wider text-foreground"
                      >
                        {header}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody className="divide-y divide-border/70 bg-surface">
                  {block.rows.map((row, rowIdx) => (
                    <tr key={rowIdx} className="hover:bg-elevated/30">
                      {row.map((cell, cellIdx) => (
                        <td key={cellIdx} className="px-3.5 py-2.5 align-top text-secondary">
                          {renderInlineFormatting(cell)}
                        </td>
                      ))}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          );
        }

        if (block.type === "diagram") {
          return <DocDiagram key={index} kind={block.kind} caption={block.caption} />;
        }

        if (block.type === "steps") {
          return (
            <ol key={index} className="my-5 space-y-3 border-l border-border pl-5">
              {block.steps.map((step, stepIdx) => (
                <li key={stepIdx} className="relative">
                  <span
                    className="absolute -left-[25px] top-1.5 flex h-4 w-4 items-center justify-center rounded-full border border-brand/50 bg-background font-mono text-[10px] font-semibold text-accent-text"
                    aria-hidden="true"
                  >
                    {stepIdx + 1}
                  </span>
                  <h4 className="text-sm font-semibold text-foreground">{step.title}</h4>
                  <p className="mt-1 text-sm leading-6 text-secondary">
                    {renderInlineFormatting(step.detail)}
                  </p>
                </li>
              ))}
            </ol>
          );
        }

        return null;
      })}
    </div>
  );
}
